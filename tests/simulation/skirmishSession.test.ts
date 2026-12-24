import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseWorkerResponse,
  type Command,
  type Scenario,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import {
  createMoraleScenario,
  createSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'skirmish-test';
const order: Command = {
  schemaVersion: 1,
  battleId,
  commandId: 'player-engage',
  issuerFactionId: 'reed',
  groupId: 'reed-wall',
  groupRevision: 1,
  order: { kind: 'engage' },
};

beforeAll(async () => {
  await initializeRapier();
});

function session(scenario = createSkirmishScenario()) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function workerHarness() {
  const responses: WorkerResponse[] = [];
  const worker = new WorkerSession(
    (value) => responses.push(parseWorkerResponse(value)),
    createRapierSpatialQueries,
  );
  let counter = 0;
  function send(payload: WorkerRequestPayload, now = 0) {
    const requestId = `r-${++counter}`;
    worker.receive({ schemaVersion: 1, messageKind: 'request', requestId, payload }, now);
    return responses.filter((response) => response.requestId === requestId).at(-1)?.payload;
  }
  return { worker, send, responses };
}

function emptyIntelDeadline(): Scenario {
  const scenario = createSkirmishScenario();
  scenario.contactPolicy = 'hidden';
  scenario.skirmish = {
    aiFactionIds: [],
    timeLimitTicks: 30,
    breakGraceTicks: 10,
    breakSteadyFraction: 0.25,
  };
  return scenario;
}

describe('S15 observation-bound skirmish sessions', () => {
  it('requires version-appropriate objectives and valid faction references', () => {
    const valid = session();
    try {
      const observation = valid.observe('reed');
      expect(parseFactionObservation(observation)).toEqual(observation);
      expect(observation.battleOutcome).toEqual({ status: 'ongoing', timeLimitTick: 7200 });
      expect(parseReplayTrace(valid.exportTrace()).aiDecisions).toEqual([]);
    } finally {
      valid.dispose();
    }
    const old = createMoraleScenario();
    expect(() => session({ ...old, skirmish: createSkirmishScenario().skirmish })).toThrow();
    expect(() => session({ ...createSkirmishScenario(), skirmish: undefined })).toThrow();
    const invalid = createSkirmishScenario();
    invalid.skirmish!.aiFactionIds = ['wrong'];
    expect(() => session(invalid)).toThrow();
    invalid.skirmish = {
      aiFactionIds: [],
      timeLimitTicks: 30,
      breakGraceTicks: 31,
      breakSteadyFraction: 0.25,
    };
    expect(() => session(invalid)).toThrow();
    const large = session(createSkirmishScenario(40));
    expect(large.observe('reed').ownEntities).toHaveLength(40);
    large.dispose();
  });

  it('submits ordinary CPU commands at deterministic ticks and regenerates them during replay', () => {
    const battle = session();
    try {
      const spoof: Command = {
        ...order,
        commandId: 'ai-1-0',
        issuerFactionId: 'hill',
        groupId: 'hill-wall',
      };
      expect(battle.submit('hill', spoof)).toMatchObject({
        status: 'rejected',
        reason: 'ai-controlled-faction',
      });
      battle.submit('reed', order);
      battle.advanceTicks(1);
      const firstTrace = battle.exportTrace();
      expect(firstTrace.commands.filter((item) => item.origin === 'ai').length).toBeGreaterThan(0);
      for (const item of firstTrace.commands.filter((item) => item.origin === 'ai')) {
        expect(item).toMatchObject({
          receivedTick: 1,
          boundFactionId: 'hill',
          outcome: { status: 'accepted', executeTick: 2 },
        });
      }
      battle.submit('reed', { ...order, commandId: 'same-tick-hold', order: { kind: 'hold' } });
      battle.advanceTicks(180);
      const trace = parseReplayTrace(battle.exportTrace());
      expect(trace.aiDecisions!.length).toBeGreaterThan(0);
      expect(trace.aiDecisions!.length).toBeLessThanOrEqual(128);
      expect(battle.observe('reed')).not.toHaveProperty('aiDecisions');
      expect(battle.commandOutcomes('reed')).toHaveLength(2);
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      expect(replayed.exportTrace()).toEqual(trace);
      replayed.dispose();
      const tampered = structuredClone(trace);
      tampered.aiDecisions![0].reason = 'tampered';
      expect(() => replayTrace(tampered, createRapierSpatialQueries)).toThrow(
        /deterministic replay/,
      );
      const removed = structuredClone(trace);
      removed.commands.splice(
        removed.commands.findIndex((item) => item.origin === 'ai'),
        1,
      );
      expect(() => replayTrace(removed, createRapierSpatialQueries)).toThrow(
        /deterministic replay/,
      );
    } finally {
      battle.dispose();
    }
  });

  it('cannot distinguish changes to an unobserved opponent', () => {
    const firstScenario = createSkirmishScenario();
    firstScenario.contactPolicy = 'hidden';
    const secondScenario = structuredClone(firstScenario);
    for (const entity of secondScenario.entities.filter(({ factionId }) => factionId === 'reed')) {
      entity.positionMeters.z += 8;
      entity.condition!.stamina = 0.6;
    }
    const first = session(firstScenario);
    const second = session(secondScenario);
    try {
      expect(second.observe('hill')).toEqual(first.observe('hill'));
      first.advanceTicks(121);
      second.advanceTicks(121);
      expect(second.observe('hill')).toEqual(first.observe('hill'));
      expect(second.exportTrace().aiDecisions).toEqual(first.exportTrace().aiDecisions);
      expect(second.exportTrace().commands).toEqual(first.exportTrace().commands);
    } finally {
      first.dispose();
      second.dispose();
    }
  });

  it.each([1, 2, 4] as const)(
    'has identical CPU-driven observations through the Worker at %i×',
    (rate) => {
      const scenario = createSkirmishScenario();
      const battle = session(scenario);
      const { worker, send, responses } = workerHarness();
      try {
        battle.submit('reed', order);
        battle.advanceTicks(60);
        send({
          kind: 'initialize',
          battleId,
          playerFactionId: 'reed',
          scenario,
          initialRate: rate,
        });
        send({ kind: 'submit-command', command: order });
        let tick = 0;
        let now = 0;
        while (tick < 60 && now < 3000) {
          now += 5;
          worker.pulse(now);
          const payload = responses.at(-1)?.payload;
          if (payload?.kind === 'frame') tick = payload.observation.tick;
        }
        expect(tick).toBe(60);
        expect(send({ kind: 'observe' }, now)).toMatchObject({
          observation: battle.observe('reed'),
        });
        const outcomes = responses.filter(({ payload }) => payload.kind === 'command-outcome');
        expect(
          outcomes.every(
            ({ payload }) =>
              payload.kind === 'command-outcome' && payload.outcome.commandId === order.commandId,
          ),
        ).toBe(true);
      } finally {
        worker.dispose();
        battle.dispose();
      }
    },
  );

  it.each([
    { strategy: 'engage', seed: 12_616, winner: 'reed' },
    { strategy: 'hold', seed: 12_617, winner: 'hill' },
  ])(
    'resolves a full 12v12 $strategy battle through ordinary CPU orders',
    ({ strategy, seed, winner }) => {
      const scenario = createSkirmishScenario();
      scenario.seed = seed;
      const battle = session(scenario);
      try {
        if (strategy === 'engage') {
          for (const group of scenario.groups.filter(({ factionId }) => factionId === 'reed')) {
            expect(
              battle.submit('reed', {
                ...order,
                commandId: `engage-${group.groupId}`,
                groupId: group.groupId,
              }),
            ).toMatchObject({ status: 'accepted' });
          }
        }
        battle.advanceTicks(scenario.skirmish!.timeLimitTicks, true);
        expect(battle.observe('reed').battleOutcome).toMatchObject({
          status: 'victory',
          winnerFactionId: winner,
          reason: 'opponent-broken',
        });
        expect(battle.tick).toBeLessThan(scenario.skirmish!.timeLimitTicks);
        const trace = battle.exportTrace();
        const cpuOrders = trace.commands.filter(({ origin }) => origin === 'ai');
        expect(cpuOrders.some(({ command }) => command.order.kind === 'engage')).toBe(true);
        expect(cpuOrders.every(({ outcome }) => outcome.status === 'executed')).toBe(true);
        expect(
          trace
            .finalObservations!.flatMap(({ ownEntities }) => ownEntities)
            .some((entity) => entity.condition!.wounds.length > 0),
        ).toBe(true);
      } finally {
        battle.dispose();
      }
    },
    30_000,
  );

  it('latches the result, freezes gameplay and leaves earlier command lifecycle records retryable', () => {
    const battle = session(emptyIntelDeadline());
    try {
      battle.submit('reed', order);
      battle.advanceTicks(29);
      expect(battle.battleFinished).toBe(false);
      battle.advanceTicks(10, true);
      expect(battle.tick).toBe(30);
      expect(battle.battleFinished).toBe(true);
      const finished = battle.observe('reed');
      expect(finished.battleOutcome).toMatchObject({
        status: 'draw',
        reason: 'time-limit',
        resolvedTick: 30,
      });
      expect(battle.submit('reed', order)).toMatchObject({ status: 'executed', executeTick: 1 });
      expect(battle.submit('reed', { ...order, commandId: 'late' })).toMatchObject({
        status: 'rejected',
        reason: 'battle-ended',
      });
      battle.advanceTicks(50);
      expect(battle.observe('reed')).toEqual({ ...finished, tick: 80 });
    } finally {
      battle.dispose();
    }
  });

  it.each(['engage', 'rally'] as const)(
    'retains the standing %s intent after a casualty revises the roster',
    (kind) => {
      const scenario = emptyIntelDeadline();
      const casualty = scenario.entities[0];
      casualty.condition = {
        ...casualty.condition!,
        wounds: [{ woundId: 'old-cut', region: 'left-leg', kind: 'cut', severity: 0.6 }],
        bloodLossFraction: 0.41999,
      };
      const battle = session(scenario);
      try {
        const standingOrder = { ...order, order: { kind } };
        battle.submit('reed', standingOrder);
        battle.advanceTicks(1);
        const group = battle
          .observe('reed')
          .ownGroups.find(({ groupId }) => groupId === 'reed-wall');
        expect(group).toMatchObject({
          revision: 2,
          activeOrder: { kind },
          movement: { commandId: order.commandId },
        });
        expect(group?.memberIds).not.toContain(casualty.entityId);
        expect(battle.submit('reed', { ...standingOrder, commandId: 'stale' })).toMatchObject({
          status: 'rejected',
          reason: 'stale-group',
        });
      } finally {
        battle.dispose();
      }
    },
  );

  it('prevents a CPU player binding and stops the Worker at the actual resolution tick', () => {
    const { worker, send, responses } = workerHarness();
    try {
      expect(
        send({
          kind: 'initialize',
          battleId,
          playerFactionId: 'hill',
          scenario: createSkirmishScenario(),
          initialRate: 4,
        }),
      ).toMatchObject({ kind: 'error', code: 'invalid-faction' });
      expect(
        send({
          kind: 'initialize',
          battleId,
          playerFactionId: 'reed',
          scenario: emptyIntelDeadline(),
          initialRate: 4,
        }),
      ).toMatchObject({ kind: 'ready' });
      for (const ms of [75, 150, 225, 300]) worker.pulse(ms);
      expect(responses.at(-1)?.payload).toMatchObject({
        kind: 'frame',
        observation: { tick: 30, battleOutcome: { status: 'draw', resolvedTick: 30 } },
        clock: { steps: 6, requestedRate: 0 },
      });
      expect(send({ kind: 'set-rate', rate: 4 }, 300)).toMatchObject({
        clock: { requestedRate: 0 },
      });
      worker.pulse(375);
      expect(send({ kind: 'observe' }, 375)).toMatchObject({ observation: { tick: 30 } });
    } finally {
      worker.dispose();
    }
  });
});
