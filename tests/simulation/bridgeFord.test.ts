import { beforeAll, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import {
  BRIDGE_FORD_GROUP_ID,
  BRIDGE_FORD_ROUTES,
  createBridgeFordScenario,
} from '../../packages/simulation/src/bridgeFordScenario.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';

const PROFILE = INFANTRY_TRAVERSAL_PROFILE;

beforeAll(async () => initializeRapier());

function downwardImpact(terrain: TerrainModel, x: number) {
  const projectiles = new ProjectileSystem();
  projectiles.launch([
    {
      projectileId: 'test-arrow',
      arrowProfileId: 'norse-iron-arrow',
      releasedTick: 0,
      positionMeters: { x, y: 1, z: 0 },
      velocityMetersPerSecond: { x: 0, y: -20, z: 0 },
      shooterId: 'test-archer',
      factionId: 'reed',
      sequence: 1,
    },
  ]);
  for (let tick = 1; tick <= 20 && projectiles.observe().length > 0; tick += 1) {
    projectiles.advance(tick, [], new Map(), [], terrain.bounds, terrain);
  }
  return projectiles.recentEvents().find(({ kind }) => kind === 'impact');
}

it('distinguishes dry timber, wadeable gravel and the deep channel', () => {
  const scenario = parseScenario(createBridgeFordScenario());
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const navigation = new TerrainNavigation(terrain, scenario.obstacles!);
  const acrossRiver = (x: number) => ({ from: { x, z: -6 }, to: { x, z: 6 } });

  expect(navigation.sweepIsClear(acrossRiver(-6))).toBe(true);
  expect(navigation.sweepIsClear(acrossRiver(6))).toBe(true);
  expect(navigation.sweepIsClear(acrossRiver(0))).toBe(false);
  expect(terrain.sample({ x: 0, z: 0 })!.waterDepthMeters).toBeGreaterThan(
    PROFILE.maxWadingDepthMeters,
  );
  expect(terrain.inspectSweep(acrossRiver(6), PROFILE).travelCostMeters).toBeGreaterThan(
    terrain.inspectSweep(acrossRiver(-6), PROFILE).travelCostMeters,
  );

  const sight = createBattleVisibilityGeometry(scenario.obstacles!, terrain);
  const railLine = (y: number) =>
    [
      { x: -6, y, z: 0 },
      { x: -8, y, z: 0 },
    ] as const;
  expect(sight.blocksVision(...railLine(0.85))).toBe(true);
  expect(sight.blocksVision(...railLine(1.05))).toBe(false);
  expect(sight.blocksVision({ x: 6, y: 0.85, z: 0 }, { x: 8, y: 0.85, z: 0 })).toBe(false);
  expect(downwardImpact(terrain, -6)).toMatchObject({
    result: 'ground-hit',
    positionMeters: { x: -6, y: expect.closeTo(0.25, 8), z: 0 },
  });
  expect(downwardImpact(terrain, 6)).toMatchObject({
    result: 'terrain-hit',
    positionMeters: { x: 6, y: expect.closeTo(0, 8), z: 0 },
  });
});

it.each(['causeway', 'ford'] as const)(
  'keeps the matched two-person formation on legal terrain across the %s and replays exactly',
  (crossing) => {
    const scenario = createBridgeFordScenario();
    const battleId = `bridge-and-ford-${crossing}`;
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const navigation = new TerrainNavigation(terrain, scenario.obstacles!);
    const [destinationMeters, ...remainingWaypointsMeters] = BRIDGE_FORD_ROUTES[crossing];
    const midpointX = remainingWaypointsMeters[0].x;
    const previous = new Map(
      session
        .observe('reed')
        .ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const crossed = new Set<string>();
    let maximumDepth = 0;
    let minimumSeparation = Infinity;
    try {
      expect(
        session.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: `cross-${crossing}`,
          issuerFactionId: 'reed',
          groupId: BRIDGE_FORD_GROUP_ID,
          groupRevision: 1,
          order: {
            kind: 'move',
            destinationMeters,
            destinationFacingRadians: 0,
            remainingWaypointsMeters,
          },
        }),
      ).toMatchObject({ status: 'accepted', acceptedTick: 0, executeTick: 1 });
      while (session.tick < 1_500) {
        session.advanceTicks(1);
        const observation = session.observe('reed');
        const [left, right] = observation.ownEntities.map(({ positionMeters }) => positionMeters);
        minimumSeparation = Math.min(
          minimumSeparation,
          Math.hypot(left.x - right.x, left.z - right.z),
        );
        for (const { entityId, positionMeters: to } of observation.ownEntities) {
          const from = previous.get(entityId)!;
          if (from.x !== to.x || from.z !== to.z) {
            expect(terrain.inspectSweep({ from, to }, PROFILE).traversable).toBe(true);
            expect(navigation.sweepClearsObstacles({ from, to })).toBe(true);
          }
          const footing = terrain.sample(to)!;
          expect(to.y).toBeCloseTo(footing.heightMeters, 8);
          maximumDepth = Math.max(maximumDepth, footing.waterDepthMeters);
          if (from.z < 0 && to.z >= 0) {
            const xAtMidstream = from.x - (from.z / (to.z - from.z)) * (to.x - from.x);
            expect(Math.abs(xAtMidstream - midpointX)).toBeLessThan(1.2);
            crossed.add(entityId);
          }
          previous.set(entityId, to);
        }
        if (observation.ownGroups[0].movement?.status === 'arrived') break;
      }

      const observation = session.observe('reed');
      expect(observation.ownGroups[0]).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: { x: 0, z: 11 } },
        formation: { filesPerRank: 2, facingRadians: 0 },
        movement: { status: 'arrived' },
      });
      const finalPositions = observation.ownEntities
        .map(({ positionMeters }) => positionMeters)
        .sort((left, right) => left.x - right.x);
      expect(finalPositions).toMatchObject([
        { x: expect.closeTo(-0.425, 3), z: expect.closeTo(11, 3) },
        { x: expect.closeTo(0.425, 3), z: expect.closeTo(11, 3) },
      ]);
      expect(crossed.size).toBe(2);
      expect(minimumSeparation).toBeGreaterThanOrEqual(2 * PROFILE.radiusMeters - 1e-8);
      if (crossing === 'causeway') expect(maximumDepth).toBe(0);
      else expect(maximumDepth).toBeCloseTo(0.32, 8);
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
  30_000,
);
