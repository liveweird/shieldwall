import { beforeAll, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import {
  createMarshBasinScenario,
  MARSH_BASIN_ASSEMBLY,
  MARSH_BASIN_GROUP_ID,
  MARSH_BASIN_ROUTES,
} from '../../packages/simulation/src/marshBasinScenario.js';
import {
  canSeeStandingTarget,
  createBattleVisibilityGeometry,
} from '../../packages/simulation/src/perception.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE as INFANTRY } from '../../packages/simulation/src/terrainProfiles.js';

beforeAll(async () => initializeRapier());

it('screens the firm ridge, exposes the muddy lane and makes the intervening pools impassable', () => {
  const scenario = parseScenario(createMarshBasinScenario());
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const firm = terrain.sample({ x: -7, z: 0 })!;
  const wet = terrain.sample({ x: 5, z: 0 })!;
  expect(firm).toMatchObject({ surface: 'earth', waterDepthMeters: 0 });
  expect(wet).toMatchObject({ surface: 'mud', waterDepthMeters: 0.32 });
  expect(terrain.sample({ x: -1.5, z: 0 })!.vegetation).toBe('scrub');
  for (const x of [-10.5, 2]) {
    expect(terrain.sample({ x, z: 0 })!.waterDepthMeters).toBeGreaterThan(
      INFANTRY.maxWadingDepthMeters,
    );
    expect(
      terrain.inspectSweep({ from: { x, z: -7.5 }, to: { x, z: 7.5 } }, INFANTRY),
    ).toMatchObject({ traversable: false });
  }

  const sentry = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  const observer = {
    conscious: true,
    positionMeters: sentry.positionMeters,
    facingRadians: sentry.facingRadians,
  };
  const sight = createBattleVisibilityGeometry([], terrain);
  const firmTarget = { x: -7, y: firm.heightMeters, z: 0 };
  expect(canSeeStandingTarget(observer, firmTarget, sight)).toBe(false);
  expect(canSeeStandingTarget(observer, { x: 5, y: wet.heightMeters, z: 0 }, sight)).toBe(true);
  const cleared = structuredClone(scenario.terrain!);
  for (const cell of cleared.cells) delete cell.vegetation;
  const sightWithoutScrub = createBattleVisibilityGeometry(
    [],
    new TerrainModel(scenario.arenaBoundsMeters, cleared),
  );
  expect(canSeeStandingTarget(observer, firmTarget, sightWithoutScrub)).toBe(true);
});

it('crosses with the same line and northern assembly, spending longer in exposed mud', () => {
  const scenario = createMarshBasinScenario();
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);

  function cross(route: keyof typeof MARSH_BASIN_ROUTES) {
    const battleId = `marsh-basin-${route}`;
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const [destinationMeters, ...remainingWaypointsMeters] = MARSH_BASIN_ROUTES[route];
    const previous = new Map(
      battle
        .observe('reed')
        .ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const midstream = new Set<string>();
    let maximumDepth = 0;
    let exposedInMiddle = false;
    try {
      expect(
        battle.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: `cross-${route}`,
          issuerFactionId: 'reed',
          groupId: MARSH_BASIN_GROUP_ID,
          groupRevision: 1,
          order: {
            kind: 'move',
            destinationMeters,
            destinationFacingRadians: 0,
            remainingWaypointsMeters,
          },
        }),
      ).toMatchObject({ status: 'accepted', executeTick: 1 });
      while (battle.tick < 1_600) {
        battle.advanceTicks(1);
        const observation = battle.observe('reed');
        const [left, right] = observation.ownEntities.map(({ positionMeters }) => positionMeters);
        expect(Math.hypot(right.x - left.x, right.z - left.z)).toBeGreaterThanOrEqual(
          2 * INFANTRY.radiusMeters - 1e-8,
        );
        const inMiddle = new Set<string>();
        for (const { entityId, positionMeters: to } of observation.ownEntities) {
          const from = previous.get(entityId)!;
          if (from.x !== to.x || from.z !== to.z) {
            expect(terrain.inspectSweep({ from, to }, INFANTRY).traversable).toBe(true);
          }
          const footing = terrain.sample(to)!;
          expect(to.y).toBeCloseTo(footing.heightMeters, 8);
          maximumDepth = Math.max(maximumDepth, footing.waterDepthMeters);
          if (from.z < 0 && to.z >= 0) {
            const crossingX = from.x - ((to.x - from.x) * from.z) / (to.z - from.z);
            expect(Math.abs(crossingX - (route === 'firm' ? -7 : 5))).toBeLessThan(1.2);
            midstream.add(entityId);
          }
          if (Math.abs(to.z) <= 0.8) inMiddle.add(entityId);
          previous.set(entityId, to);
        }
        if (inMiddle.size > 0) {
          const hillContacts = battle.observe('hill').enemyContacts;
          exposedInMiddle ||= hillContacts.some(
            ({ entityId, visibility }) => visibility === 'visible' && inMiddle.has(entityId),
          );
        }
        if (observation.ownGroups[0].movement?.status === 'arrived') break;
      }

      const observation = battle.observe('reed');
      expect(observation.ownGroups[0]).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: { x: 0, z: MARSH_BASIN_ASSEMBLY.z } },
        formation: { filesPerRank: 2, facingRadians: 0 },
        movement: { status: 'arrived' },
      });
      expect(midstream.size).toBe(2);
      const positions = observation.ownEntities
        .map(({ positionMeters }) => positionMeters)
        .sort((left, right) => left.x - right.x);
      expect(positions).toMatchObject([
        { x: expect.closeTo(-0.425, 3), z: MARSH_BASIN_ASSEMBLY.z },
        { x: expect.closeTo(0.425, 3), z: MARSH_BASIN_ASSEMBLY.z },
      ]);
      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
      return { tick: battle.tick, maximumDepth, exposedInMiddle, positions };
    } finally {
      battle.dispose();
    }
  }

  const firm = cross('firm');
  const mud = cross('mud');
  expect(firm.maximumDepth).toBe(0);
  expect(firm.exposedInMiddle).toBe(false);
  expect(mud.maximumDepth).toBeCloseTo(0.32, 8);
  expect(mud.exposedInMiddle).toBe(true);
  expect(mud.positions).toEqual(firm.positions);
  expect(mud.tick).toBeGreaterThan(firm.tick);
}, 30_000);
