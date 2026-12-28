import { DirectionalLight, NullEngine, Scene, ShadowGenerator, Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import { AnimalVisuals } from '../../src/battlefield/animalVisuals.js';

const BODY = {
  withersHeightMeters: 1.82,
  torsoLengthMeters: 2.25,
  shoulderWidthMeters: 0.58,
  pelvisWidthMeters: 0.62,
  clearanceRadiusMeters: 1.65,
} as const;

function contact(observedTick: number, visibility: 'visible' | 'last-seen' = 'visible') {
  return {
    entityId: 'yard-dromedary',
    profileId: 'dromedary-v1',
    species: 'dromedary',
    body: BODY,
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    activity: 'roaming',
    gait: 'pace',
    speedMetersPerSecond: 4.2,
    observedTick,
    visibility,
  } satisfies AnimalContact;
}

describe('observed dromedary rig', () => {
  it('keeps the original one-hump paced silhouette inside its authoritative envelope', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('test-sun', new Vector3(-1, -2, 1), scene);
    const shadows = new ShadowGenerator(256, light);
    const visuals = new AnimalVisuals(scene, shadows);
    try {
      for (const tick of [0, 7, 15, 23]) {
        visuals.update([contact(tick)]);
        const meshes = scene.meshes.filter(
          ({ name }) => name.includes('yard-dromedary') && !name.includes('last-seen'),
        );
        expect(meshes.length).toBeGreaterThan(20);
        let maximumRadius = 0;
        let maximumY = 0;
        for (const mesh of meshes) {
          mesh.computeWorldMatrix(true);
          const box = mesh.getBoundingInfo().boundingBox;
          maximumRadius = Math.max(
            maximumRadius,
            Math.hypot(
              Math.max(Math.abs(box.minimumWorld.x), Math.abs(box.maximumWorld.x)),
              Math.max(Math.abs(box.minimumWorld.z), Math.abs(box.maximumWorld.z)),
            ),
          );
          maximumY = Math.max(maximumY, box.maximumWorld.y);
        }
        expect(maximumRadius).toBeLessThanOrEqual(BODY.clearanceRadiusMeters);
        expect(maximumY).toBeLessThanOrEqual(2.55);
      }

      expect(scene.getMeshByName('dromedary-yard-dromedary-single-hump')).not.toBeNull();
      expect(scene.getMeshByName('dromedary-yard-dromedary-neck')).not.toBeNull();
      expect(scene.getMeshByName('dromedary-yard-dromedary-neck-0')).toBeNull();
      const leftFront = scene.getTransformNodeByName('animal-yard-dromedary-hip-0')!;
      const rightFront = scene.getTransformNodeByName('animal-yard-dromedary-hip-1')!;
      const leftRear = scene.getTransformNodeByName('animal-yard-dromedary-hip-2')!;
      const rightRear = scene.getTransformNodeByName('animal-yard-dromedary-hip-3')!;
      expect(leftFront.rotation.x).toBeCloseTo(leftRear.rotation.x);
      expect(rightFront.rotation.x).toBeCloseTo(rightRear.rotation.x);
      expect(leftFront.rotation.x).toBeCloseTo(-rightFront.rotation.x);

      const telemetry = visuals.update([contact(24, 'last-seen')]);
      expect(telemetry).toMatchObject({ visible: 0, lastSeen: 1, markerMeshes: 2 });
      expect(scene.getMeshByName('dromedary-yard-dromedary-single-hump')).toBeNull();
    } finally {
      visuals.dispose();
      shadows.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('keeps the working rig and both packs inside their walk and kneeling envelopes', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('test-sun', new Vector3(-1, -2, 1), scene);
    const shadows = new ShadowGenerator(256, light);
    const visuals = new AnimalVisuals(scene, shadows);
    try {
      let standingHeight = 0;
      for (const [loaded, posture, tick, facingRadians] of [
        [false, 'standing', 0, 0],
        [true, 'standing', 7, Math.PI / 4],
        [true, 'standing', 15, Math.PI / 2],
        [true, 'standing', 23, Math.PI],
        [true, 'kneeling', 24, Math.PI / 4],
        [false, 'kneeling', 25, Math.PI / 4],
      ] as const) {
        const clearanceRadiusMeters = loaded ? 1.95 : BODY.clearanceRadiusMeters;
        const entityId = 'cairo-water-camel';
        visuals.update([
          {
            ...contact(tick),
            entityId,
            body: { ...BODY, clearanceRadiusMeters },
            facingRadians,
            gait: posture === 'kneeling' ? 'stand' : 'walk',
            speedMetersPerSecond: posture === 'kneeling' ? 0 : loaded ? 1.08 : 1.35,
            packGear: { loaded, posture },
          },
        ]);
        const meshes = scene.meshes.filter(({ name }) => name.includes(entityId));
        const enabled = meshes.filter((mesh) => mesh.isEnabled());
        expect(enabled.filter(({ name }) => name.includes('water-pack'))).toHaveLength(
          loaded ? 2 : 0,
        );
        expect(enabled.some(({ name }) => name.includes('pack-saddle'))).toBe(true);
        let maximumHeight = 0;
        for (const mesh of enabled) {
          mesh.computeWorldMatrix(true);
          for (const corner of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
            expect(Math.hypot(corner.x, corner.z)).toBeLessThanOrEqual(clearanceRadiusMeters);
            maximumHeight = Math.max(maximumHeight, corner.y);
          }
        }
        if (posture === 'standing') standingHeight = maximumHeight;
        else expect(maximumHeight).toBeLessThan(standingHeight - 0.3);
      }
      visuals.update([
        {
          ...contact(25, 'last-seen'),
          entityId: 'cairo-water-camel',
          packGear: { loaded: true, posture: 'kneeling' },
        },
      ]);
      expect(scene.meshes.some(({ name }) => name.includes('water-pack'))).toBe(false);
      expect(visuals.telemetry()).toMatchObject({ visible: 0, lastSeen: 1 });
    } finally {
      visuals.dispose();
      shadows.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
