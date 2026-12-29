import { expect, it } from 'vitest';
import type { PositionMeters } from '../../packages/contracts/src/index.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { createWoodedGorgeScenario } from '../../packages/simulation/src/woodedGorgeScenario.js';

function projectile(
  from: PositionMeters,
  velocityMetersPerSecond: { x: number; y: number; z: number },
  steps: number,
) {
  const scenario = createWoodedGorgeScenario('survey');
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const arrows = new ProjectileSystem();
  arrows.launch([
    {
      projectileId: 'gorge-test-arrow',
      arrowProfileId: 'norse-iron-arrow',
      releasedTick: 0,
      shooterId: 'archer',
      factionId: 'reed',
      sequence: 0,
      positionMeters: from,
      velocityMetersPerSecond,
    },
  ]);
  for (let tick = 1; tick <= steps; tick += 1)
    arrows.advance(
      tick,
      [],
      new Map(),
      scenario.obstacles ?? [],
      scenario.arenaBoundsMeters,
      terrain,
    );
  return arrows;
}

it('shares solid trunk and bank geometry across movement, sight and projectiles', () => {
  const scenario = createWoodedGorgeScenario('survey');
  const model = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const obstacles = scenario.obstacles ?? [];
  const sight = createBattleVisibilityGeometry(obstacles, model);
  const movement = new TerrainNavigation(model, obstacles);
  const trunk = obstacles.find(({ obstacleId }) => obstacleId === 'gorge-trunk-11')!;
  const x = (trunk.boundsMeters.minX + trunk.boundsMeters.maxX) / 2;
  const from = { x, y: model.sample({ x, z: -1 })!.heightMeters + 1.45, z: -2 };
  const to = { ...from, z: 0 };
  expect(new TerrainNavigation(model, []).sweepIsClear({ from, to })).toBe(true);
  expect(createBattleVisibilityGeometry([], model).blocksVision(from, to)).toBe(false);
  expect(sight.blocksVision(from, to)).toBe(true);
  expect(movement.sweepIsClear({ from, to })).toBe(false);
  expect(projectile(from, { x: 0, y: 0, z: 30 }, 8).recentEvents()).toContainEqual(
    expect.objectContaining({
      kind: 'impact',
      result: 'terrain-hit',
      positionMeters: expect.objectContaining({ z: expect.closeTo(trunk.boundsMeters.minZ, 8) }),
    }),
  );

  const floor = { x: -6, y: 1.7, z: 0.5 };
  const across = { ...floor, x: 7 };
  expect(sight.blocksVision(floor, across)).toBe(true);
  expect(movement.sweepIsClear({ from: floor, to: across })).toBe(false);
  expect(projectile(floor, { x: 39, y: 0.5, z: 0 }, 16).recentEvents()).toContainEqual(
    expect.objectContaining({ kind: 'impact', result: 'ground-hit' }),
  );
});

it('treats the understory as optical cover while the dry woodland floor and sky lane stay usable', () => {
  const scenario = createWoodedGorgeScenario('survey');
  const model = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const obstacles = scenario.obstacles ?? [];
  const eye = (x: number, z: number) => ({
    x,
    z,
    y: model.sample({ x, z })!.heightMeters + 1.6,
  });
  const forest = { from: eye(17.5, -4.5), to: eye(17.5, 1.5) };
  expect(model.vegetationOpticalDepth(forest)).toBeGreaterThanOrEqual(1);
  expect(
    createBattleVisibilityGeometry(obstacles, model).blocksVision(forest.from, forest.to),
  ).toBe(true);
  expect(new TerrainNavigation(model, obstacles).sweepIsClear(forest)).toBe(true);
  const arrows = projectile(forest.from, { x: 0, y: 0.5, z: 35 }, 6);
  expect(arrows.observe()[0].positionMeters.z).toBeGreaterThan(forest.to.z - 0.1);
  expect(arrows.recentEvents().every(({ kind }) => kind !== 'impact')).toBe(true);

  const sight = createBattleVisibilityGeometry(obstacles, model);
  expect(sight.blocksVision(eye(10, -12), eye(10, 12))).toBe(true);
  expect(sight.blocksVision(eye(10, -1), eye(10, 12))).toBe(false);
});
