import { NullEngine, Ray, Scene, TransformNode, Vector3, type AbstractMesh } from '@babylonjs/core';
import { expect, it } from 'vitest';
import { createCliffHamletScenario } from '../../packages/simulation/src/cliffHamletScenario.js';
import { createCliffHamletArt } from '../../src/battlefield/cliffHamletArt.js';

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
