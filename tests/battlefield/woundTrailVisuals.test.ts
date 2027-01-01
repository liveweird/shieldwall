import { NullEngine, Scene, VertexBuffer, type AbstractMesh } from '@babylonjs/core';
import { expect, it } from 'vitest';
import type { OwnBloodMark } from '../../packages/contracts/src/index.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';
import {
  MARK_LIFETIME_TICKS,
  MAX_MARKS_PER_FACTION,
} from '../../packages/simulation/src/woundTrails.js';
import { WoundTrailVisuals } from '../../src/battlefield/woundTrailVisuals.js';

function mark(x: number, y: number, z: number, intensity = 1, tick = 30): OwnBloodMark {
  return { tick, positionMeters: { x, y, z }, intensity };
}

function withScene(test: (scene: Scene, visuals: WoundTrailVisuals) => void) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const visuals = new WoundTrailVisuals(scene);
  try {
    test(scene, visuals);
  } finally {
    visuals.dispose();
    scene.dispose();
    engine.dispose();
  }
}

function activePositions(mesh: AbstractMesh) {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const indices = mesh.getIndices()!.slice(0, mesh.subMeshes[0].indexCount);
  return [...new Set(indices)].map((index) =>
    Array.from(positions.slice(index * 3, index * 3 + 3)),
  );
}

it('fits marks to the measured ground gradient while preserving a level deck at the same XZ', () => {
  withScene((scene, visuals) => {
    const bounds = { minX: -4, maxX: 4, minZ: -4, maxZ: 4 };
    const height = (x: number, z: number) => 0.5 + 0.3 * x - 0.15 * z;
    const terrain = new TerrainModel(
      bounds,
      sampleTerrain(bounds, 8, 8, height, () => ({ surface: 'earth' })),
    );
    const x = 1.5;
    const z = -0.4;
    visuals.update([mark(x, height(x, z), z), mark(x, 3, z)], 30, terrain);
    const mesh = scene.getMeshByName('wound-trail-marks')!;
    const positions = activePositions(mesh);
    expect(positions.map((point) => point[1] >= 3).filter(Boolean)).toHaveLength(9);
    expect(positions).toHaveLength(18);
    for (const [px, py, pz] of positions)
      expect(py - (py >= 3 ? 3 : height(px, pz))).toBeCloseTo(0.012, 5);
    expect(mesh.isPickable).toBe(false);
    expect(mesh.receiveShadows).toBe(false);
    expect(mesh.checkCollisions).toBe(false);
    expect(mesh.hasVertexAlpha && mesh.material?.needAlphaBlendingForMesh(mesh)).toBe(true);
  });
});

it('replaces a faction snapshot at the same tick without accumulating geometry and clears it on reset', () => {
  withScene((scene, visuals) => {
    visuals.update(undefined, 30);
    expect(scene.meshes).toHaveLength(0);
    const first = [mark(-4, 0, 3), mark(-2, 0, 3)];
    visuals.update(first, 30);
    const mesh = scene.getMeshByName('wound-trail-marks')!;
    const priorPositions = activePositions(mesh);
    for (let frame = 0; frame < 5; frame += 1) visuals.update(first, 30);
    expect(activePositions(mesh)).toEqual(priorPositions);
    expect(scene.meshes).toEqual([mesh]);

    visuals.update([mark(8, 0, -3)], 30);
    expect(activePositions(mesh)).toHaveLength(9);
    expect(activePositions(mesh).every(([x]) => x > 7)).toBe(true);
    visuals.update([], 30);
    expect(mesh.isEnabled()).toBe(false);
    visuals.update(first, 30);
    expect(mesh.isEnabled()).toBe(true);
    visuals.update(undefined, 30);
    expect(mesh.isEnabled()).toBe(false);
    visuals.dispose();
    expect(scene.meshes).toHaveLength(0);
    expect(scene.getMaterialByName('wound-trail-marks-material')).toBeNull();
  });
});

it('keeps all perimeter vertices on their own terrain facets across a crease', () => {
  withScene((scene, visuals) => {
    const bounds = { minX: -2, maxX: 2, minZ: -2, maxZ: 2 };
    const height = (x: number) => 0.55 * Math.abs(x);
    const terrain = new TerrainModel(
      bounds,
      sampleTerrain(bounds, 4, 4, height, () => ({ surface: 'earth' })),
    );
    visuals.update([mark(-0.02, height(-0.02), 0)], 30, terrain);
    const positions = activePositions(scene.getMeshByName('wound-trail-marks')!);
    expect(positions.some(([x]) => x > 0.05)).toBe(true);
    expect(positions.some(([x]) => x < -0.05)).toBe(true);
    for (const [x, y] of positions) expect(y - height(x)).toBeCloseTo(0.012, 5);
  });
});

it('draws faint and strong marks differently, darkens them and fades only as battle ticks advance', () => {
  withScene((scene, visuals) => {
    const marks = [mark(-2, 0, 0, 0.15), mark(2, 0, 0, 0.9)];
    visuals.update(marks, 30);
    const mesh = scene.getMeshByName('wound-trail-marks')!;
    const colors = () => mesh.getVerticesData(VertexBuffer.ColorKind)!;
    const freshRed = colors()[0];
    const freshAlpha = colors()[3];
    expect(colors()[4 * 9 + 3]).toBeGreaterThan(freshAlpha);
    expect(colors()[7]).toBe(0);
    const [faint, strong] = [-2, 2].map((center, index) =>
      Math.max(
        ...activePositions(mesh)
          .slice(index * 9, (index + 1) * 9)
          .map(([x, , z]) => Math.hypot(x - center, z)),
      ),
    );
    expect(strong).toBeGreaterThan(faint);

    visuals.update(marks, 30 + 180);
    expect(colors()[0]).toBeLessThan(freshRed);
    expect(colors()[3]).toBe(freshAlpha);
    visuals.update(marks, 30 + MARK_LIFETIME_TICKS - 1);
    const fadingAlpha = colors()[3];
    expect(fadingAlpha).toBeLessThan(freshAlpha);
    expect(fadingAlpha).toBeGreaterThan(0);
    visuals.update(marks, 30 + MARK_LIFETIME_TICKS - 1);
    expect(colors()[3]).toBe(fadingAlpha);
    visuals.update(marks, 30 + MARK_LIFETIME_TICKS);
    expect(mesh.isEnabled()).toBe(false);
    visuals.update(marks, 29);
    expect(mesh.isEnabled()).toBe(false);
  });
});

it('uses a single pool that keeps at most the newest 256 marks', () => {
  withScene((scene, visuals) => {
    const marks = Array.from({ length: MAX_MARKS_PER_FACTION + 5 }, (_, x) => mark(x, 0, 0));
    visuals.update(marks, 30);
    const mesh = scene.getMeshByName('wound-trail-marks')!;
    const positions = activePositions(mesh);
    expect(scene.meshes).toEqual([mesh]);
    expect(mesh.getTotalVertices()).toBe(MAX_MARKS_PER_FACTION * 9);
    expect(mesh.subMeshes[0].indexCount).toBe(MAX_MARKS_PER_FACTION * 24);
    expect(positions[0][0]).toBe(5);
    expect(positions.at(-9)?.[0]).toBe(MAX_MARKS_PER_FACTION + 4);
  });
});
