import {
  NullEngine,
  Ray,
  Scene,
  TransformNode,
  Vector3,
  VertexBuffer,
  type AbstractMesh,
} from '@babylonjs/core';
import { expect, it } from 'vitest';
import { createCliffHamletScenario } from '../../packages/simulation/src/cliffHamletScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { createCliffHamletArt } from '../../src/battlefield/cliffHamletArt.js';
import { hamletRoadWear } from '../../src/battlefield/cliffHamletGround.js';
import { createTerrainMeshes } from '../../src/battlefield/terrainMesh.js';

it('covers the blocking roof volume with visible geometry at the corners and center', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const root = new TransformNode('hamlet', scene);
    const obstacles = createCliffHamletScenario().obstacles!;
    const { decoration } = createCliffHamletArt(scene, root, obstacles);
    const surfaces = new Set<AbstractMesh>(decoration);

    for (const obstacle of obstacles) {
      const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
      const top = (obstacle.baseElevationMeters ?? 0) + obstacle.heightMeters;
      const xs = [minX + 0.1, (minX + maxX) / 2, maxX - 0.1];
      const zs = [minZ + 0.1, (minZ + maxZ) / 2, maxZ - 0.1];
      for (const x of xs) {
        for (const z of zs) {
          const ray = new Ray(new Vector3(x, top + 1, z), Vector3.Down(), 2);
          const hit = scene.pickWithRay(ray, (mesh) => surfaces.has(mesh));
          expect(hit?.pickedPoint?.y, `${obstacle.obstacleId} roof at X ${x}, Z ${z}`).toBeCloseTo(
            top,
            3,
          );
        }
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('connects the hamlet lane to the cottage yards and tower', () => {
  for (const point of [
    { x: 0, z: -6 },
    { x: -13, z: -22 },
    { x: 13, z: -22 },
    { x: -10, z: -14 },
    { x: 10, z: -14 },
    { x: -9.5, z: 14.6 },
  ]) {
    expect(hamletRoadWear(point)).toBeGreaterThan(0.7);
  }
  expect(hamletRoadWear({ x: 8, z: 11 })).toBe(0);
});

it('dresses the terrain while leaving the playable incline and picking surface intact', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const root = new TransformNode('hamlet', scene);
    const { arenaBoundsMeters, terrain } = createCliffHamletScenario();
    const model = new TerrainModel(arenaBoundsMeters, terrain!);
    const { ground, vegetation } = createTerrainMeshes(
      scene,
      root,
      model,
      terrain!,
      'cliff-hamlet',
    );

    expect(ground.isPickable).toBe(true);
    expect(ground.checkCollisions).toBe(true);
    expect(ground.getVerticesData(VertexBuffer.UVKind)?.length).toBe(ground.getTotalVertices() * 2);
    const backdrop = scene.getMeshByName('cliff-hamlet-landscape-ground');
    expect(backdrop?.isPickable).toBe(false);
    expect(backdrop?.checkCollisions).toBe(false);
    expect(vegetation.every((mesh) => !mesh.isPickable && !mesh.checkCollisions)).toBe(true);
    for (const point of [
      { x: 0.1, z: -27 },
      { x: 0.1, z: -4.25 },
      { x: 1.2, z: 8 },
    ]) {
      const ray = new Ray(new Vector3(point.x, 25, point.z), Vector3.Down());
      const hit = scene.pickWithRay(ray, (mesh) => mesh === ground);
      expect(hit?.pickedPoint?.y).toBeCloseTo(model.sample(point)!.heightMeters, 4);
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
