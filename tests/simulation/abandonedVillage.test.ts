import { beforeAll, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import {
  ABANDONED_VILLAGE_GREEN,
  ABANDONED_VILLAGE_GROUP_ID,
  ABANDONED_VILLAGE_ROUTES,
  createAbandonedVillageScenario,
} from '../../packages/simulation/src/abandonedVillageScenario.js';
import {
  canSeeStandingTarget,
  createBattleVisibilityGeometry,
} from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE as INFANTRY } from '../../packages/simulation/src/terrainProfiles.js';

beforeAll(async () => initializeRapier());

it('keeps the ruined openings passable and distinguishes rubble from high cover', () => {
  const scenario = parseScenario(createAbandonedVillageScenario());
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const obstacles = scenario.obstacles!;
  const navigation = new TerrainNavigation(terrain, obstacles);
  expect(navigation.sweepIsClear({ from: { x: -6.3, z: -6.5 }, to: { x: -6.3, z: -4 } })).toBe(
    true,
  );
  expect(navigation.sweepIsClear({ from: { x: -4.25, z: -6.5 }, to: { x: -4.25, z: -4 } })).toBe(
    false,
  );
  expect(navigation.sweepIsClear({ from: { x: -8.1, z: -1 }, to: { x: -10.2, z: -1 } })).toBe(true);
  expect(navigation.sweepIsClear({ from: { x: -8.1, z: 1.4 }, to: { x: -10.2, z: 1.4 } })).toBe(
    false,
  );
  expect(terrain.sample({ x: -13.1, z: 0 })!.vegetation).toBe('scrub');
  expect(terrain.sample({ x: -6.3, z: -1 })!.vegetation).toBeUndefined();

  const sentry = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  const observer = {
    conscious: true,
    positionMeters: sentry.positionMeters,
    facingRadians: sentry.facingRadians,
  };
  const sight = createBattleVisibilityGeometry(obstacles, terrain);
  const yard = { x: -6.3, y: 0.22, z: -1 };
  const lane = { ...yard, x: 0 };
  expect(canSeeStandingTarget(observer, yard, sight)).toBe(false);
  expect(canSeeStandingTarget(observer, lane, sight)).toBe(true);
  expect(canSeeStandingTarget(observer, yard, createBattleVisibilityGeometry([], terrain))).toBe(
    true,
  );

  function arrowAt(x: number, y: number) {
    const projectiles = new ProjectileSystem();
    projectiles.launch([
      {
        projectileId: 'village-cover-arrow',
        arrowProfileId: 'norse-iron-arrow',
        releasedTick: 0,
        positionMeters: { x, y, z: -6.5 },
        velocityMetersPerSecond: { x: 0, y: 0, z: 36 },
        shooterId: 'test-archer',
        factionId: 'reed',
        sequence: 1,
      },
    ]);
    for (let tick = 1; tick <= 4 && projectiles.observe().length > 0; tick += 1) {
      projectiles.advance(tick, [], new Map(), obstacles, terrain.bounds, terrain);
    }
    return projectiles.recentEvents().find(({ kind }) => kind === 'impact');
  }

  expect(arrowAt(-4.25, 0.65)).toMatchObject({
    result: 'terrain-hit',
    positionMeters: { z: expect.closeTo(-5.5, 6) },
  });
  expect(arrowAt(-4.25, 1.2)).toBeUndefined();
  expect(arrowAt(-8.1, 1.2)).toMatchObject({ result: 'terrain-hit' });
  expect(arrowAt(-6.3, 0.65)).toBeUndefined();
});

