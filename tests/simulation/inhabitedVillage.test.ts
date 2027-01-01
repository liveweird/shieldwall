import { beforeAll, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import { createCliffHamletScenario } from '../../packages/simulation/src/cliffHamletScenario.js';
import {
  createInhabitedVillageScenario,
  INHABITED_VILLAGE_CHAPEL_ID,
  INHABITED_VILLAGE_DESTINATION,
  INHABITED_VILLAGE_GROUP_ID,
  INHABITED_VILLAGE_ROUTES,
} from '../../packages/simulation/src/inhabitedVillageScenario.js';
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

it('bounds foot paths and standing sight with the same grounded solids', () => {
  const scenario = parseScenario(createInhabitedVillageScenario());
  const source = createCliffHamletScenario(scenario.seed);
  expect(scenario.rulesetId).toBe(source.rulesetId);
  expect(scenario.entities.map(({ equipment }) => equipment)).toEqual(
    source.entities.map(({ equipment }) => equipment),
  );
  expect(scenario.entities).toHaveLength(24);
  expect(scenario.groups.every(({ initialOrder }) => initialOrder?.kind === 'hold')).toBe(true);
  expect(scenario.skirmish?.aiFactionIds).toEqual([]);
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const obstacles = scenario.obstacles!;
  expect(obstacles).toHaveLength(20);
  for (const { baseElevationMeters, boundsMeters } of obstacles) {
    expect(terrain.sample({ x: boundsMeters.minX, z: boundsMeters.minZ })?.heightMeters).toBe(
      baseElevationMeters,
    );
  }
  expect(terrain.sample(INHABITED_VILLAGE_DESTINATION)?.surface).toBe('stone');
  const navigation = new TerrainNavigation(terrain, obstacles);
  const frontGate = { from: { x: 0, z: -16 }, to: { x: 0, z: -11 } };
  const sideGate = { from: { x: -20, z: -4 }, to: { x: -16, z: -4 } };
  expect(navigation.sweepIsClear(frontGate)).toBe(true);
  expect(navigation.sweepIsClear(sideGate)).toBe(true);
  expect(navigation.sweepIsClear({ from: { x: 4, z: -16 }, to: { x: 4, z: -11 } })).toBe(false);
  expect(navigation.sweepIsClear({ from: { x: -20, z: -6 }, to: { x: -16, z: -6 } })).toBe(false);

  const vision = createBattleVisibilityGeometry(obstacles, terrain);
  const observer = {
    positionMeters: { x: 0, y: 0.3, z: 9 },
    conscious: true,
    facingRadians: Math.PI,
  };
  const sheltered = { x: -13, y: 0.3, z: -4 };
  expect(canSeeStandingTarget(observer, { ...sheltered, x: 0 }, vision)).toBe(true);
  expect(canSeeStandingTarget(observer, sheltered, vision)).toBe(false);
  const withoutChapel = obstacles.filter(
    ({ obstacleId }) => obstacleId !== INHABITED_VILLAGE_CHAPEL_ID,
  );
  expect(
    canSeeStandingTarget(
      observer,
      sheltered,
      createBattleVisibilityGeometry(withoutChapel, terrain),
    ),
  ).toBe(true);
  const roof = obstacles.find(({ obstacleId }) => obstacleId === INHABITED_VILLAGE_CHAPEL_ID)!;
  const arrow = new ProjectileSystem();
  arrow.launch([
    {
      arrowProfileId: 'norse-iron-arrow',
      positionMeters: { x: -7, y: 5.2, z: 2 },
      projectileId: 'village-roof-probe',
      velocityMetersPerSecond: { x: 0, y: -20, z: 0 },
      releasedTick: 0,
      shooterId: 'test-archer',
      factionId: 'reed',
      sequence: 1,
    },
  ]);
  for (let tick = 1; tick <= 4 && arrow.observe().length > 0; tick += 1) {
    arrow.advance(tick, [], new Map(), obstacles, terrain.bounds, terrain);
  }
  expect(arrow.recentEvents().find(({ kind }) => kind === 'impact')).toMatchObject({
    result: 'terrain-hit',
    positionMeters: { y: expect.closeTo(roof.baseElevationMeters! + roof.heightMeters, 8) },
  });
});

it.each(['south', 'west'] as const)(
  'brings the same six files through the %s gate',
  (route) => {
    const scenario = createInhabitedVillageScenario();
    const battleId = `inhabited-village-${route}`;
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const navigation = new TerrainNavigation(terrain, scenario.obstacles!);
    const memberIds = scenario.groups.find(
      ({ groupId }) => groupId === INHABITED_VILLAGE_GROUP_ID,
    )!.memberIds;
    const members = new Set(memberIds);
    const previous = new Map(
      scenario.entities
        .filter(({ entityId }) => members.has(entityId))
        .map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const crossings = new Map<string, { tick: number; offset: number }>();
    const [first, ...remainingWaypointsMeters] = INHABITED_VILLAGE_ROUTES[route];
    let sampled = 0;
    let visible = 0;
    try {
      expect(
        battle.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: `village-route-${route}`,
          issuerFactionId: 'reed',
          groupId: INHABITED_VILLAGE_GROUP_ID,
          groupRevision: 1,
          order: {
            kind: 'move',
            destinationMeters: { x: first.x, z: first.z },
            destinationFacingRadians: first.facingRadians,
            ...(remainingWaypointsMeters.length > 0 ? { remainingWaypointsMeters } : {}),
          },
        }),
      ).toMatchObject({ status: 'accepted', executeTick: 1 });

      while (battle.tick < 2_999) {
        battle.advanceTicks(1);
        const observation = battle.observe('reed');
        const inSample = new Set<string>();
        for (const { entityId, positionMeters: to } of observation.ownEntities) {
          if (!members.has(entityId)) continue;
          const from = previous.get(entityId)!;
          const start = route === 'south' ? from.z : from.x;
          const end = route === 'south' ? to.z : to.x;
          const plane = route === 'south' ? -13.7 : -17.7;
          if (from.x !== to.x || from.z !== to.z) {
            expect(navigation.sweepIsClear({ from, to })).toBe(true);
          }
          if (start < plane && end >= plane && !crossings.has(entityId)) {
            const fraction = (plane - start) / (end - start);
            const offset =
              route === 'south'
                ? from.x + fraction * (to.x - from.x)
                : from.z + fraction * (to.z - from.z) + 4;
            expect(Math.abs(offset)).toBeLessThan(
              (route === 'south' ? 3.2 : 1.7) - INFANTRY.radiusMeters,
            );
            crossings.set(entityId, { tick: battle.tick, offset });
          }
          if (
            route === 'south'
              ? Math.abs(to.z + 4) < 0.5
              : Math.abs(to.x + 13) < 0.5 && Math.abs(to.z + 4) < 1
          )
            inSample.add(entityId);
          previous.set(entityId, to);
        }
        if (inSample.size) {
          sampled += 1;
          if (
            battle
              .observe('hill')
              .enemyContacts.some(
                ({ entityId, visibility }) => visibility === 'visible' && inSample.has(entityId),
              )
          )
            visible += 1;
        }
        if (
          observation.ownGroups.find(({ groupId }) => groupId === INHABITED_VILLAGE_GROUP_ID)!
            .movement?.status === 'arrived'
        )
          break;
      }

      const observed = battle.observe('reed');
      const group = observed.ownGroups.find(
        ({ groupId }) => groupId === INHABITED_VILLAGE_GROUP_ID,
      )!;
      const { x, z } = INHABITED_VILLAGE_DESTINATION;
      expect(group).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: { x, z } },
        formation: { filesPerRank: 6, facingRadians: 0 },
        movement: { status: 'arrived' },
      });
      expect(crossings.size).toBe(6);
      expect(sampled).toBeGreaterThan(0);
      expect(visible).toBe(route === 'south' ? sampled : 0);
      if (route === 'south')
        expect(new Set([...crossings.values()].map(({ tick }) => tick)).size).toBe(1);
      else expect(new Set([...crossings.values()].map(({ tick }) => tick)).size).toBe(6);
      const final = observed.ownEntities
        .filter(({ entityId }) => members.has(entityId))
        .map(({ positionMeters }) => positionMeters);
      const ranks = final.map(({ x }) => x).sort((a, b) => a - b);
      expect(ranks[5] - ranks[0]).toBeGreaterThan(3);
      for (const position of final) {
        expect(position.z).toBeCloseTo(z, 8);
        expect(position.y).toBeCloseTo(0.3, 8);
      }
      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  },
  45_000,
);
