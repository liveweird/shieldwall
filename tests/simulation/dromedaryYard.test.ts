import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseWorkerResponse,
  type FactionObservation,
  type WorkerRequestPayload,
} from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import {
  createDromedaryScenario,
  DROMEDARY_ID,
} from '../../packages/simulation/src/dromedaryScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const BATTLE_ID = 'dromedary-yard-test';

beforeAll(initializeRapier);

describe('Dromedary Yard', () => {
  it.each(['narrow', 'wide'] as const)(
    'completes a %s loop without crossing the walls',
    (layout) => {
      const scenario = createDromedaryScenario(layout);
      const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
      const radius = animalProfile('dromedary-v1').body.clearanceRadiusMeters;
      let firstCrossingX: number | undefined;
      let previousZ = scenario.animals![0].positionMeters.z;
      let previousWaypoint = 0;
      const waypointTransitions: number[] = [];
      try {
        for (let tick = 0; tick < 1_300; tick += 1) {
          session.advanceTicks(1);
          const {
            positionMeters: { x, z },
            nextWaypointIndex,
          } = session.exportTrace().finalAnimals![0];
          if (previousZ < 0 && z >= 0) firstCrossingX ??= Math.abs(x);
          if (previousWaypoint !== nextWaypointIndex) waypointTransitions.push(nextWaypointIndex);
          for (const { boundsMeters: wall } of scenario.obstacles!) {
            const dx = Math.max(wall.minX - x, 0, x - wall.maxX);
            const dz = Math.max(wall.minZ - z, 0, z - wall.maxZ);
            expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(radius - 1e-6);
          }
          previousZ = z;
          previousWaypoint = nextWaypointIndex;
        }
        if (layout === 'wide') expect(firstCrossingX).toBeLessThan(0.25);
        else expect(firstCrossingX).toBeGreaterThan(8 + radius);
        expect(waypointTransitions.slice(0, 3)).toEqual([1, 2, 0]);

        const trace = session.exportTrace();
        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(replay.exportTrace()).toEqual(trace);
        } finally {
          replay.dispose();
        }
      } finally {
        session.dispose();
      }
    },
  );

  it('lets the horse use the same narrow opening without a detour', () => {
    const scenario = createDromedaryScenario('narrow');
    scenario.animals = [{ ...scenario.animals![0], profileId: 'horse-v1', roamGait: 'trot' }];
    const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(120);
      const { positionMeters } = session.exportTrace().finalAnimals![0];
      expect(positionMeters.x).toBeCloseTo(0);
      expect(positionMeters.z).toBeGreaterThan(0.5);
    } finally {
      session.dispose();
    }
  });

  it('uses the higher dromedary sight samples across low cover and respects the high screen', () => {
    function observe(profileId: 'horse-v1' | 'dromedary-v1', wallHeight: number) {
      const scenario = createDromedaryScenario('wide');
      scenario.entities[0].positionMeters = { x: 5, y: 0, z: -5 };
      scenario.entities[0].facingRadians = 0;
      scenario.animals = [
        {
          entityId: DROMEDARY_ID,
          profileId,
          positionMeters: { x: 5, y: 0, z: 5 },
          facingRadians: 0,
        },
      ];
      scenario.obstacles![1].heightMeters = wallHeight;
      const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
      try {
        return session.observe('reed').animalContacts;
      } finally {
        session.dispose();
      }
    }

    expect(observe('horse-v1', 1.65)).toEqual([]);
    expect(observe('dromedary-v1', 1.65)).toMatchObject([
      { entityId: DROMEDARY_ID, visibility: 'visible' },
    ]);
    expect(observe('dromedary-v1', 2.85)).toEqual([]);
  });

  it.each([1, 2, 4] as const)(
    'preserves pace and last-seen contacts at equal %i× Worker ticks',
    (rate) => {
      const scenario = createDromedaryScenario('wide');
      const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
      let latest: FactionObservation | undefined;
      const worker = new WorkerSession((message) => {
        const { payload } = parseWorkerResponse(message);
        if (payload.kind === 'error') throw new Error(payload.message);
        if (payload.kind === 'ready' || payload.kind === 'frame') latest = payload.observation;
      }, createRapierSpatialQueries);
      let now = 0;
      let sequence = 0;
      const send = (payload: WorkerRequestPayload) =>
        worker.receive(
          {
            schemaVersion: 1,
            messageKind: 'request',
            requestId: `dromedary-test-${++sequence}`,
            payload,
          },
          now,
        );
      try {
        send({
          kind: 'initialize',
          battleId: BATTLE_ID,
          scenario,
          playerFactionId: 'reed',
          initialRate: 0,
        });
        now += 1_000;
        worker.pulse(now);
        send({ kind: 'observe' });
        expect(latest).toEqual(session.observe('reed'));

        send({ kind: 'set-rate', rate });
        for (const tick of [60, 160, 240, 450]) {
          while (latest!.tick < tick && now < 20_000) worker.pulse((now += 5));
          expect(latest!.tick).toBe(tick);
          session.advanceTicks(tick - session.tick);
          expect(latest).toEqual(session.observe('reed'));
          if (tick === 60)
            expect(latest!.animalContacts?.[0]).toMatchObject({
              gait: 'pace',
              visibility: 'visible',
            });
          if (tick === 240)
            expect(latest!.animalContacts?.[0]).toMatchObject({ visibility: 'last-seen' });
        }
      } finally {
        worker.dispose();
        session.dispose();
      }
    },
  );
});
