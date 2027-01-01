import {
  DirectionalLight,
  NullEngine,
  Ray,
  Scene,
  ShadowGenerator,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import {
  createInhabitedVillageScenario,
  INHABITED_VILLAGE_BUILDING_PREFIX,
  INHABITED_VILLAGE_CHAPEL_ID,
  INHABITED_VILLAGE_WALL_PREFIX,
} from '../../packages/simulation/src/inhabitedVillageScenario.js';
import { createTimberBarrierArt } from '../../src/battlefield/arenaProps.js';
import { createInhabitedVillageArt } from '../../src/battlefield/frankishEstateArt.js';

function withScene(test: (scene: Scene, root: TransformNode) => void): void {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    test(scene, new TransformNode('inhabited-village', scene));
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

const obstacles = createInhabitedVillageScenario().obstacles!;
const propertyBuildings = obstacles.filter(
  ({ obstacleId }) =>
    obstacleId.startsWith(INHABITED_VILLAGE_BUILDING_PREFIX) &&
    obstacleId !== INHABITED_VILLAGE_CHAPEL_ID,
);
const perimeter = obstacles.filter(({ obstacleId }) =>
  obstacleId.startsWith(INHABITED_VILLAGE_WALL_PREFIX),
);

const fromAbove = (x: number, z: number, top: number) =>
  new Ray(new Vector3(x, top + 2, z), Vector3.Down());

describe('inhabited village walls and buildings', () => {
  it('batches four closed building envelopes without adding a cast or collision mesh to the square', () => {
    withScene((scene, root) => {
      const shadows = new ShadowGenerator(256, new DirectionalLight('sun', Vector3.Down(), scene));
      const meshes = createInhabitedVillageArt(scene, root, obstacles, shadows);
      const decoration = meshes.find(({ name }) => name === 'inhabited-village-buildings')!;
      expect(propertyBuildings).toHaveLength(4);
      expect(meshes).toHaveLength(propertyBuildings.length + 1);
      expect(
        meshes
          .filter(({ checkCollisions, isPickable }) => checkCollisions && isPickable)
          .map(({ name }) => name),
      ).toEqual(propertyBuildings.map(({ obstacleId }) => `obstacle-${obstacleId}`));
      const casters = shadows.getShadowMap()?.renderList;
      expect(casters).toHaveLength(1);
      expect(casters?.[0]).toBe(decoration);
      expect(decoration.isPickable || decoration.checkCollisions).toBe(false);
      expect(decoration.getTotalIndices() / 3).toBeLessThanOrEqual(2600);
      const positions = decoration.getVerticesData(VertexBuffer.PositionKind)!;
      const tolerance = 0.00001;
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i];
        const y = positions[i + 1];
        const z = positions[i + 2];
        expect(
          propertyBuildings.some(({ boundsMeters: box, baseElevationMeters, heightMeters }) => {
            const base = baseElevationMeters ?? 0;
            return (
              x >= box.minX - tolerance &&
              x <= box.maxX + tolerance &&
              z >= box.minZ - tolerance &&
              z <= box.maxZ + tolerance &&
              y >= base - tolerance &&
              y <= base + heightMeters + tolerance
            );
          }),
        ).toBe(true);
      }
      for (const {
        obstacleId,
        boundsMeters: { minX, maxX, minZ, maxZ },
        heightMeters,
        baseElevationMeters,
      } of propertyBuildings) {
        const top = (baseElevationMeters ?? 0) + heightMeters;
        for (const [x, z] of [
          [minX + 0.02, minZ + 0.02],
          [maxX - 0.02, maxZ - 0.02],
          [(minX + maxX) / 2, (minZ + maxZ) / 2],
        ]) {
          const roof = fromAbove(x, z, top);
          expect(decoration.intersects(roof).pickedPoint?.y).toBeCloseTo(top, 5);
          const hit = scene.pickWithRay(roof);
          expect(hit?.pickedMesh?.name).toBe(`obstacle-${obstacleId}`);
          expect(hit?.pickedPoint?.y).toBeCloseTo(top, 5);
        }
      }
      expect(decoration.intersects(fromAbove(0, 2, 4.5)).hit).toBe(false);
      expect(scene.pickWithRay(fromAbove(0, 2, 4.5))?.hit).toBe(false);
    });
  });

  it('keeps six compact pickable palisades sealed and leaves both village gates open', () => {
    withScene((scene, root) => {
      expect(perimeter).toHaveLength(6);
      const walls = perimeter.map((wall) => createTimberBarrierArt(scene, root, wall, 'palisade'));
      expect(scene.meshes).toEqual(walls);
      expect(walls.reduce((sum, mesh) => sum + mesh.getTotalIndices() / 3, 0)).toBeLessThan(4200);
      for (const [index, obstacle] of perimeter.entries()) {
        const wall = walls[index];
        const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
        const base = obstacle.baseElevationMeters ?? 0;
        const top = base + obstacle.heightMeters;
        const x = (minX + maxX) / 2;
        const z = (minZ + maxZ) / 2;
        expect(wall.isPickable && wall.checkCollisions && wall.receiveShadows).toBe(true);
        expect(wall.getTotalIndices() / 3).toBeLessThan(1250);
        const { minimumWorld, maximumWorld } = wall.getBoundingInfo().boundingBox;
        expect(minimumWorld.equalsWithEpsilon(new Vector3(minX, base, minZ), 0.00001)).toBe(true);
        expect(maximumWorld.equalsWithEpsilon(new Vector3(maxX, top, maxZ), 0.00001)).toBe(true);
        for (const height of [0.24, 0.69, 0.91]) {
          const y = base + obstacle.heightMeters * height;
          const front =
            maxX - minX > maxZ - minZ
              ? new Ray(new Vector3(x, y, minZ - 2), new Vector3(0, 0, 1))
              : new Ray(new Vector3(minX - 2, y, z), new Vector3(1, 0, 0));
          expect(wall.intersects(front).distance).toBeCloseTo(2, 5);
        }
        for (const [topX, topZ] of [
          [minX + 0.02, minZ + 0.02],
          [maxX - 0.02, maxZ - 0.02],
          [x, z],
        ]) {
          expect(wall.intersects(fromAbove(topX, topZ, top)).pickedPoint?.y).toBeCloseTo(top, 5);
        }
      }

      const find = (suffix: string) =>
        perimeter.find(
          ({ obstacleId }) => obstacleId === `${INHABITED_VILLAGE_WALL_PREFIX}${suffix}`,
        )!.boundsMeters;
      const { maxX: southLeft, minZ: southFront } = find('south-west');
      const { minX: southRight } = find('south-east');
      const { maxZ: westLeft, minX: westFront } = find('west-south');
      const { minZ: westRight } = find('west-north');
      const south = (x: number) =>
        scene.pickWithRay(new Ray(new Vector3(x, 1.8, southFront - 2), new Vector3(0, 0, 1), 4))
          ?.hit;
      const west = (z: number) =>
        scene.pickWithRay(new Ray(new Vector3(westFront - 2, 1.8, z), new Vector3(1, 0, 0), 4))
          ?.hit;
      expect([
        south(southLeft - 0.01),
        south(southLeft + 0.01),
        south((southLeft + southRight) / 2),
        south(southRight - 0.01),
        south(southRight + 0.01),
      ]).toEqual([true, false, false, false, true]);
      expect([
        west(westLeft - 0.01),
        west(westLeft + 0.01),
        west((westLeft + westRight) / 2),
        west(westRight - 0.01),
        west(westRight + 0.01),
      ]).toEqual([true, false, false, false, true]);
    });
  });
});
