import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseWorkerResponse,
  type Command,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import {
  createCpuSkirmishScenario,
  createSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'spectator-test';

beforeAll(async () => {
  await initializeRapier();
});

function harness() {
  const responses: WorkerResponse[] = [];
  const worker = new WorkerSession(
    (response) => responses.push(parseWorkerResponse(response)),
    createRapierSpatialQueries,
  );
  let counter = 0;
  function send(payload: WorkerRequestPayload, now = 0) {
    const requestId = `spectator-${++counter}`;
    worker.receive({ schemaVersion: 1, messageKind: 'request', requestId, payload }, now);
    return responses.find((response) => response.requestId === requestId)?.payload;
  }
  return { worker, responses, send };
}

describe('watch-only CPU battle Worker', () => {
  it('requires a valid view and CPU control of every faction, while normal play still excludes CPU binding', () => {
    const { worker, send } = harness();
    try {
      expect(send({ kind: 'set-view-faction', factionId: 'reed' })).toMatchObject({
        kind: 'error',
        code: 'not-initialized',
      });
      expect(
        send({
          kind: 'initialize-spectator',
          battleId,
          scenario: createCpuSkirmishScenario(),
          viewFactionId: 'absent',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'error', code: 'invalid-faction' });
      expect(
        send({
          kind: 'initialize-spectator',
          battleId,
          scenario: createSkirmishScenario(),
          viewFactionId: 'reed',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'error', code: 'invalid-scenario' });
      expect(
        send({
          kind: 'initialize',
          battleId,
          scenario: createCpuSkirmishScenario(),
          playerFactionId: 'reed',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'error', code: 'invalid-faction' });
      expect(
        send({
          kind: 'initialize-spectator',
          battleId,
          scenario: createCpuSkirmishScenario(),
          viewFactionId: 'reed',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'ready', observation: { tick: 0, factionId: 'reed' } });
      expect(
        send({
          kind: 'initialize-spectator',
          battleId,
          scenario: createCpuSkirmishScenario(),
          viewFactionId: 'hill',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'error', code: 'already-initialized' });
    } finally {
      worker.dispose();
    }
  });

  it('switches faction without advancing a paused battle or exposing an order authority', () => {
    const scenario = createCpuSkirmishScenario();
    scenario.contactPolicy = 'hidden';
    const { worker, responses, send } = harness();
    try {
      expect(
        send({
          kind: 'initialize-spectator',
          battleId,
          scenario,
          viewFactionId: 'reed',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'ready', observation: { tick: 0, factionId: 'reed' } });
      expect(send({ kind: 'set-rate', rate: 4, pauseAtTick: 9 })).toMatchObject({
        kind: 'error',
        code: 'read-only',
      });
      const forbidden: Command = {
        schemaVersion: 1,
        battleId,
        commandId: 'spectator-order',
        issuerFactionId: 'reed',
        groupId: 'reed-wall',
        groupRevision: 1,
        order: { kind: 'engage' },
      };
      expect(send({ kind: 'submit-command', command: forbidden })).toMatchObject({
        kind: 'error',
        code: 'read-only',
      });
      worker.pulse(150);
      expect(send({ kind: 'set-view-faction', factionId: 'absent' }, 150)).toMatchObject({
        kind: 'error',
        code: 'invalid-faction',
      });
      const switched = send({ kind: 'set-view-faction', factionId: 'hill' }, 150);
      expect(switched).toMatchObject({
        kind: 'frame',
        observation: { tick: 0, factionId: 'hill' },
        clock: { requestedRate: 0 },
      });
      const baseline = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      try {
        if (switched?.kind !== 'frame') throw new Error('Expected switched frame.');
        expect(switched.observation).toEqual(baseline.observe('hill'));
      } finally {
        baseline.dispose();
      }
      expect(responses.some(({ payload }) => payload.kind === 'command-outcome')).toBe(false);
      expect(send({ kind: 'observe' }, 150)).toMatchObject({
        kind: 'frame',
        observation: { tick: 0, factionId: 'hill' },
      });
    } finally {
      worker.dispose();
    }
  });

  it('keeps faction switching unavailable to a normal player session', () => {
    const { worker, send } = harness();
    try {
      expect(
        send({
          kind: 'initialize',
          battleId,
          scenario: createSkirmishScenario(),
          playerFactionId: 'reed',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'ready' });
      expect(send({ kind: 'set-view-faction', factionId: 'hill' })).toMatchObject({
        kind: 'error',
        code: 'read-only',
      });
      expect(send({ kind: 'observe' })).toMatchObject({
        kind: 'frame',
        observation: { factionId: 'reed', tick: 0 },
      });
    } finally {
      worker.dispose();
    }
  });

  it('advances both CPU factions to the same resolved observations as the headless session', () => {
    const scenario = createCpuSkirmishScenario();
    scenario.skirmish!.timeLimitTicks = 30;
    scenario.skirmish!.breakGraceTicks = 10;
    const { worker, responses, send } = harness();
    const baseline = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      expect(
        send({
          kind: 'initialize-spectator',
          battleId,
          scenario,
          viewFactionId: 'reed',
          initialRate: 4,
        }),
      ).toMatchObject({ kind: 'ready' });
      for (let now = 25; now <= 250; now += 25) worker.pulse(now);
      baseline.advanceTicks(30, true);
      const reed = send({ kind: 'observe' }, 250);
      expect(reed).toMatchObject({
        kind: 'frame',
        observation: { tick: 30, battleOutcome: { status: 'draw', resolvedTick: 30 } },
        clock: { requestedRate: 0 },
      });
      if (reed?.kind !== 'frame') throw new Error('Expected Reed frame.');
      expect(reed.observation).toEqual(baseline.observe('reed'));
      const hill = send({ kind: 'set-view-faction', factionId: 'hill' }, 250);
      if (hill?.kind !== 'frame') throw new Error('Expected Hill frame.');
      expect(hill.observation).toEqual(baseline.observe('hill'));
      expect(hill.observation.tick).toBe(30);
      for (const observation of [reed.observation, hill.observation]) {
        const startingPositions = new Map(
          scenario.entities
            .filter(({ factionId }) => factionId === observation.factionId)
            .map(({ entityId, positionMeters }) => [entityId, positionMeters]),
        );
        expect(
          observation.ownEntities.some(
            ({ entityId, positionMeters }) =>
              JSON.stringify(positionMeters) !== JSON.stringify(startingPositions.get(entityId)),
          ),
        ).toBe(true);
      }
      const decisions = baseline.exportTrace().aiDecisions ?? [];
      expect(new Set(decisions.map(({ factionId }) => factionId))).toEqual(
        new Set(['reed', 'hill']),
      );
      expect(responses.some(({ payload }) => payload.kind === 'command-outcome')).toBe(false);
    } finally {
      worker.dispose();
      baseline.dispose();
    }
  });
});
