import {
  ContractError,
  parseIdentifier,
  parseWorkerRequest,
  SCHEMA_VERSION,
  type ClockStatus,
  type CommandOutcome,
  type Tick,
  type WorkerErrorCode,
  type WorkerRequest,
  type WorkerResponse,
  type WorkerResponsePayload,
} from '../../contracts/src/index.js';
import { FixedTickScheduler, type ClockPulse } from './clock.js';
import { BattleSession } from './session.js';
import type { StaticSpatialFactory } from './spatial.js';

const EMPTY_PULSE: ClockPulse = {
  steps: 0,
  elapsedWallMicroseconds: 0,
  overloaded: false,
  discontinuity: false,
};

interface ActiveBattle {
  session: BattleSession;
  clock: FixedTickScheduler;
  factionIds: readonly string[];
  viewFactionId: string;
  spectator: boolean;
  includeMoveFrameFacing: boolean;
  includeMoveWaypointRefs: boolean;
  includeOwnBloodMarks: boolean;
  includeMoveDestinationOffsets: boolean;
  pauseAtTick?: Tick;
  lastPulse: ClockPulse;
  knownOutcomes: Map<string, CommandOutcome['status']>;
}

function recoverRequestId(input: unknown): string | null {
  if (!input || typeof input !== 'object' || !('requestId' in input)) return null;
  try {
    return parseIdentifier(input.requestId);
  } catch {
    return null;
  }
}

/** Local worker protocol adapter. Its session owns gameplay; the clock only
 * determines how many consecutive ticks the session is asked to execute. */
export class WorkerSession {
  private active: ActiveBattle | undefined;

  constructor(
    private readonly send: (response: WorkerResponse) => void,
    private readonly spatialFactory?: StaticSpatialFactory,
  ) {}

  dispose(): void {
    this.active?.session.dispose();
    this.active = undefined;
  }

  receive(input: unknown, nowMs: number): void {
    let request: WorkerRequest;
    try {
      request = parseWorkerRequest(input);
    } catch (error) {
      const code = error instanceof ContractError ? error.code : 'invalid-payload';
      this.sendError(recoverRequestId(input), code, error);
      return;
    }

    const { payload, requestId } = request;
    if (payload.kind === 'initialize' || payload.kind === 'initialize-spectator') {
      this.initialize(requestId, payload, nowMs);
      return;
    }

    const active = this.active;
    if (!active) {
      this.sendError(requestId, 'not-initialized', 'Initialize the battle first.');
      return;
    }

    try {
      switch (payload.kind) {
        case 'submit-command': {
          if (active.spectator) {
            this.sendError(requestId, 'read-only', 'Spectator battles do not accept commands.');
            return;
          }
          const outcome = active.session.submit(active.viewFactionId, payload.command);
          this.respond(requestId, { kind: 'command-outcome', outcome });
          this.publishTerminalOutcomes(active);
          return;
        }
        case 'set-view-faction':
          if (!active.spectator) {
            this.sendError(
              requestId,
              'read-only',
              'Only spectator battles can change the viewed faction.',
            );
            return;
          }
          if (!active.factionIds.includes(payload.factionId)) {
            this.sendError(
              requestId,
              'invalid-faction',
              'The viewed faction is absent from the scenario.',
            );
            return;
          }
          active.viewFactionId = payload.factionId;
          break;
        case 'set-rate': {
          if (active.spectator && payload.pauseAtTick !== undefined) {
            this.sendError(requestId, 'read-only', 'Only player battles can pause at a tick.');
            return;
          }
          const targetReached =
            payload.pauseAtTick !== undefined && payload.pauseAtTick <= active.session.tick;
          const rate = active.session.battleFinished || targetReached ? 0 : payload.rate;
          active.clock.setRate(rate, nowMs);
          active.pauseAtTick = rate === 0 ? undefined : payload.pauseAtTick;
          active.lastPulse = EMPTY_PULSE;
          break;
        }
        case 'set-suspended':
          active.clock.setSuspended(payload.suspended, nowMs);
          active.lastPulse = EMPTY_PULSE;
          break;
        case 'observe':
          break;
      }
      this.publishFrame(active, requestId);
    } catch (error) {
      const code = error instanceof ContractError ? error.code : 'internal-error';
      this.sendError(requestId, code, error);
    }
  }

