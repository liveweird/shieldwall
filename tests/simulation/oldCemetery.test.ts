import { beforeAll, expect, it } from 'vitest';
import { parseScenario, type PositionMeters } from '../../packages/contracts/src/index.js';
import {
  createOldCemeteryScenario,
  OLD_CEMETERY_CHAPEL_ID,
  OLD_CEMETERY_DESTINATION,
  OLD_CEMETERY_GROUP_ID,
  OLD_CEMETERY_ROUTES,
} from '../../packages/simulation/src/oldCemeteryScenario.js';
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

beforeAll(initializeRapier);

it('keeps the gate open while distinguishing waist-high graves from standing cover', () => {
  const scenario = parseScenario(createOldCemeteryScenario());
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const obstacles = scenario.obstacles!;
  const navigation = new TerrainNavigation(terrain, obstacles);
  const visibility = createBattleVisibilityGeometry(obstacles, terrain);
  const gate = { from: { x: 0, y: 1.86, z: -8.7 }, to: { x: 0, y: 1.86, z: -5.8 } };
  const wall = { from: { ...gate.from, x: 3.3 }, to: { ...gate.to, x: 3.3 } };
  const grave = { from: { x: 3.8, y: 1.86, z: -2.35 }, to: { x: 1.2, y: 1.86, z: -2.35 } };
  const aisle = { from: { x: 4.3, z: -4 }, to: { x: 4.3, z: 4 } };

  expect(navigation.sweepIsClear(gate)).toBe(true);
  expect(navigation.sweepIsClear(wall)).toBe(false);
  expect(visibility.blocksVision(gate.from, gate.to)).toBe(false);
  expect(visibility.blocksVision(wall.from, wall.to)).toBe(true);
  expect(navigation.sweepIsClear(grave)).toBe(false);
  expect(visibility.blocksVision(grave.from, grave.to)).toBe(false);
  expect(navigation.sweepIsClear(aisle)).toBe(true);
  expect(terrain.sample({ x: -12, z: 0 })).toMatchObject({ vegetation: 'woodland' });
  expect(terrain.sample({ x: 4.3, z: 0 })).toMatchObject({ surface: 'earth' });

  const sentry = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  const observer = {
    conscious: true,
    positionMeters: sentry.positionMeters,
    facingRadians: sentry.facingRadians,
  };
  const west = { x: -6.5, y: 0.24, z: 0 };
  const east = { ...west, x: 4.3 };
  expect(canSeeStandingTarget(observer, west, visibility)).toBe(false);
  expect(canSeeStandingTarget(observer, east, visibility)).toBe(true);
  const withoutChapel = obstacles.filter(({ obstacleId }) => obstacleId !== OLD_CEMETERY_CHAPEL_ID);
  expect(
    canSeeStandingTarget(observer, west, createBattleVisibilityGeometry(withoutChapel, terrain)),
  ).toBe(true);

  function shoot(positionMeters: PositionMeters, x: number, z: number) {
    const projectiles = new ProjectileSystem();
    projectiles.launch([
      {
        projectileId: 'churchyard-cover-arrow',
        arrowProfileId: 'norse-iron-arrow',
        releasedTick: 0,
        positionMeters,
        velocityMetersPerSecond: { x, y: 0, z },
        shooterId: 'test-archer',
        factionId: 'reed',
        sequence: 1,
      },
    ]);
    for (let tick = 1; tick <= 3 && projectiles.observe().length > 0; tick += 1) {
      projectiles.advance(tick, [], new Map(), obstacles, terrain.bounds, terrain);
    }
    return projectiles.recentEvents().find(({ kind }) => kind === 'impact');
  }

  expect(shoot(gate.from, 0, 36)).toBeUndefined();
  expect(shoot(wall.from, 0, 36)).toMatchObject({
    result: 'terrain-hit',
    positionMeters: { z: expect.closeTo(-7.5, 6) },
  });
  expect(shoot({ ...grave.from, y: 0.55 }, -24, 0)).toMatchObject({
    result: 'terrain-hit',
    positionMeters: { x: expect.closeTo(3, 6) },
  });
  expect(shoot(grave.from, -24, 0)).toBeUndefined();
  const chapel = { x: 1.3, y: 1.86, z: 0 };
  expect(shoot(chapel, -36, 0)).toMatchObject({
    result: 'terrain-hit',
    positionMeters: { x: expect.closeTo(0.6, 6) },
  });
  expect(shoot({ ...chapel, y: 4.6 }, -36, 0)).toBeUndefined();
});

it('routes the same rank through the gate and around either side of the chapel', () => {
  const scenario = createOldCemeteryScenario();
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const navigation = new TerrainNavigation(terrain, scenario.obstacles!);

  function cross(approach: keyof typeof OLD_CEMETERY_ROUTES) {
    const battleId = `old-cemetery-${approach}`;
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const [destinationMeters, ...remainingWaypointsMeters] = OLD_CEMETERY_ROUTES[approach];
    const previous = new Map(
      battle
        .observe('reed')
        .ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const gateCrossings = new Set<string>();
    const pathCrossings = new Set<string>();
    let midRouteTicks = 0;
    let visibleMidRouteTicks = 0;
    try {
      expect(
        battle.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: `approach-${approach}`,
          issuerFactionId: 'reed',
          groupId: OLD_CEMETERY_GROUP_ID,
          groupRevision: 1,
          order: {
            kind: 'move',
            destinationMeters,
            destinationFacingRadians: 0,
            remainingWaypointsMeters,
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
            expect(navigation.sweepIsClear({ from, to })).toBe(true);
            expect(terrain.inspectSweep({ from, to }, INFANTRY).traversable).toBe(true);
          }
          expect(to.y).toBeCloseTo(terrain.sample(to)!.heightMeters, 8);
          if (from.z < -7.125 && to.z >= -7.125) {
            const x = from.x + ((to.x - from.x) * (-7.125 - from.z)) / (to.z - from.z);
            expect(Math.abs(x)).toBeLessThan(1.4 - INFANTRY.radiusMeters);
            gateCrossings.add(entityId);
          }
          if (Math.abs(to.z) < 0.55) {
            const x = approach === 'chapel' ? -6.5 : 4.3;
            expect(Math.abs(to.x - x)).toBeLessThan(0.6);
            midRoute.add(entityId);
            pathCrossings.add(entityId);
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
          )
            visibleMidRouteTicks += 1;
        }
        if (observation.ownGroups[0].movement?.status === 'arrived') break;
      }

      const observation = battle.observe('reed');
      const { x, z } = OLD_CEMETERY_DESTINATION;
      expect(observation.ownGroups[0]).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: { x, z } },
        formation: { filesPerRank: 2, facingRadians: 0 },
        movement: { status: 'arrived' },
      });
      expect(gateCrossings.size).toBe(2);
      expect(pathCrossings.size).toBe(2);
      expect(midRouteTicks).toBeGreaterThan(0);
      expect(visibleMidRouteTicks).toBe(approach === 'chapel' ? 0 : midRouteTicks);
      expect(observation.ownEntities.map(({ positionMeters }) => positionMeters)).toMatchObject([
        { x: expect.closeTo(-0.425, 8), y: 0.24, z },
        { x: expect.closeTo(0.425, 8), y: 0.24, z },
      ]);
      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
      return { ticks: battle.tick, midRouteTicks, visibleMidRouteTicks };
    } finally {
      battle.dispose();
    }
  }

  const chapel = cross('chapel');
  const graves = cross('graves');
  expect(chapel.ticks).toBeGreaterThan(graves.ticks);
}, 30_000);
