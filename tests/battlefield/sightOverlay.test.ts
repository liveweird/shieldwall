import { NullEngine, Scene, StandardMaterial } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { observedSightGeometryKey, SightOverlay } from '../../src/battlefield/sightOverlay.js';

describe('estimated sight overlay', () => {
  it('invalidates when a known solid opening changes without tracking observer movement', () => {
    const shared = {
      arenaBoundsMeters: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
      terrain: undefined,
    };
    const closed = observedSightGeometryKey({
      ...shared,
      obstacles: [
        {
          obstacleId: 'gate',
          boundsMeters: { minX: -2, maxX: 2, minZ: -1, maxZ: 1 },
          heightMeters: 2.4,
        },
      ],
    });
    const open = observedSightGeometryKey({ ...shared, obstacles: [] });
    expect(closed).not.toBe(open);
    expect(observedSightGeometryKey({ ...shared, obstacles: [] })).toBe(open);
    expect(
      observedSightGeometryKey({
        ...shared,
        terrain: {
          cellsX: 1,
          cellsZ: 1,
          heightsMeters: [0, 0, 0, 0.25],
          cells: [{ surface: 'grass' }],
        },
        obstacles: [],
      }),
    ).not.toBe(open);
  });

  it('uses one unlit non-interactive mesh and clears it immediately', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const overlay = new SightOverlay(scene);
    try {
      expect(
        overlay.update({
          spacingMeters: 2,
          visibleSamples: [
            { x: -2, y: 0.4, z: 0 },
            { x: 2, y: 1.1, z: 2 },
          ],
        }),
      ).toEqual({ meshes: 1, samples: 2 });
      const mesh = scene.getMeshByName('estimated-sight-grid')!;
      expect(scene.meshes.filter(({ name }) => name === 'estimated-sight-grid')).toHaveLength(1);
      expect(mesh.isPickable).toBe(false);
      expect(mesh.checkCollisions).toBe(false);
      expect(mesh.receiveShadows).toBe(false);
      expect(mesh.material).toBeInstanceOf(StandardMaterial);
      expect((mesh.material as StandardMaterial).disableLighting).toBe(true);
      mesh.computeWorldMatrix(true);
      expect(mesh.getBoundingInfo().boundingBox.maximumWorld.y).toBeCloseTo(1.155);

      expect(overlay.update({ spacingMeters: 2, visibleSamples: [{ x: 0, y: 0, z: 0 }] })).toEqual({
        meshes: 1,
        samples: 1,
      });
      expect(scene.meshes.filter(({ name }) => name === 'estimated-sight-grid')).toHaveLength(1);
      expect(overlay.update()).toEqual({ meshes: 0, samples: 0 });
      expect(scene.getMeshByName('estimated-sight-grid')).toBeNull();
    } finally {
      overlay.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('draws reference hearing as a distinct violet cross mesh', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const overlay = new SightOverlay(scene);
    try {
      expect(
        overlay.update({
          kind: 'hearing',
          spacingMeters: 2,
          audibleSamples: [
            { x: -2, y: 0.4, z: 0 },
            { x: 2, y: 1.1, z: 2 },
          ],
        }),
      ).toEqual({ meshes: 1, samples: 2 });
      const mesh = scene.getMeshByName('estimated-hearing-grid')!;
      expect(scene.getMeshByName('estimated-sight-grid')).toBeNull();
      expect(mesh.getTotalVertices()).toBe(16);
      expect(mesh.isPickable).toBe(false);
      expect(mesh.checkCollisions).toBe(false);
      expect(mesh.receiveShadows).toBe(false);
      expect(mesh.material).toBeInstanceOf(StandardMaterial);
      const material = mesh.material as StandardMaterial;
      expect(material.disableLighting).toBe(true);
      expect(material.emissiveColor.b).toBeGreaterThan(material.emissiveColor.g);
      expect(material.emissiveColor.r).toBeGreaterThan(material.emissiveColor.g);
      expect(overlay.update()).toEqual({ meshes: 0, samples: 0 });
      expect(scene.getMeshByName('estimated-hearing-grid')).toBeNull();
    } finally {
      overlay.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
