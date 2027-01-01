import { NullEngine, Ray, Scene, TransformNode, Vector3, VertexBuffer } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';
import { createFieldstoneWallArt } from '../../src/battlefield/fieldstoneWallArt.js';

function withScene(test: (scene: Scene, root: TransformNode) => void): void {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    test(scene, new TransformNode('fieldstone-kit', scene));
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

function obstacle(
  id: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height = 1.1,
): ArenaObstacle {
  return {
    obstacleId: id,
    boundsMeters: { minX, maxX, minZ, maxZ },
    baseElevationMeters: 0.35,
    heightMeters: height,
  };
}

describe('fieldstone wall kit', () => {
  it.each([
    { shape: obstacle('east-west-bay', 4, 8, 1, 1.6), variant: 'wall' },
    { shape: obstacle('north-south-bay', 4, 4.6, 1, 5), variant: 'wall' },
    { shape: obstacle('gate-pier', 7, 7.6, -2, -1.4, 1.8), variant: 'pier' },
    { shape: obstacle('low-rubble', -5, -3.4, -5.5, -4.75, 0.62), variant: 'rubble' },
  ] as const)('fits the $shape.obstacleId envelope with a continuous cap', ({ shape, variant }) => {
    withScene((scene, root) => {
      const mesh = createFieldstoneWallArt(scene, root, shape, variant);
      const { minX, maxX, minZ, maxZ } = shape.boundsMeters;
      const base = shape.baseElevationMeters!;
      const top = base + shape.heightMeters;
      const centerX = (minX + maxX) / 2;
      const centerZ = (minZ + maxZ) / 2;
      const alongX = maxX - minX >= maxZ - minZ;
      const front = alongX
        ? new Ray(new Vector3(centerX, base + 0.41, minZ - 2), new Vector3(0, 0, 1))
        : new Ray(new Vector3(minX - 2, base + 0.41, centerZ), new Vector3(1, 0, 0));

      expect(scene.meshes).toEqual([mesh]);
      expect(mesh.isPickable && mesh.checkCollisions && mesh.receiveShadows).toBe(true);
      const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
      for (const [actual, expected] of [
        [minimumWorld.x, minX],
        [minimumWorld.y, base],
        [minimumWorld.z, minZ],
        [maximumWorld.x, maxX],
        [maximumWorld.y, top],
        [maximumWorld.z, maxZ],
      ])
        expect(actual).toBeCloseTo(expected, 5);
      const contact = mesh.intersects(front);
      expect(contact.hit).toBe(true);
      expect(contact.distance).toBeGreaterThanOrEqual(2 - 0.00001);
      expect(contact.distance).toBeLessThanOrEqual(2.013);
      for (const [x, z] of [
        [minX + 0.02, minZ + 0.02],
        [maxX - 0.02, maxZ - 0.02],
        [centerX, centerZ],
      ]) {
        const fromAbove = new Ray(new Vector3(x, top + 2, z), Vector3.Down());
        expect(mesh.intersects(fromAbove).pickedPoint?.y).toBeCloseTo(top, 5);
      }

      expect(mesh.getTotalVertices()).toBeLessThanOrEqual(variant === 'pier' ? 750 : 1200);
    });
  });

  it('joins half bays and a perpendicular return without a gap or material in the yard', () => {
    withScene((scene, root) => {
      const modules = [
        obstacle('half-west', -4, -2, 0, 0.6),
        obstacle('half-east', -2, 0, 0, 0.6),
        obstacle('corner', 0, 0.6, 0, 0.6),
        obstacle('return', 0, 0.6, 0.6, 4.6),
      ];
      for (const segment of modules) createFieldstoneWallArt(scene, root, segment);

      const topAt = (x: number, z: number) =>
        scene.pickWithRay(new Ray(new Vector3(x, 3, z), Vector3.Down()))?.pickedPoint?.y;
      for (const [x, z] of [
        [-2.01, 0.3],
        [-2, 0.3],
        [-1.99, 0.3],
        [-0.01, 0.3],
        [0, 0.3],
        [0.01, 0.3],
        [0.3, 0.59],
        [0.3, 0.6],
        [0.3, 0.61],
      ])
        expect(topAt(x, z)).toBeCloseTo(1.45, 5);
      expect(topAt(-0.2, 0.82)).toBeUndefined();
      expect(topAt(0.82, 0.3)).toBeUndefined();
    });
  });

  it('leaves a 2.8 m opening between piers while keeping the stones reproducible', () => {
    withScene((scene, root) => {
      const west = obstacle('west-pier', -2, -1.4, 0, 0.6, 1.8);
      const east = obstacle('east-pier', 1.4, 2, 0, 0.6, 1.8);
      const first = createFieldstoneWallArt(scene, root, west, 'pier');
      const second = createFieldstoneWallArt(scene, root, east, 'pier');
      const throughGate = (x: number, y: number) =>
        scene.pickWithRay(new Ray(new Vector3(x, y, -2), new Vector3(0, 0, 1)))?.hit;

      for (const x of [-1.39, 0, 1.39]) {
        expect(throughGate(x, 0.65)).toBe(false);
        expect(throughGate(x, 1.8)).toBe(false);
      }
      expect(throughGate(-1.41, 1.4)).toBe(true);
      expect(throughGate(1.41, 1.4)).toBe(true);
      expect(second.getVerticesData(VertexBuffer.ColorKind)).not.toEqual(
        first.getVerticesData(VertexBuffer.ColorKind),
      );

      const duplicate = createFieldstoneWallArt(scene, root, west, 'pier');
      expect(duplicate.getVerticesData(VertexBuffer.PositionKind)).toEqual(
        first.getVerticesData(VertexBuffer.PositionKind),
      );
      expect(duplicate.getVerticesData(VertexBuffer.ColorKind)).toEqual(
        first.getVerticesData(VertexBuffer.ColorKind),
      );
      expect(duplicate.getIndices()).toEqual(first.getIndices());
    });
  });
});
