import { beforeAll, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import { CLIFF_HAMLET_REED_START } from '../../packages/simulation/src/cliffHamletScenario.js';
import {
  CLIFF_HAMLET_HILLSIDE_DESTINATION,
  CLIFF_HAMLET_HILLSIDE_GROUP_ID,
  CLIFF_HAMLET_HILLSIDE_ROUTES,
  createCliffHamletHillsideScenario,
} from '../../packages/simulation/src/cliffHamletHillsideScenario.js';
import { createHamletYardScenario } from '../../packages/simulation/src/hamletYardScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE as INFANTRY } from '../../packages/simulation/src/terrainProfiles.js';

beforeAll(async () => initializeRapier());

type Approach = keyof typeof CLIFF_HAMLET_HILLSIDE_ROUTES;

it('keeps the existing buildings grounded and gives the switchback longer, gentler legs', () => {
  const scenario = parseScenario(createCliffHamletHillsideScenario());
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  expect(scenario.scenarioId).toBe('cliff-hamlet-hillside');
  expect(terrain.sample(CLIFF_HAMLET_REED_START)?.heightMeters).toBe(0.6);
  expect(terrain.sample(CLIFF_HAMLET_HILLSIDE_DESTINATION)?.heightMeters).toBe(8.6);
  expect(terrain.sample({ x: -13, z: -5 })?.surface).toBe('earth');
  expect(terrain.sample({ x: 8, z: 2 })?.surface).toBe('stone');
  expect(terrain.sample({ x: 3, z: 0 })?.vegetation).toBe('woodland');
  expect(terrain.sample({ x: 26, z: 16 })?.heightMeters).toBeLessThan(
    terrain.sample({ x: 10, z: 16 })!.heightMeters,
  );

  const yard = createHamletYardScenario();
  for (const obstacle of yard.obstacles ?? []) {
    expect(
      scenario.obstacles?.find(({ obstacleId }) => obstacleId === obstacle.obstacleId),
    ).toEqual(obstacle);
    const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
    for (const x of [minX, maxX]) {
      for (const z of [minZ, maxZ]) {
        expect(terrain.sample({ x, z })?.heightMeters).toBe(obstacle.baseElevationMeters);
      }
    }
  }

  function measure(approach: Approach) {
    let distance = 0;
    let steepestLeg = 0;
    let from = CLIFF_HAMLET_REED_START;
    for (const to of CLIFF_HAMLET_HILLSIDE_ROUTES[approach]) {
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      const rise = terrain.sample(to)!.heightMeters - terrain.sample(from)!.heightMeters;
      steepestLeg = Math.max(steepestLeg, rise / length);
      distance += length;
      from = to;
    }
    return { distance, steepestLeg };
  }
  const open = measure('switchback');
  const screened = measure('screened');
  expect(open.distance).toBeGreaterThan(screened.distance + 15);
  expect(screened.steepestLeg).toBeGreaterThan(open.steepestLeg + 0.12);
});

it('takes the same six files up both sides, with less exposure on the screened trail', () => {
  const scenario = createCliffHamletHillsideScenario();
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);

  function climb(approach: Approach) {
    const battleId = `hillside-${approach}`;
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const [destinationMeters, ...remainingWaypointsMeters] = CLIFF_HAMLET_HILLSIDE_ROUTES[approach];
    const previous = new Map(
      battle
        .observe('reed')
        .ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const crossed = new Set<string>();
    const phases = new Set<string>();
    let exposureSamples = 0;
    let visibleSamples = 0;
    let narrowestSpan = Infinity;
    try {
      expect(
        battle.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: `climb-${approach}`,
          issuerFactionId: 'reed',
          groupId: CLIFF_HAMLET_HILLSIDE_GROUP_ID,
          groupRevision: 1,
          order: { kind: 'move', destinationMeters, remainingWaypointsMeters },
        }),
      ).toMatchObject({ status: 'accepted', executeTick: 1 });

      while (battle.tick < 2_400) {
        battle.advanceTicks(1);
        const {
          ownEntities,
          ownGroups: [line],
        } = battle.observe('reed');
        if (line.movement?.phase) phases.add(line.movement.phase);
        const xs = ownEntities.map(({ positionMeters }) => positionMeters.x);
        narrowestSpan = Math.min(narrowestSpan, Math.max(...xs) - Math.min(...xs));
        for (const { entityId, positionMeters: to } of ownEntities) {
          const from = previous.get(entityId)!;
          if (from.z < 0 && to.z >= 0) {
            const crossingX = from.x - ((to.x - from.x) * from.z) / (to.z - from.z);
            expect(approach === 'switchback' ? crossingX < -2 : crossingX > 5).toBe(true);
            crossed.add(entityId);
          }
          if (
            (from.x !== to.x || from.z !== to.z) &&
            !terrain.inspectSweep({ from, to }, INFANTRY).traversable
          ) {
            throw new Error(
              `${entityId} crossed impassable terrain on the ${approach} route at tick ${battle.tick}`,
            );
          }
          if (
            scenario.obstacles?.some(
              ({ boundsMeters: b }) =>
                to.x > b.minX && to.x < b.maxX && to.z > b.minZ && to.z < b.maxZ,
            )
          ) {
            throw new Error(
              `${entityId} entered a solid on the ${approach} route at tick ${battle.tick}`,
            );
          }
          previous.set(entityId, to);
        }
        if (battle.tick % 5 === 0) {
          const climbing = ownEntities.filter(({ positionMeters: { y } }) => y > 3 && y < 6.6);
          if (climbing.length > 0) {
            const contacts = battle.observe('hill').enemyContacts;
            exposureSamples += climbing.length;
            visibleSamples += climbing.filter(({ entityId }) =>
              contacts.some(
                (contact) => contact.entityId === entityId && contact.visibility === 'visible',
              ),
            ).length;
          }
        }
        if (
          line.movement?.status === 'arrived' &&
          line.activeOrder.kind === 'move' &&
          line.activeOrder.destinationMeters.z === CLIFF_HAMLET_HILLSIDE_DESTINATION.z
        )
          break;
      }

      const {
        ownEntities,
        ownGroups: [line],
      } = battle.observe('reed');
      expect(line).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: { x: 0, z: 10 } },
        formation: { filesPerRank: 6, facingRadians: 0 },
        movement: { status: 'arrived' },
      });
      expect(crossed.size).toBe(6);
      const positions = ownEntities
        .map(({ positionMeters }) => positionMeters)
        .sort((a, b) => a.x - b.x);
      expect(positions).toEqual(
        [-1.875, -1.125, -0.375, 0.375, 1.125, 1.875].map((x) => ({ x, y: 8.6, z: 10 })),
      );
      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
      return {
        tick: battle.tick,
        exposureSamples,
        visibleSamples,
        phases: [...phases],
        narrowestSpan,
      };
    } finally {
      battle.dispose();
    }
  }

  const open = climb('switchback');
  const screened = climb('screened');
  for (const { exposureSamples, phases, narrowestSpan } of [open, screened]) {
    expect(exposureSamples).toBeGreaterThan(200);
    expect(phases).toEqual([]);
    expect(narrowestSpan).toBeCloseTo(3.75, 4);
  }
  expect(
    open.visibleSamples / open.exposureSamples - screened.visibleSamples / screened.exposureSamples,
  ).toBeGreaterThan(0.15);
  expect(screened.tick).toBeLessThan(open.tick);
}, 90_000);
