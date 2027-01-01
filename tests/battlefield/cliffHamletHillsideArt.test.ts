import {
  NullEngine,
  Ray,
  Scene,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { expect, it } from 'vitest';
import { createCliffHamletHillsideScenario } from '../../packages/simulation/src/cliffHamletHillsideScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { createCliffHamletArt } from '../../src/battlefield/cliffHamletArt.js';
import { createTerrainMeshes } from '../../src/battlefield/terrainMesh.js';

it('keeps the hillside picks on the authored heightfield and dresses both sloping tracks', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const root = new TransformNode('hillside', scene);
    const { arenaBoundsMeters, terrain, obstacles } = createCliffHamletHillsideScenario();
    const model = new TerrainModel(arenaBoundsMeters, terrain!);
    const tower = obstacles!.find(({ obstacleId }) => obstacleId === 'cliff-hamlet-tower')!;
    const summit = tower.baseElevationMeters!;
    const { ground, vegetation } = createTerrainMeshes(
      scene,
      root,
      model,
      terrain!,
      'cliff-hamlet-hillside',
    );
    expect(ground.getTotalVertices()).toBe(terrain!.cells.length * 4);
    expect(ground.getTotalIndices()).toBe(terrain!.cells.length * 6);
    expect(ground.isPickable && ground.checkCollisions).toBe(true);
    expect(scene.getMeshByName('cliff-hamlet-landscape-ground')).toBeNull();
    const apron = scene.getMeshByName('cliff-hamlet-hillside-landscape-ground')!;
    expect(apron.isPickable || apron.checkCollisions).toBe(false);
    for (const mesh of [ground, apron]) {
      const texture = (mesh.material as StandardMaterial).diffuseTexture;
      expect(texture?.wrapU).toBe(Texture.WRAP_ADDRESSMODE);
      expect(texture?.wrapV).toBe(Texture.WRAP_ADDRESSMODE);
    }
    expect(vegetation.every((mesh) => !mesh.isPickable && !mesh.checkCollisions)).toBe(true);

    const colors = ground.getVerticesData(VertexBuffer.ColorKind)!;
    const pathEdge = terrain!.cells.findIndex(
      (cell, index) =>
        index % terrain!.cellsX < terrain!.cellsX - 1 &&
        cell.surface === 'earth' &&
        terrain!.cells[index + 1].surface === 'grass',
    );
    expect(pathEdge).toBeGreaterThanOrEqual(0);
    expect(colors.slice(pathEdge * 16 + 4, pathEdge * 16 + 8)).toEqual(
      colors.slice((pathEdge + 1) * 16, (pathEdge + 1) * 16 + 4),
    );
    const tints = new Map<string, number[]>();
    for (const [index, cell] of terrain!.cells.entries()) {
      const x = index % terrain!.cellsX;
      const z = Math.floor(index / terrain!.cellsX);
      const [southwest, , , northeast] = model.cellCorners(x, z);
      const point = { x: (southwest.x + northeast.x) / 2, z: (southwest.z + northeast.z) / 2 };
      const height = model.sample(point)!.heightMeters;
      if (height < 1.5 || height > summit - 0.6) continue;
      const tint = tints.get(cell.surface) ?? [];
      if (tint.length === 0) {
        const ray = new Ray(new Vector3(point.x, 25, point.z), Vector3.Down());
        expect(scene.pickWithRay(ray, (mesh) => mesh === ground)?.pickedPoint?.y).toBeCloseTo(
          height,
          4,
        );
      }
      const firstColor = index * 16;
      const redGreen = [0, 4, 8, 12].reduce(
        (sum, offset) => sum + colors[firstColor + offset] - colors[firstColor + offset + 1],
        0,
      );
      tint.push(redGreen / 4);
      tints.set(cell.surface, tint);
    }
    function meanTint(surface: string) {
      const samples = tints.get(surface) ?? [];
      expect(samples.length).toBeGreaterThan(10);
      return samples.reduce((sum, value) => sum + value, 0) / samples.length;
    }
    const grass = meanTint('grass');
    const earth = meanTint('earth');
    const stone = meanTint('stone');
    expect(earth).toBeGreaterThan(grass + 0.06);
    expect(stone).toBeGreaterThan(grass + 0.04);
    expect(earth).toBeGreaterThan(stone + 0.035);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('places the visible tower and its collider on the summit pad', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const root = new TransformNode('hillside', scene);
    const { arenaBoundsMeters, terrain, obstacles } = createCliffHamletHillsideScenario();
    const model = new TerrainModel(arenaBoundsMeters, terrain!);
    const tower = obstacles!.find(({ obstacleId }) => obstacleId === 'cliff-hamlet-tower')!;
    const { minX, maxX, minZ, maxZ } = tower.boundsMeters;
    const top = tower.baseElevationMeters! + tower.heightMeters;
    const { decoration, colliders } = createCliffHamletArt(scene, root, [tower]);
    for (const x of [minX + 0.15, maxX - 0.15]) {
      for (const z of [minZ + 0.15, maxZ - 0.15]) {
        expect(model.sample({ x, z })?.heightMeters).toBeCloseTo(tower.baseElevationMeters!, 4);
        const ray = new Ray(new Vector3(x, top + 1, z), Vector3.Down(), 2);
        const visible = scene.pickWithRay(ray, (mesh) => decoration.some((part) => part === mesh));
        const solid = scene.pickWithRay(ray, (mesh) => colliders.some((part) => part === mesh));
        expect(visible?.pickedPoint?.y).toBeCloseTo(top, 3);
        expect(solid?.pickedPoint?.y).toBeCloseTo(top, 3);
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