  pulse(nowMs: number): void {
    const active = this.active;
    if (!active) return;
    const previous = active.lastPulse;
    const pulse = active.clock.pulse(nowMs);
    if (pulse.steps > 0) {
      const before = active.session.tick;
      const steps =
        active.pauseAtTick === undefined
          ? pulse.steps
          : Math.min(pulse.steps, active.pauseAtTick - before);
      const outcomes = active.session.advanceTicks(steps, true);
      if (outcomes.length > 0) this.publishTerminalOutcomes(active);
      active.lastPulse = { ...pulse, steps: active.session.tick - before };
      if (active.session.battleFinished || active.session.tick === active.pauseAtTick) {
        active.clock.setRate(0, nowMs);
        active.pauseAtTick = undefined;
      }
    } else {
      active.lastPulse = pulse;
    }
    if (
      pulse.steps > 0 ||
      pulse.overloaded !== previous.overloaded ||
      pulse.discontinuity !== previous.discontinuity
    ) {
      this.publishFrame(active, null);
    }
  }

  private initialize(
    requestId: string,
    payload: Extract<WorkerRequest['payload'], { kind: 'initialize' | 'initialize-spectator' }>,
    nowMs: number,
  ): void {
    if (this.active) {
      this.sendError(requestId, 'already-initialized', 'This worker already owns a battle.');
      return;
    }
    const spectator = payload.kind === 'initialize-spectator';
    const viewFactionId = spectator ? payload.viewFactionId : payload.playerFactionId;
    if (!payload.scenario.factionIds.includes(viewFactionId)) {
      this.sendError(
        requestId,
        'invalid-faction',
        'The selected faction is absent from the scenario.',
      );
      return;
    }
    if (
      spectator &&
      !payload.scenario.factionIds.every((factionId) =>
        payload.scenario.skirmish?.aiFactionIds.includes(factionId),
      )
    ) {
      this.sendError(
        requestId,
        'invalid-scenario',
        'Spectator battles require every faction to be CPU controlled.',
      );
      return;
    }
    if (!spectator && payload.scenario.skirmish?.aiFactionIds.includes(viewFactionId)) {
      this.sendError(requestId, 'invalid-faction', 'The player faction is controlled by the CPU.');
      return;
    }

    let session: BattleSession | undefined;
    try {
      session = new BattleSession(payload.battleId, payload.scenario, this.spatialFactory);
      const active: ActiveBattle = {
        session,
        clock: new FixedTickScheduler(nowMs, payload.initialRate),
        factionIds: payload.scenario.factionIds,
        viewFactionId,
        spectator,
        includeMoveFrameFacing:
          payload.kind === 'initialize' && payload.includeMoveFrameFacing === true,
        includeMoveWaypointRefs:
          payload.kind === 'initialize' && payload.includeMoveWaypointRefs === true,
        includeOwnBloodMarks: payload.includeOwnBloodMarks === true,
        includeMoveDestinationOffsets:
          payload.kind === 'initialize' && payload.includeMoveDestinationOffsets === true,
        lastPulse: EMPTY_PULSE,
        knownOutcomes: new Map(),
      };
      const observation = this.observe(active);
      this.active = active;
      this.respond(requestId, { kind: 'ready', observation, clock: this.clockStatus(active) });
    } catch (error) {
      if (session && this.active?.session === session) this.active = undefined;
      session?.dispose();
      this.sendError(
        requestId,
        error instanceof ContractError ? 'invalid-scenario' : 'internal-error',
        error,
      );
    }
  }

  private publishTerminalOutcomes(active: ActiveBattle): void {
    if (active.spectator) return;
    // Only the player faction's records leave the worker. Compare lifecycle
    // status so a retry never produces another terminal notification.
    for (const outcome of active.session.commandOutcomes(active.viewFactionId)) {
      const previous = active.knownOutcomes.get(outcome.commandId);
      if (previous === 'accepted' && outcome.status !== 'accepted') {
        this.respond(null, { kind: 'command-outcome', outcome });
      }
      active.knownOutcomes.set(outcome.commandId, outcome.status);
    }
  }

  private clockStatus(active: ActiveBattle): ClockStatus {
    return {
      requestedRate: active.clock.requestedRate,
      suspended: active.clock.isSuspended,
      ...active.lastPulse,
    };
  }

  private publishFrame(active: ActiveBattle, requestId: string | null): void {
    this.respond(requestId, {
      kind: 'frame',
      observation: this.observe(active),
      clock: this.clockStatus(active),
    });
  }

  private observe(active: ActiveBattle) {
    return active.session.observe(
      active.viewFactionId,
      active.includeMoveFrameFacing,
      active.includeMoveWaypointRefs,
      active.includeOwnBloodMarks,
      active.includeMoveDestinationOffsets,
    );
  }

  private sendError(requestId: string | null, code: WorkerErrorCode, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.respond(requestId, { kind: 'error', code, message });
  }

  private respond(requestId: string | null, payload: WorkerResponsePayload): void {
    this.send({ schemaVersion: SCHEMA_VERSION, messageKind: 'response', requestId, payload });
  }
}
