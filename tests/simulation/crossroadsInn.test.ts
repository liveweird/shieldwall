import { beforeAll, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import { createCrossroadsInnScenario } from '../../packages/simulation/src/crossroadsInnScenario.js';
import { crossroadsInnRun } from '../../packages/simulation/src/headless.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';

beforeAll(async () => {
  await initializeRapier();
});

it('screens the yard from the junction and leaves both stone gateways physically open', () => {
  const scenario = parseScenario(createCrossroadsInnScenario());
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const obstacles = scenario.obstacles!;
  const navigation = new TerrainNavigation(terrain, obstacles);
  const sight = createBattleVisibilityGeometry(obstacles, terrain);
  const observer = { x: 0, y: 1.9, z: 12.5 };
  expect(sight.blocksVision(observer, { x: 0, y: 1.9, z: -8 })).toBe(false);
  expect(sight.blocksVision(observer, { x: 11.4, y: 1.9, z: -8 })).toBe(true);

  const southGate = { from: { x: 11.4, z: -15 }, to: { x: 11.4, z: -12 } };
  const northGate = { from: { x: 11.8, z: -5 }, to: { x: 11.8, z: -2 } };
  const southWall = { from: { x: 8.6, z: -15 }, to: { x: 8.6, z: -12 } };
  expect(navigation.sweepIsClear(southGate)).toBe(true);
  expect(navigation.sweepIsClear(northGate)).toBe(true);
  expect(navigation.sweepIsClear(southWall)).toBe(false);
  expect(sight.blocksVision({ ...southWall.from, y: 1.52 }, { ...southWall.to, y: 1.52 })).toBe(
    true,
  );
  expect(sight.blocksVision({ ...southWall.from, y: 1.92 }, { ...southWall.to, y: 1.92 })).toBe(
    false,
  );
});

it.each(['road', 'yard'] as const)(
  'brings a full rank to the same junction via the %s approach and replays exactly',
  (approach) => {
    const { battleId, scenario, commands, finalTick } = crossroadsInnRun(approach);
    // Keep the line under the player's route order while measuring passage geometry.
    scenario.skirmish!.aiFactionIds = [];
    for (const group of scenario.groups) group.initialOrder = { kind: 'hold' };
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const opening = commands![0];
    const members = new Set(
      scenario.groups.find(({ groupId }) => groupId === 'reed-wall')!.memberIds,
    );
    const previous = new Map(
      scenario.entities
        .filter(({ entityId }) => members.has(entityId))
        .map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const southCrossings = new Set<string>();
    const northCrossings = new Set<string>();
    const phases = new Set<string>();
    try {
      expect(battle.submit(opening.boundFactionId, opening.command).status).toBe('accepted');
      while (battle.tick < finalTick) {
        battle.advanceTicks(1);
        const observation = battle.observe('reed');
        const group = observation.ownGroups.find(({ groupId }) => groupId === 'reed-wall')!;
        if (group.movement?.phase) phases.add(group.movement.phase);
        for (const { entityId, positionMeters } of observation.ownEntities) {
          const prior = previous.get(entityId);
          if (!prior) continue;
          const { x, z } = positionMeters;
          expect(
            scenario.obstacles!.some(
              ({ boundsMeters: b }) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ,
            ),
          ).toBe(false);
          if (approach === 'yard' && prior.z < -13.8 && z >= -13.8) {
            const crossing = prior.x + ((-13.8 - prior.z) / (z - prior.z)) * (x - prior.x);
            expect(crossing).toBeGreaterThan(9.85);
            expect(crossing).toBeLessThan(12.95);
            southCrossings.add(entityId);
          }
          if (approach === 'yard' && prior.z < -3.8 && z >= -3.8) {
            const crossing = prior.x + ((-3.8 - prior.z) / (z - prior.z)) * (x - prior.x);
            expect(crossing).toBeGreaterThan(10.5);
            expect(crossing).toBeLessThan(14);
            northCrossings.add(entityId);
          }
          previous.set(entityId, positionMeters);
        }
        if (group.movement?.status === 'arrived') break;
      }
      const observation = battle.observe('reed');
      const group = observation.ownGroups.find(({ groupId }) => groupId === 'reed-wall')!;
      expect(group.movement?.status).toBe('arrived');
      expect(observation.ownEntities.filter(({ entityId }) => members.has(entityId))).toHaveLength(
        6,
      );
      expect(southCrossings.size).toBe(approach === 'yard' ? 6 : 0);
      expect(northCrossings.size).toBe(approach === 'yard' ? 6 : 0);
      expect(phases.has('compressing')).toBe(approach === 'yard');

      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  },
  30_000,
);
