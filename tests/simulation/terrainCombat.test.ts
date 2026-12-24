import { NullEngine, Scene, TransformNode } from '@babylonjs/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseScenario, type PositionMeters } from '../../packages/contracts/src/index.js';
import {
  createBattleVisibilityGeometry,
  createVisualFrame,
  TerrainSightCache,
} from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  createFordScenario,
  createTerrainSightScenario,
} from '../../packages/simulation/src/terrainScenario.js';
import { createTerrainMeshes } from '../../src/battlefield/terrainMesh.js';

beforeAll(async () => {
  await initializeRapier();
});

function launchAt(model: TerrainModel, positionMeters: PositionMeters, velocity: PositionMeters) {
  const system = new ProjectileSystem();
  system.launch([
    {
      projectileId: 'test-arrow',
      arrowProfileId: 'norse-iron-arrow',
      releasedTick: 0,
      positionMeters,
      velocityMetersPerSecond: velocity,
      shooterId: 'reed-1',
      factionId: 'reed',
      sequence: 1,
    },
  ]);
  for (let tick = 1; tick <= 60 && system.observe().length > 0; tick += 1) {
    expect(system.advance(tick, [], new Map(), [], model.bounds, model)).toEqual([]);
  }
  return system.recentEvents().find(({ kind }) => kind === 'impact');
}

describe('S18 terrain world geometry in combat and perception', () => {
  it('renders flooded woodland that still contributes authoritative sight cover', () => {
    const source = createTerrainSightScenario();
    const terrain = parseScenario({
      ...source,
      terrain: {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [-0.3, -0.3, -0.3, -0.3],
        cells: [{ surface: 'earth', waterSurfaceMeters: 0, vegetation: 'woodland' }],
      },
    }).terrain!;
    const model = new TerrainModel(source.arenaBoundsMeters, terrain);
    expect(
      model.vegetationOpticalDepth({ from: { x: 0, y: 1, z: -4 }, to: { x: 0, y: 1, z: 4 } }),
    ).toBeGreaterThan(1);
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const { vegetation, waterTriangles } = createTerrainMeshes(
        scene,
        new TransformNode('terrain-root', scene),
        model,
        terrain,
      );
      expect(waterTriangles).toBe(2);
      expect(vegetation.map(({ name }) => name)).toEqual(['woodland-trunk', 'woodland-crown']);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('reuses unchanged exact sight rays while rechecking facing, pose and geometry changes', () => {
    const scenario = createTerrainSightScenario();
    const observer = scenario.entities[0];
    const target = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
    observer.positionMeters = { x: 0, y: 0, z: 0 };
    observer.facingRadians = 0;
    target.positionMeters = { x: 0, y: 0, z: 4 };
    const cache = new TerrainSightCache();
    let queries = 0;
    const geometry = {
      blocksVision(_from: PositionMeters, to: PositionMeters) {
        queries += 1;
        return to.x > 0.7;
      },
    };
    const sees = (tick: number) =>
      createVisualFrame(tick, [observer, target], geometry, cache).canSeeEntity(
        observer.entityId,
        target.entityId,
      );
    expect(sees(1)).toBe(true);
    expect(sees(2)).toBe(true);
    expect(queries).toBe(1);
    observer.facingRadians = Math.PI;
    expect(sees(3)).toBe(false);
    expect(queries).toBe(1);
    observer.facingRadians = 0;
    target.positionMeters.x = 1;
    expect(sees(4)).toBe(false);
    expect(queries).toBeGreaterThan(1);
    expect(
      createVisualFrame(5, [observer, target], { blocksVision: () => false }, cache).canSeeEntity(
        observer.entityId,
        target.entityId,
      ),
    ).toBe(true);
  });

  it('stops a flying arrow at the real ridge surface and water surface respectively', () => {
    const ridgeScenario = createTerrainSightScenario();
    const ridge = new TerrainModel(ridgeScenario.arenaBoundsMeters, ridgeScenario.terrain!);
    const obstructed = launchAt(ridge, { x: -6, y: 1.3, z: 8 }, { x: 0, y: 0, z: -45 });
    expect(obstructed).toMatchObject({ kind: 'impact', result: 'ground-hit' });
    expect(obstructed!.positionMeters.y).toBeCloseTo(
      ridge.sample(obstructed!.positionMeters)!.heightMeters,
      7,
    );
    expect(obstructed!.positionMeters.y).toBeGreaterThan(1);

    const fordScenario = createFordScenario();
    const ford = new TerrainModel(fordScenario.arenaBoundsMeters, fordScenario.terrain!);
    const splash = launchAt(ford, { x: 0, y: 0.6, z: 0 }, { x: 0, y: -20, z: 0 });
    expect(splash).toMatchObject({
      kind: 'impact',
      result: 'terrain-hit',
      positionMeters: { x: 0, z: 0 },
    });
    expect(splash!.positionMeters.y).toBeCloseTo(0, 9);
    expect(ford.sample(splash!.positionMeters)!.heightMeters).toBeLessThan(-0.3);
  });

  it('separately hides a ridge group in elevation and a grove group in the understory', () => {
    const scenario = createTerrainSightScenario();
    const terrain = scenario.terrain!;
    function visible(model: TerrainModel) {
      return createVisualFrame(0, scenario.entities, createBattleVisibilityGeometry([], model))
        .contactsForFaction('reed')
        .map(({ entityId }) => entityId);
    }
    expect(visible(new TerrainModel(scenario.arenaBoundsMeters, terrain))).toEqual([]);
    const flattened = new TerrainModel(scenario.arenaBoundsMeters, {
      ...terrain,
      heightsMeters: terrain.heightsMeters.map(() => 0),
    });
    expect(visible(flattened)).toEqual(['hill-target-1', 'hill-target-2', 'hill-target-3']);
    const cleared = new TerrainModel(scenario.arenaBoundsMeters, {
      ...terrain,
      cells: terrain.cells.map((cell) => ({ surface: cell.surface })),
    });
    expect(visible(cleared)).toEqual(['hill-target-4', 'hill-target-5', 'hill-target-6']);
  });

  it('casts capsules at lifted heights against the authored obstacle base', () => {
    const queries = createRapierSpatialQueries({ minX: -5, maxX: 5, minZ: -5, maxZ: 5 }, [
      {
        obstacleId: 'elevated-stone',
        boundsMeters: { minX: -0.5, maxX: 0.5, minZ: -1, maxZ: 1 },
        baseElevationMeters: 2,
        heightMeters: 1,
      },
    ]);
    try {
      expect(queries.sweepIsClear({ from: { x: -3, z: 0 }, to: { x: 3, z: 0 } })).toBe(true);
      expect(
        queries.liftedSweepIsClear!([
          { x: -3, y: 1, z: 0 },
          { x: 3, y: 1, z: 0 },
        ]),
      ).toBe(false);
    } finally {
      queries.dispose();
    }
  });
});
