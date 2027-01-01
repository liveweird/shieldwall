import {
  DirectionalLight,
  NullEngine,
  Ray,
  Scene,
  ShadowGenerator,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';
import { createOldCemeteryArt } from '../../src/battlefield/oldCemeteryArt.js';

const chapel: ArenaObstacle = {
  obstacleId: 'chapel',
  boundsMeters: { minX: -3.6, maxX: 0.6, minZ: -3, maxZ: 3 },
  baseElevationMeters: 0.24,
  heightMeters: 4.2,
};
const grave: ArenaObstacle = {
  obstacleId: 'grave',
  boundsMeters: { minX: 1.9, maxX: 3, minZ: -3, maxZ: -1.7 },
  baseElevationMeters: 0.24,
  heightMeters: 0.55,
};
const eastWestGrave: ArenaObstacle = {
  ...grave,
  obstacleId: 'east-west-grave',
  boundsMeters: { minX: 1.9, maxX: 3.2, minZ: 1.25, maxZ: 2.15 },
};

function withScene(test: (scene: Scene, root: TransformNode, shadows: ShadowGenerator) => void) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const root = new TransformNode('cemetery', scene);
    const sun = new DirectionalLight('sun', new Vector3(1, -3, 1), scene);
    test(scene, root, new ShadowGenerator(256, sun));
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

describe('old cemetery stonework', () => {
  it.each([chapel, grave, eastWestGrave])(
    'fits the $obstacleId box and closes its cap',
    (shape) => {
      withScene((scene, root, shadows) => {
        const isChapel = shape === chapel;
        createOldCemeteryArt(
          scene,
          root,
          isChapel ? shape : undefined,
          isChapel ? [] : [shape],
          shadows,
        );
        const cover = scene.getMeshByName(`obstacle-${shape.obstacleId}`)!;
        const visual = scene.getMeshByName('old-cemetery-stonework')!;
        const { minX, maxX, minZ, maxZ } = shape.boundsMeters;
        const base = shape.baseElevationMeters!;
        const top = base + shape.heightMeters;
        const midX = (minX + maxX) / 2;
        const midZ = (minZ + maxZ) / 2;
        expect(scene.meshes).toHaveLength(2);
        expect(cover.isPickable && cover.checkCollisions).toBe(true);
        expect(cover.visibility).toBe(0);
        expect(visual.isPickable || visual.checkCollisions).toBe(false);
        expect(visual.receiveShadows).toBe(true);
        const casters = shadows.getShadowMap()?.renderList;
        expect(casters).toHaveLength(1);
        expect(casters?.[0]).toBe(visual);
        for (const mesh of [visual, cover]) {
          mesh.computeWorldMatrix(true);
          const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
          expect(minimumWorld.equalsWithEpsilon(new Vector3(minX, base, minZ), 0.00001)).toBe(true);
          expect(maximumWorld.equalsWithEpsilon(new Vector3(maxX, top, maxZ), 0.00001)).toBe(true);
        }
        for (const [x, z] of [
          [minX + 0.02, minZ + 0.02],
          [maxX - 0.02, maxZ - 0.02],
          [midX, midZ],
        ]) {
          const ray = new Ray(new Vector3(x, top + 2, z), Vector3.Down());
          expect(visual.intersects(ray).pickedPoint?.y).toBeCloseTo(top, 5);
          expect(scene.pickWithRay(ray)?.pickedMesh).toBe(cover);
        }
        expect(visual.getTotalVertices()).toBeLessThan(isChapel ? 2_500 : 300);
        if (isChapel) {
          // A ray into the arch still encounters solid oak within the cover envelope.
          const ray = new Ray(
            new Vector3(midX + 0.07, base + 1.72, minZ - 2),
            new Vector3(0, 0, 1),
          );
          expect(visual.intersects(ray).pickedPoint?.z).toBeCloseTo(minZ + 0.01, 3);
          expect(scene.pickWithRay(ray)?.pickedPoint?.z).toBeCloseTo(minZ, 5);
        }
      });
    },
  );

  it('creates only observed covers, leaving the space between the slabs unobstructed', () => {
    withScene((scene, root, shadows) => {
      createOldCemeteryArt(scene, root, undefined, [], shadows);
      expect(scene.meshes).toHaveLength(0);
      createOldCemeteryArt(scene, root, undefined, [grave, eastWestGrave], shadows);
      const gap = new Ray(new Vector3(2.4, 3, 0), Vector3.Down());
      expect(scene.meshes).toHaveLength(3);
      expect(scene.pickWithRay(gap)?.hit).toBe(false);
      expect(scene.getMeshByName('old-cemetery-stonework')?.intersects(gap).hit).toBe(false);
    });
  });
});
