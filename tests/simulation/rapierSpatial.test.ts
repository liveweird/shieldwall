import { beforeAll, describe, expect, it } from 'vitest';

import type {
  ArenaObstacle,
  Scenario,
  WorkerResponse,
} from '../../packages/contracts/src/index.js';
import { createChokepointScenario } from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import {
  createRapierSpatialQueries,
  RapierStaticSpatialQueries,
} from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession, RAPIER_SPATIAL_RULESET_ID } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
} from '../../packages/simulation/src/spatial.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const arena = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
const wall: ArenaObstacle = {
  obstacleId: 'thin-wall',
  boundsMeters: { minX: -0.05, maxX: 0.05, minZ: -1, maxZ: 1 },
  heightMeters: 1.5,
};

beforeAll(async () => {
  await initializeRapier();
});

describe('Rapier static spatial queries', () => {
  it('uses continuous capsule casts across thin geometry and intersection queries for stationary actors', () => {
    const queries = new RapierStaticSpatialQueries(arena, [wall]);
    try {
      expect(queries.sweepIsClear({ from: { x: -3, z: 0 }, to: { x: 3, z: 0 } })).toBe(false);
      expect(queries.sweepIsClear({ from: { x: -3, z: 1.37 }, to: { x: 3, z: 1.37 } })).toBe(true);
      expect(queries.sweepIsClear({ from: { x: 0, z: 0 }, to: { x: 0, z: 0 } })).toBe(false);
      expect(queries.sweepIsClear({ from: { x: 0, z: 0 }, to: { x: 3, z: 0 } })).toBe(false);
      expect(queries.sweepIsClear({ from: { x: 2, z: 0 }, to: { x: 2, z: 0 } })).toBe(true);
      expect(queries.sweepIsClear({ from: { x: -9.5, z: 0 }, to: { x: -9.9, z: 0 } })).toBe(false);
      expect(queries.diagnostics()).toEqual({ backend: 'rapier', shapeCasts: 3, overlapChecks: 4 });
    } finally {
      queries.dispose();
    }
    expect(() => queries.sweepIsClear({ from: { x: 0, z: 2 }, to: { x: 0, z: 3 } })).toThrow(
      /disposed/,
    );
    expect(() => queries.dispose()).not.toThrow();
  });

  it('keeps short movement clear beside a long wall even at large coordinates', () => {
    for (const x of [0, 9990]) {
      const queries = new RapierStaticSpatialQueries(
        { minX: x - 10, maxX: x + 10, minZ: -200, maxZ: 200 },
        [{ ...wall, boundsMeters: { minX: x - 0.5, maxX: x + 0.5, minZ: -128, maxZ: 128 } }],
      );
      try {
        const from = { x: x + 0.87, z: -127 };
        const to = { x: x + 0.87, z: -126.94 };
        expect(queries.sweepIsClear({ from, to })).toBe(true);
        expect(queries.sweepIsClear({ from: to, to: from })).toBe(true);
        expect(queries.sweepIsClear({ from, to: from })).toBe(true);
        expect(queries.sweepIsClear({ from, to: { x: x + 0.819, z: -127 } })).toBe(false);
      } finally {
        queries.dispose();
      }
    }
  });

  it('casts against actual solid height with repeatable results', () => {
    const tall = new RapierStaticSpatialQueries(arena, [wall]);
    const low = new RapierStaticSpatialQueries(arena, [{ ...wall, heightMeters: 0.02 }]);
    const besideWall = { from: { x: -3, z: 1.24 }, to: { x: 3, z: 1.24 } };
    try {
      for (let iteration = 0; iteration < 4; iteration += 1) {
        expect(tall.sweepIsClear(besideWall)).toBe(false);
        expect(low.sweepIsClear(besideWall)).toBe(true);
      }
    } finally {
      tall.dispose();
      low.dispose();
    }
  });
});

function spatialScenario(): Scenario {
  return { ...createChokepointScenario(), rulesetId: RAPIER_SPATIAL_RULESET_ID };
}

function move(
  battleId: string,
  commandId: string,
  groupId: string,
  issuerFactionId: string,
  x: number,
  z: number,
) {
  return {
    schemaVersion: 1 as const,
    battleId,
    commandId,
    groupId,
    groupRevision: 1,
    issuerFactionId,
    order: { kind: 'move' as const, destinationMeters: { x, z } },
  };
}

