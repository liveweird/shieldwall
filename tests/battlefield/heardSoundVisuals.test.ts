import { NullEngine, Scene } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { HeardSound } from '../../packages/contracts/src/index.js';
import { HeardSoundVisuals } from '../../src/battlefield/heardSoundVisuals.js';

const REPORT = {
  heardId: 'heard-1',
  soundClass: 'footsteps',
  observedTick: 30,
  expiresTick: 90,
  listenerEntityId: 'reed-listener-1',
  listenerPositionMeters: { x: 2, y: 0.4, z: 5 },
  bearingSector: 2,
} satisfies HeardSound;

describe('heard footstep visuals', () => {
  it('anchors a short non-interactive bearing at the frozen listener pose until expiry', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const visuals = new HeardSoundVisuals(scene);
    try {
      expect(visuals.update([REPORT], 45)).toMatchObject({
        reports: 1,
        meshes: 1,
        first: { bearingSector: 2, listenerX: 2, listenerZ: 5 },
      });
      const glyph = scene.getMeshByName('heard-footsteps-heard-1')!;
      glyph.computeWorldMatrix(true);
      const bounds = glyph.getBoundingInfo().boundingBox;
      expect(bounds.minimumWorld.x).toBeCloseTo(2);
      expect(bounds.maximumWorld.x).toBeCloseTo(3.15);
      expect(bounds.minimumWorld.z).toBeCloseTo(4.76);
      expect(bounds.maximumWorld.z).toBeCloseTo(5.24);
      expect(glyph.isPickable).toBe(false);
      expect(glyph.checkCollisions).toBe(false);
      expect(glyph.receiveShadows).toBe(false);

      visuals.update([REPORT], 75);
      expect(scene.getMeshByName('heard-footsteps-heard-1')).toBe(glyph);
      expect(visuals.update([REPORT], 90)).toEqual({ reports: 0, meshes: 0 });
      expect(scene.getMeshByName('heard-footsteps-heard-1')).toBeNull();
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
