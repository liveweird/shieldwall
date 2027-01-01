import { MeshBuilder, NullEngine, Ray, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import {
  createTimberCausewayArt,
  createTimberCausewayParapetArt,
} from '../../src/battlefield/bridgeFordArt.js';

const BOUNDS = { minX: -7.5, maxX: -4.5, minZ: -4.5, maxZ: 4.5 };
const ELEVATION = 0.25;

function withScene(test: (scene: Scene, root: TransformNode) => void): void {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    test(scene, new TransformNode('causeway', scene));
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

describe('timber causeway art', () => {
  it('covers the dry grade with one thin mesh and leaves terrain picks intact', () => {
    withScene((scene, root) => {
      const mesh = createTimberCausewayArt(scene, root, {
        boundsMeters: BOUNDS,
        elevationMeters: ELEVATION,
      });
      expect(scene.meshes).toEqual([mesh]);
      expect(mesh.parent).toBe(root);
      expect(mesh.checkCollisions).toBe(false);
      expect(mesh.isPickable).toBe(false);
      expect(mesh.receiveShadows).toBe(true);
      expect(mesh.getTotalVertices()).toBeLessThanOrEqual(960);
      const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
      expect(minimumWorld.x).toBe(BOUNDS.minX);
      expect(maximumWorld.x).toBe(BOUNDS.maxX);
      expect(minimumWorld.z).toBe(BOUNDS.minZ);
      expect(maximumWorld.z).toBe(BOUNDS.maxZ);
      expect(minimumWorld.y).toBeCloseTo(ELEVATION + 0.008, 5);
      expect(maximumWorld.y).toBeCloseTo(minimumWorld.y, 5);

      const terrain = MeshBuilder.CreateGround('terrain', { width: 20, height: 20 }, scene);
      terrain.position.y = ELEVATION;
      terrain.computeWorldMatrix(true);
      for (const [x, z] of [
        [-6, 0],
        [-7.49, -4.49],
        [-4.51, 4.49],
      ]) {
        const fromAbove = new Ray(new Vector3(x, 2, z), Vector3.Down());
        expect(mesh.intersects(fromAbove).pickedPoint?.y).toBeCloseTo(ELEVATION + 0.008, 5);
        expect(scene.pickWithRay(fromAbove)?.pickedMesh).toBe(terrain);
      }
      const material = mesh.material;
      root.dispose(false, true);
      expect(scene.meshes).toEqual([terrain]);
      expect(scene.materials).not.toContain(material);
    });
  });

  it('matches both solid parapets while leaving the 2.6 m passage and overhead clear', () => {
    withScene((scene, root) => {
      const parapets = [
        { obstacleId: 'west', boundsMeters: { ...BOUNDS, maxX: -7.3 } },
        { obstacleId: 'east', boundsMeters: { ...BOUNDS, minX: -4.7 } },
      ];
      for (const parapet of parapets) {
        const mesh = createTimberCausewayParapetArt(scene, root, {
          ...parapet,
          baseElevationMeters: ELEVATION,
          heightMeters: 0.7,
        });
        const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
        expect(minimumWorld.x).toBeCloseTo(parapet.boundsMeters.minX, 5);
        expect(maximumWorld.x).toBeCloseTo(parapet.boundsMeters.maxX, 5);
        expect(minimumWorld.z).toBe(BOUNDS.minZ);
        expect(maximumWorld.z).toBe(BOUNDS.maxZ);
        expect(minimumWorld.y).toBeCloseTo(ELEVATION, 5);
        expect(maximumWorld.y).toBeCloseTo(0.95, 5);
        expect(mesh.isPickable && mesh.checkCollisions && mesh.receiveShadows).toBe(true);
        expect(mesh.getTotalVertices()).toBeLessThanOrEqual(600);
      }

      for (const x of [-7.29, -6, -4.71]) {
        const along = new Ray(new Vector3(x, 0.5, -6), Vector3.Forward());
        expect(scene.pickWithRay(along)?.hit).toBe(false);
      }
      const across = (y: number, z: number) =>
        scene.pickWithRay(new Ray(new Vector3(-6, y, z), Vector3.Right()));
      for (const z of [-4.49, 0, 4.49]) {
        expect(across(0.5, z)?.pickedPoint?.x).toBeCloseTo(-4.7, 5);
        expect(across(0.96, z)?.hit).toBe(false);
      }
    });
  });
});
