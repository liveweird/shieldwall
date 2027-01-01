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
import { createFrankishEstateScenario } from '../../packages/simulation/src/frankishEstateScenario.js';
import { createStoneWellArt, createTimberBarrierArt } from '../../src/battlefield/arenaProps.js';
import { createFrankishEstateArt } from '../../src/battlefield/frankishEstateArt.js';

function withScene(test: (scene: Scene, root: TransformNode) => void): void {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    test(scene, new TransformNode('arena-props', scene));
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

describe('arena prop envelopes', () => {
  it('keeps closed timber panels pickable through the full obstacle span in both directions', () => {
    withScene((scene, root) => {
      const barriers: ArenaObstacle[] = [
        {
          obstacleId: 'planked-fence',
          boundsMeters: { minX: 4, maxX: 8, minZ: 5, maxZ: 5.6 },
          baseElevationMeters: 1.4,
          heightMeters: 1,
        },
        {
          obstacleId: 'closed-gate',
          boundsMeters: { minX: -4.5, maxX: -4, minZ: -3, maxZ: 2 },
          heightMeters: 1.35,
        },
      ];
      for (const [index, obstacle] of barriers.entries()) {
        const mesh = createTimberBarrierArt(scene, root, obstacle, index === 0 ? 'fence' : 'gate');
        const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
        const midpointX = (minX + maxX) / 2;
        const midpointZ = (minZ + maxZ) / 2;
        const bottom = obstacle.baseElevationMeters ?? 0;
        const top = bottom + obstacle.heightMeters;
        const front =
          index === 0
            ? new Ray(new Vector3(midpointX + 0.13, bottom + 0.57, minZ - 2), new Vector3(0, 0, 1))
            : new Ray(new Vector3(minX - 2, bottom + 0.57, midpointZ + 0.13), new Vector3(1, 0, 0));
        expect(mesh.isPickable && mesh.checkCollisions).toBe(true);
        expect(mesh.intersects(front).distance).toBeCloseTo(2, 4);
        for (const [x, z] of [
          [minX + 0.02, minZ + 0.02],
          [maxX - 0.02, maxZ - 0.02],
          [midpointX, midpointZ],
        ]) {
          const ray = new Ray(new Vector3(x, top + 2, z), Vector3.Down());
          expect(mesh.intersects(ray).pickedPoint?.y).toBeCloseTo(top, 4);
        }
      }
    });
  });

  it.each([
    ['open', 0.697],
    ['closed', 1.5],
  ] as const)(
    'fits the %s well decoration inside exactly one declared collider',
    (cover, visibleTop) => {
      withScene((scene, root) => {
        const obstacle: ArenaObstacle = {
          obstacleId: 'farmstead-well',
          boundsMeters: { minX: -1, maxX: 1, minZ: -4, maxZ: -2 },
          baseElevationMeters: 0.4,
          heightMeters: 1.1,
        };
        const { collider, decoration } = createStoneWellArt(scene, root, obstacle, cover);
        const ray = new Ray(new Vector3(0, 4, -3), Vector3.Down());
        expect(scene.pickWithRay(ray, (mesh) => mesh === collider)?.pickedPoint?.y).toBeCloseTo(
          1.5,
          4,
        );
        expect(decoration.intersects(ray).pickedPoint?.y).toBeCloseTo(visibleTop, 4);
        expect(decoration.isPickable || decoration.checkCollisions).toBe(false);
        expect(scene.meshes.filter(({ checkCollisions }) => checkCollisions)).toEqual([collider]);
      });
    },
  );

  it('dresses the three estate buildings in one visible shadow batch while retaining each collider', () => {
    withScene((scene, root) => {
      const shadows = new ShadowGenerator(256, new DirectionalLight('sun', Vector3.Down(), scene));
      const obstacles = createFrankishEstateScenario().obstacles!;
      const meshes = createFrankishEstateArt(scene, root, obstacles, shadows);
      const colliders = meshes.filter((mesh) => mesh.checkCollisions);
      const decoration = meshes.find((mesh) => mesh.name === 'estate-dressed-buildings')!;
      expect(colliders.map((mesh) => mesh.name)).toEqual(
        obstacles.map(({ obstacleId }) => `obstacle-${obstacleId}`),
      );
      const casters = shadows.getShadowMap()?.renderList;
      expect(casters).toHaveLength(1);
      expect(casters?.[0]).toBe(decoration);
      expect(decoration.isPickable || decoration.checkCollisions).toBe(false);
      for (const obstacle of obstacles) {
        const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
        const top = (obstacle.baseElevationMeters ?? 0) + obstacle.heightMeters;
        const ray = new Ray(
          new Vector3((minX + maxX) / 2, top + 2, (minZ + maxZ) / 2),
          Vector3.Down(),
        );
        expect(decoration.intersects(ray).pickedPoint?.y).toBeCloseTo(top, 4);
        const acrossX = maxX - minX < maxZ - minZ;
        const roofSlope = new Ray(
          new Vector3(
            acrossX ? minX + (maxX - minX) / 4 : (minX + maxX) / 2,
            top + 2,
            acrossX ? (minZ + maxZ) / 2 : minZ + (maxZ - minZ) / 4,
          ),
          Vector3.Down(),
        );
        expect(decoration.intersects(roofSlope).pickedPoint?.y).toBeCloseTo(
          top - obstacle.heightMeters * 0.135,
          4,
        );
        expect(
          scene.pickWithRay(ray, (mesh) => mesh.name === `obstacle-${obstacle.obstacleId}`)
            ?.pickedPoint?.y,
        ).toBeCloseTo(top, 4);
      }
    });
  });
});
