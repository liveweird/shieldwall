import {
  NullEngine,
  Ray,
  Scene,
  TransformNode,
  Vector3,
  VertexBuffer,
  type AbstractMesh,
} from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { createRockShelterScenario } from '../../packages/simulation/src/rockShelterScenario.js';
import { createRockShelterObstacleArt } from '../../src/battlefield/rockShelterArt.js';

const obstacles = createRockShelterScenario().obstacles!;

function withScene(test: (scene: Scene, root: TransformNode) => void): void {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    test(scene, new TransformNode('rock-shelter-test', scene));
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

const movePick = ({ isVisible, isPickable }: { isVisible: boolean; isPickable: boolean }) =>
  isVisible && isPickable;

function expectNearCover(closest: number, second: number): void {
  expect(closest).toBeCloseTo(2, 5);
  expect(second).toBeGreaterThanOrEqual(2 - 0.00001);
  expect(second).toBeLessThan(2.074);
}

describe('Split Rock Shelter limestone', () => {
  it.each(obstacles)(
    'fits $obstacleId as closed cover with the original pick surface',
    (obstacle) => {
      withScene((scene, root) => {
        const art = createRockShelterObstacleArt(scene, root, obstacle);
        if (!art) throw new Error(`Missing art for ${obstacle.obstacleId}`);
        const { rock, collider } = art;
        const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
        const low = obstacle.baseElevationMeters ?? 0;
        const high = low + obstacle.heightMeters;
        const positions = rock.getVerticesData(VertexBuffer.PositionKind)!;
        for (let index = 0; index < positions.length; index += 3) {
          expect(positions[index]).toBeGreaterThanOrEqual(minX - 0.00001);
          expect(positions[index]).toBeLessThanOrEqual(maxX + 0.00001);
          expect(positions[index + 1]).toBeGreaterThanOrEqual(low - 0.00001);
          expect(positions[index + 1]).toBeLessThanOrEqual(high + 0.00001);
          expect(positions[index + 2]).toBeGreaterThanOrEqual(minZ - 0.00001);
          expect(positions[index + 2]).toBeLessThanOrEqual(maxZ + 0.00001);
        }
        for (const mesh of [rock, collider]) {
          mesh.computeWorldMatrix(true);
          const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
          expect(minimumWorld.x).toBeCloseTo(minX, 5);
          expect(minimumWorld.y).toBeCloseTo(low, 5);
          expect(minimumWorld.z).toBeCloseTo(minZ, 5);
          expect(maximumWorld.x).toBeCloseTo(maxX, 5);
          expect(maximumWorld.y).toBeCloseTo(high, 5);
          expect(maximumWorld.z).toBeCloseTo(maxZ, 5);
        }
        expect(rock.receiveShadows && !rock.checkCollisions && !rock.isPickable).toBe(true);
        expect(collider.visibility).toBe(0);
        expect(collider.checkCollisions && collider.isPickable).toBe(true);

        const samples = [0.002, 0.18, 0.38, 0.64, 0.82, 0.998];
        for (const height of samples) {
          const y = low + (high - low) * height;
          for (const width of samples) {
            const x = minX + (maxX - minX) * width;
            const z = minZ + (maxZ - minZ) * width;
            const rays = [
              new Ray(new Vector3(x, y, minZ - 2), new Vector3(0, 0, 1), 2.1),
              new Ray(new Vector3(x, y, maxZ + 2), new Vector3(0, 0, -1), 2.1),
              new Ray(new Vector3(minX - 2, y, z), new Vector3(1, 0, 0), 2.1),
              new Ray(new Vector3(maxX + 2, y, z), new Vector3(-1, 0, 0), 2.1),
            ];
            for (const ray of rays) {
              const pick = scene.pickWithRay(ray, movePick);
              expect(pick?.pickedMesh).toBe(collider);
              const skin = rock.intersects(ray);
              expect(skin.hit).toBe(true);
              expectNearCover(pick!.distance, skin.distance);
            }
          }
        }
        for (const fraction of samples) {
          const x = minX + (maxX - minX) * fraction;
          const z = minZ + (maxZ - minZ) * (1 - fraction);
          const down = new Ray(new Vector3(x, high + 2, z), Vector3.Down(), 2.1);
          const up = new Ray(new Vector3(x, low - 2, z), Vector3.Up(), 2.1);
          expect(rock.intersects(down).pickedPoint?.y).toBeCloseTo(high, 5);
          expect(rock.intersects(up).pickedPoint?.y).toBeCloseTo(low, 5);
        }
      });
    },
  );

  it('leaves the lower entrance and exterior approach open with all four rocks installed', () => {
    withScene((scene, root) => {
      const arts = obstacles.map((obstacle) =>
        createRockShelterObstacleArt(scene, root, obstacle)!,
      );
      expect(scene.meshes).toHaveLength(8);
      const isShell = (mesh: AbstractMesh) => arts.some(({ rock }) => rock === mesh);
      for (const x of [-2.99, 0, 2.99, 5.75]) {
        const ray = new Ray(new Vector3(x, 0.8, 7), new Vector3(0, 0, -1));
        expect(scene.pickWithRay(ray, movePick)?.hit).toBe(false);
        expect(scene.pickWithRay(ray, isShell)?.hit).toBe(false);
      }
      for (const x of [-4.71, -4.69, -3.01, 3.01, 4.64, 4.66]) {
        const ray = new Ray(new Vector3(x, 0.8, 7), new Vector3(0, 0, -1));
        expect(scene.pickWithRay(ray, movePick)?.hit).toBe(true);
        expect(scene.pickWithRay(ray, isShell)?.hit).toBe(true);
      }
      const unrelated = { ...obstacles[0], obstacleId: 'west-abutment-extra' };
      expect(createRockShelterObstacleArt(scene, root, unrelated)).toBeUndefined();
      expect(scene.meshes).toHaveLength(8);
    });
  });

  it('uses deterministic ledge and scree palettes within the four-mesh geometry budget', () => {
    withScene((scene, root) => {
      const rocks = obstacles.map(
        (obstacle) => createRockShelterObstacleArt(scene, root, obstacle)!.rock,
      );
      const duplicate = createRockShelterObstacleArt(scene, root, obstacles[0])!.rock;
      for (const channel of [
        VertexBuffer.PositionKind,
        VertexBuffer.NormalKind,
        VertexBuffer.ColorKind,
      ]) {
        expect(duplicate.getVerticesData(channel)).toEqual(rocks[0].getVerticesData(channel));
      }
      expect(duplicate.getIndices()).toEqual(rocks[0].getIndices());
      const scree = createRockShelterObstacleArt(scene, root, {
        ...obstacles[0],
        obstacleId: 'west-scree',
      })!.rock;
      expect(scree.getVerticesData(VertexBuffer.ColorKind)).not.toEqual(
        rocks[0].getVerticesData(VertexBuffer.ColorKind),
      );
      expect(scree.getTotalVertices()).toBeLessThan(rocks[0].getTotalVertices());
      expect(rocks.reduce((total, rock) => total + rock.getTotalVertices(), 0)).toBeLessThan(6_500);
      expect(rocks.reduce((total, rock) => total + rock.getTotalIndices() / 3, 0)).toBeLessThan(
        3_300,
      );
    });
  });
});
