import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseWorkerResponse,
  type CommandOutcome,
  type FactionObservation,
  type HeadlessRun,
  type WorkerRequest,
} from '../../packages/contracts/src/index.js';
import {
  FERRY_CREW_ID,
  FERRY_NORTH_LANDING_ID,
  FERRY_SOUTH_LANDING_ID,
  type FerryLayout,
} from '../../packages/simulation/src/ferryScenario.js';
import { ferryRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

beforeAll(initializeRapier);

function throughTick(input: HeadlessRun, finalTick: number) {
  return runHeadless(
    {
      ...input,
      finalTick,
      commands: input.commands!.filter((item) => item.receivedTick <= finalTick),
    },
    createRapierSpatialQueries,
  );
}

const CHECKPOINTS = [19, 150, 225, 380, 590, 850, 885, 1_000, 1_250];

function runThroughWorker(input: HeadlessRun, rate: 1 | 2 | 4) {
  let now = 0;
  let requestId = 0;
  let observation: FactionObservation | undefined;
  const outcomes = new Map<string, CommandOutcome>();
  const snapshots = new Map<number, FactionObservation>();
  const checkpoints = new Set(CHECKPOINTS);
  const worker = new WorkerSession((message) => {
    const { payload } = message;
    if (payload.kind === 'error') throw new Error(payload.message);
    if (payload.kind === 'ready' || payload.kind === 'frame') {
      observation = payload.observation;
      if (checkpoints.has(observation.tick)) {
        parseWorkerResponse(message);
        snapshots.set(observation.tick, observation);
      }
    }
    if (payload.kind === 'command-outcome') {
      parseWorkerResponse(message);
      outcomes.set(payload.outcome.commandId, payload.outcome);
    }
  }, createRapierSpatialQueries);
  const send = (payload: WorkerRequest['payload']) => {
    worker.receive(
      {
        schemaVersion: 1,
        messageKind: 'request',
        requestId: `ferry-request-${++requestId}`,
        payload,
      },
      now,
    );
  };
  try {
    send({
      kind: 'initialize',
      scenario: input.scenario,
      battleId: input.battleId,
      initialRate: 0,
      playerFactionId: 'reed',
    });
    const commands = [...input.commands!];
    send({ kind: 'submit-command', command: commands.shift()!.command });
    now += 1_000;
    worker.pulse(now);
    send({ kind: 'observe' });
    expect(observation?.tick).toBe(0);
    expect(observation?.ferryContacts?.[0].ownState?.landingId).toBe(FERRY_SOUTH_LANDING_ID);
    send({ kind: 'set-rate', rate });

    for (let tick = 0; tick < input.finalTick;) {
      now += 5;
      if (now > 50_000) throw new Error(`The ferry Worker stopped at tick ${tick}.`);
      worker.pulse(now);
      tick = observation!.tick;
      while (commands[0]?.receivedTick === tick) {
        send({ kind: 'submit-command', command: commands.shift()!.command });
      }
    }
    expect(commands).toEqual([]);
    return { snapshots, outcomes };
  } finally {
    worker.dispose();
  }
}

describe('ferry drill', () => {
  it.each(['clear', 'occupied'] satisfies FerryLayout[])(
    'replays the complete %s round trip and its mid-transfer checkpoints exactly',
    (layout) => {
      const input = ferryRun(layout);
      const aboardIds = input.scenario.groups.find(
        ({ groupId }) => groupId === FERRY_CREW_ID,
      )!.memberIds;
      const checkpoints = [150, 225, 380, input.finalTick].map((tick) => throughTick(input, tick));
      const [boarding, crossing, unloading, final] = checkpoints.map(
        (trace) => trace.finalFerries![0],
      );
      expect(boarding.manifest).toMatchObject({ phase: 'boarding', memberIds: aboardIds });
      expect(crossing).toMatchObject({
        phase: 'crossing',
        destinationLandingId: FERRY_NORTH_LANDING_ID,
        manifest: { phase: 'aboard', memberIds: aboardIds },
      });
      expect(unloading.landingId).toBe(FERRY_NORTH_LANDING_ID);
      expect(unloading.manifest?.phase).toBe(
        layout === 'occupied' ? 'awaiting-landing' : undefined,
      );
      expect(
        checkpoints[0].commands.find(({ command }) => command.commandId === 'board-south')?.outcome
          .status,
      ).toBe('accepted');
      expect(
        checkpoints[2].commands.find(({ command }) => command.commandId === 'disembark-north')
          ?.outcome.status,
      ).toBe(layout === 'occupied' ? 'accepted' : 'executed');
      expect(checkpoints[2].finalObservations![1].ferryContacts).toMatchObject([
        { vesselId: unloading.vesselId, visibility: 'visible' },
      ]);
      expect(final).toMatchObject({ phase: 'docked', landingId: FERRY_SOUTH_LANDING_ID });
      expect(final.manifest).toBeUndefined();
      const completed = checkpoints.at(-1)!;
      for (const { command, outcome } of completed.commands.slice(1)) {
        expect(outcome.status, command.commandId).toBe('executed');
      }
      for (const trace of checkpoints) {
        const [reed, hill] = trace.finalObservations!;
        expect(reed.ownGroups.find(({ groupId }) => groupId === FERRY_CREW_ID)?.memberIds).toEqual(
          aboardIds,
        );
        expect(
          reed.ownEntities
            .filter(({ entityId }) => aboardIds.includes(entityId))
            .map(({ entityId }) => entityId),
        ).toEqual(aboardIds);
        expect(hill.ferryContacts?.every(({ ownState }) => ownState === undefined)).toBe(true);
        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
        } finally {
          replay.dispose();
        }
      }
      const passengers = completed.finalObservations![0].ownEntities.filter(({ entityId }) =>
        aboardIds.includes(entityId),
      );
      expect(passengers.every(({ positionMeters }) => positionMeters.z > 11)).toBe(true);
    },
  );

  it('preserves the occupied-landing sequence and command outcomes at equal Worker ticks', () => {
    const input = ferryRun('occupied');
    const normal = runThroughWorker(input, 1);
    const group = normal.snapshots
      .get(19)!
      .ownGroups.find(({ groupId }) => groupId === FERRY_CREW_ID);
    expect(group?.movement).toMatchObject({ status: 'blocked', reason: 'no-route' });
    expect(normal.snapshots.get(380)?.ferryContacts?.[0].ownState?.manifest?.phase).toBe(
      'awaiting-landing',
    );
    expect(normal.snapshots.get(590)?.ferryContacts?.[0].ownState?.manifest).toBeUndefined();
    expect(normal.outcomes.get('disembark-north')).toMatchObject({ status: 'executed' });
    expect(runThroughWorker(input, 2)).toEqual(normal);
    expect(runThroughWorker(input, 4)).toEqual(normal);
  });
});