it('reaches the same green with both warriors through the lane or two yard breaches', () => {
  const scenario = createAbandonedVillageScenario();
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const navigation = new TerrainNavigation(terrain, scenario.obstacles!);

  function cross(route: keyof typeof ABANDONED_VILLAGE_ROUTES) {
    const battleId = `abandoned-village-${route}`;
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const [destinationMeters, ...remainingWaypointsMeters] = ABANDONED_VILLAGE_ROUTES[route];
    const previous = new Map(
      battle
        .observe('reed')
        .ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const southCrossings = new Set<string>();
    const westCrossings = new Set<string>();
    let midRouteTicks = 0;
    let visibleMidRouteTicks = 0;
    try {
      expect(
        battle.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: `approach-${route}`,
          issuerFactionId: 'reed',
          groupId: ABANDONED_VILLAGE_GROUP_ID,
          groupRevision: 1,
          order: {
            kind: 'move',
            destinationMeters,
            destinationFacingRadians: 0,
            ...(remainingWaypointsMeters.length > 0 ? { remainingWaypointsMeters } : {}),
          },
        }),
      ).toMatchObject({ status: 'accepted', executeTick: 1 });
      while (battle.tick < 1_800) {
        battle.advanceTicks(1);
        const observation = battle.observe('reed');
        const [left, right] = observation.ownEntities.map(({ positionMeters }) => positionMeters);
        expect(Math.hypot(right.x - left.x, right.z - left.z)).toBeGreaterThanOrEqual(
          2 * INFANTRY.radiusMeters - 1e-8,
        );
        const midRoute = new Set<string>();
        for (const { entityId, positionMeters: to } of observation.ownEntities) {
          const from = previous.get(entityId)!;
          if (from.x !== to.x || from.z !== to.z) {
            expect(terrain.inspectSweep({ from, to }, INFANTRY).traversable).toBe(true);
            expect(navigation.sweepClearsObstacles({ from, to })).toBe(true);
          }
          expect(to.y).toBeCloseTo(terrain.sample(to)!.heightMeters, 8);
          if (from.z < -5.1 && to.z >= -5.1) {
            const x = from.x + ((to.x - from.x) * (-5.1 - from.z)) / (to.z - from.z);
            if (route === 'yard') {
              expect(x).toBeGreaterThan(-7.65 + INFANTRY.radiusMeters);
              expect(x).toBeLessThan(-4.95 - INFANTRY.radiusMeters);
            } else {
              expect(Math.abs(x)).toBeLessThan(0.6);
            }
            southCrossings.add(entityId);
          }
          if (from.x > -9.2 && to.x <= -9.2) {
            const z = from.z + ((to.z - from.z) * (-9.2 - from.x)) / (to.x - from.x);
            expect(z).toBeGreaterThan(-2.5 + INFANTRY.radiusMeters);
            expect(z).toBeLessThan(0.5 - INFANTRY.radiusMeters);
            westCrossings.add(entityId);
          }
          if (Math.abs(to.z + 1) < 0.7 && (route === 'lane' || (to.x > -7.2 && to.x < -5.3))) {
            midRoute.add(entityId);
          }
          previous.set(entityId, to);
        }
        if (midRoute.size > 0) {
          midRouteTicks += 1;
          if (
            battle
              .observe('hill')
              .enemyContacts.some(
                ({ entityId, visibility }) => visibility === 'visible' && midRoute.has(entityId),
              )
          ) {
            visibleMidRouteTicks += 1;
          }
        }
        if (observation.ownGroups[0].movement?.status === 'arrived') break;
      }

      const observation = battle.observe('reed');
      expect(observation.ownGroups[0]).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: { x: 0, z: ABANDONED_VILLAGE_GREEN.z } },
        formation: { filesPerRank: 2, facingRadians: 0 },
        movement: { status: 'arrived' },
      });
      expect(southCrossings.size).toBe(2);
      expect(westCrossings.size).toBe(route === 'yard' ? 2 : 0);
      expect(midRouteTicks).toBeGreaterThan(0);
      expect(visibleMidRouteTicks).toBe(route === 'yard' ? 0 : midRouteTicks);
      const positions = observation.ownEntities.map(({ positionMeters }) => positionMeters);
      expect(positions).toMatchObject([
        { x: expect.closeTo(-0.425, 8), y: 0.22, z: ABANDONED_VILLAGE_GREEN.z },
        { x: expect.closeTo(0.425, 8), y: 0.22, z: ABANDONED_VILLAGE_GREEN.z },
      ]);
      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
      return battle.tick;
    } finally {
      battle.dispose();
    }
  }

  const lane = cross('lane');
  const yard = cross('yard');
  expect(yard).toBeGreaterThan(lane);
}, 30_000);
