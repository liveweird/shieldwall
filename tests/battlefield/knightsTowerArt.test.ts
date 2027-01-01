import {
  DirectionalLight,
  NullEngine,
  Ray,
  Scene,
  ShadowGenerator,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { expect, it } from 'vitest';
import {
  createKnightsTowerScenario,
  KNIGHTS_TOWER_STOREHOUSE_ID,
} from '../../packages/simulation/src/knightsTowerScenario.js';
import { createKnightsTowerStorehouseArt } from '../../src/battlefield/frankishEstateArt.js';

it('matches the solid Knight’s Tower storehouse roof to its upper cover height', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const light = new DirectionalLight('test-sun', new Vector3(0, -1, 0), scene);
  const shadows = new ShadowGenerator(32, light);
  try {
    const obstacle = createKnightsTowerScenario().obstacles!.find(
      ({ obstacleId }) => obstacleId === KNIGHTS_TOWER_STOREHOUSE_ID,
    )!;
    const root = new TransformNode('yard', scene);
    const [collider, visible] = createKnightsTowerStorehouseArt(scene, root, obstacle, shadows);
    collider.computeWorldMatrix(true);
    visible.computeWorldMatrix(true);
    const belowRoof = new Ray(new Vector3(-11.1, 2.8, 4.25), new Vector3(1, 0, 0), 5.2);
    const aboveRoof = new Ray(new Vector3(-11.1, 3.24, 4.25), new Vector3(1, 0, 0), 5.2);
    expect(belowRoof.intersectsMesh(collider, false).hit).toBe(true);
    expect(belowRoof.intersectsMesh(visible, false).hit).toBe(true);
    expect(aboveRoof.intersectsMesh(collider, false).hit).toBe(false);
    expect(aboveRoof.intersectsMesh(visible, false).hit).toBe(false);
    const roof = new Ray(new Vector3(-10.8, 4, 4.25), new Vector3(0, -1, 0), 2);
    expect(roof.intersectsMesh(visible, false).pickedPoint?.y).toBeCloseTo(3.2);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