describe('authoritative Rapier movement', () => {
  it('requires explicit static spatial support for the new ruleset', () => {
    expect(() => new BattleSession('missing-factory', spatialScenario())).toThrow(
      /spatial factory/i,
    );
  });

  it('reports spatial initialization failure as an internal Worker error with its cause', () => {
    const responses: WorkerResponse[] = [];
    const worker = new WorkerSession(
      (response) => responses.push(response),
      () => {
        throw new Error('Rapier initialization failed: WebAssembly unavailable');
      },
    );
    worker.receive(
      {
        schemaVersion: 1,
        messageKind: 'request',
        requestId: 'init',
        payload: {
          kind: 'initialize',
          battleId: 'failed-init',
          scenario: spatialScenario(),
          playerFactionId: 'reed',
          initialRate: 0,
        },
      },
      0,
    );
    expect(responses.at(-1)?.payload).toMatchObject({
      kind: 'error',
      code: 'internal-error',
      message: 'Rapier initialization failed: WebAssembly unavailable',
    });
  });

  it('uses real queries during adaptive gate movement and replays the same observed positions', () => {
    const session = new BattleSession(
      'physics-gate',
      spatialScenario(),
      createRapierSpatialQueries,
    );
    try {
      session.submit('reed', move('physics-gate', 'cross', 'reed-line', 'reed', -7, -6));
      let before = session.observe('reed').ownEntities;
      let crossed = false;
      for (let tick = 0; tick < 1400; tick++) {
        session.advanceTicks(1);
        const observation = session.observe('reed');
        const after = observation.ownEntities;
        for (let left = 0; left < 8; left++) {
          const from = before[left].positionMeters;
          const to = after[left].positionMeters;
          expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeLessThanOrEqual(0.06 + 1e-8);
          if (to.z >= -3 && to.z <= -1) {
            crossed = true;
            expect(Math.abs(to.x + 7)).toBeLessThanOrEqual(0.95 - CHARACTER_RADIUS_METERS + 1e-8);
          }
          for (let right = left + 1; right < after.length; right++) {
            expect(
              segmentsWithinDistance(
                { from, to },
                { from: before[right].positionMeters, to: after[right].positionMeters },
                2 * CHARACTER_RADIUS_METERS,
              ),
            ).toBe(false);
          }
        }
        before = after;
        if (observation.ownGroups[0].movement?.status === 'arrived') break;
      }
      expect(crossed).toBe(true);
      expect(session.observe('reed').ownGroups[0].movement?.status).toBe('arrived');
      expect(session.spatialDiagnostics()?.shapeCasts).toBeGreaterThan(100);
      const trace = session.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      session.dispose();
    }
    expect(() => session.advanceTicks(1)).toThrow(/disposed/);
  });

  it('moves two 100-warrior groups with real static queries and no character overlap', () => {
    const scenario: Scenario = {
      schemaVersion: 1,
      scenarioId: 'spatial-population',
      rulesetId: RAPIER_SPATIAL_RULESET_ID,
      seed: 200,
      tickHz: 30,
      arenaBoundsMeters: { minX: -50, maxX: 50, minZ: -30, maxZ: 30 },
      factionIds: ['reed', 'hill'],
      entities: ['reed', 'hill'].flatMap((factionId) =>
        Array.from({ length: 100 }, (_, index) => ({
          entityId: `${factionId}-${index}`,
          factionId,
          speciesId: 'human',
          capabilities: ['group-movement' as const],
          positionMeters: { x: (index - 49.5) * 0.8, y: 0, z: factionId === 'reed' ? 8 : -8 },
          facingRadians: factionId === 'reed' ? 0 : Math.PI,
        })),
      ),
      groups: ['reed', 'hill'].map((factionId) => ({
        groupId: `${factionId}-line`,
        factionId,
        memberIds: Array.from({ length: 100 }, (_, index) => `${factionId}-${index}`),
      })),
      obstacles: [wall],
      contactPolicy: 'hidden',
    };
    const session = new BattleSession('spatial-population', scenario, createRapierSpatialQueries);
    try {
      session.submit(
        'reed',
        move('spatial-population', 'advance-reed', 'reed-line', 'reed', 0, 13),
      );
      session.submit(
        'hill',
        move('spatial-population', 'advance-hill', 'hill-line', 'hill', 0, -13),
      );
      session.advanceTicks(90);
      const entities = [
        ...session.observe('reed').ownEntities,
        ...session.observe('hill').ownEntities,
      ];
      for (const faction of ['reed', 'hill'])
        expect(session.observe(faction).ownGroups[0].movement?.status).toBe('arrived');
      for (let left = 0; left < entities.length; left++) {
        for (let right = left + 1; right < entities.length; right++) {
          expect(
            Math.hypot(
              entities[left].positionMeters.x - entities[right].positionMeters.x,
              entities[left].positionMeters.z - entities[right].positionMeters.z,
            ),
          ).toBeGreaterThanOrEqual(2 * CHARACTER_RADIUS_METERS);
        }
      }
      expect(session.spatialDiagnostics()?.shapeCasts).toBeGreaterThan(16000);
    } finally {
      session.dispose();
    }
  });

  it.each([1, 2, 4] as const)(
    'uses the same fixed-tick Rapier session through the Worker protocol at %sx',
    (rate) => {
      const scenario = spatialScenario();
      const battleId = 'rapier-worker';
      const direct = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      const responses: WorkerResponse[] = [];
      const worker = new WorkerSession(
        (response) => responses.push(response),
        createRapierSpatialQueries,
      );
      const issue = move(battleId, 'advance-reserve', 'reed-reserve', 'reed', -5, 20);
      const request = (requestId: string, payload: unknown) => ({
        schemaVersion: 1,
        messageKind: 'request',
        requestId,
        payload,
      });
      try {
        worker.receive(
          request('init', {
            kind: 'initialize',
            battleId,
            scenario,
            playerFactionId: 'reed',
            initialRate: rate,
          }),
          0,
        );
        worker.receive(request('move', { kind: 'submit-command', command: issue }), 0);
        direct.submit('reed', issue);
        direct.advanceTicks(120);
        for (let wallMs = 5; wallMs <= 4000 / rate; wallMs += 5) worker.pulse(wallMs);
        worker.receive(request('observe', { kind: 'observe' }), 4000 / rate);
        const last = responses.at(-1)?.payload;
        expect(last?.kind).toBe('frame');
        if (last?.kind !== 'frame') throw new Error('Expected worker frame.');
        expect(last.observation).toEqual(direct.observe('reed'));
      } finally {
        worker.dispose();
        direct.dispose();
      }
    },
  );
});
