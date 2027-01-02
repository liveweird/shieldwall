import { DirectionalLight, NullEngine, Scene, ShadowGenerator, Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { GroundShield } from '../../packages/contracts/src/index.js';
import { getShieldProfile } from '../../packages/simulation/src/equipment.js';
import { GroundShieldVisuals } from '../../src/battlefield/groundShieldVisuals.js';

const DROP = {
  shieldId: 'shield-1',
  shieldProfileId: 'norse-round-shield',
  positionMeters: { x: 2, y: 0.4, z: 5 },
  droppedTick: 30,
} satisfies GroundShield;

describe('observed ground shields', () => {
  it('keeps the measured non-interactive shield at the observed elevation and clears it on observation loss or reset', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('sun', new Vector3(1, -2, 1), scene);
    const shadows = new ShadowGenerator(256, light);
    let visuals = new GroundShieldVisuals(scene, shadows);
    const boardName = 'ground-shield-shield-1-board';
    const bossName = 'ground-shield-shield-1-boss';
    try {
      visuals.update([DROP]);
      const board = scene.getMeshByName(boardName)!;
      const boss = scene.getMeshByName(bossName)!;
      const profile = getShieldProfile(DROP.shieldProfileId)!;
      board.computeWorldMatrix(true);
      const bounds = board.getBoundingInfo().boundingBox;
      expect(bounds.maximumWorld.x - bounds.minimumWorld.x).toBeCloseTo(profile.diameterMeters);
      expect(bounds.maximumWorld.y - bounds.minimumWorld.y).toBeCloseTo(
        profile.boardThicknessMeters,
      );
      expect(bounds.minimumWorld.y).toBeCloseTo(DROP.positionMeters.y);
      expect(board.isPickable).toBe(false);
      expect(boss.isPickable).toBe(false);
      expect(shadows.getShadowMap()?.renderList).toEqual(expect.arrayContaining([board, boss]));

      visuals.update([DROP]);
      expect(scene.getMeshByName(boardName)).toBe(board);
      expect(scene.getMeshByName(bossName)).toBe(boss);
      visuals.update();
      expect(scene.getMeshByName(boardName)).toBeNull();
      expect(scene.getMeshByName(bossName)).toBeNull();
      expect(shadows.getShadowMap()?.renderList).toHaveLength(0);

      visuals.update([DROP]);
      expect(scene.getMeshByName(boardName)).not.toBe(board);
      visuals.update([]);
      expect(scene.getMeshByName(boardName)).toBeNull();

      visuals.update([DROP]);
      visuals.dispose();
      visuals = new GroundShieldVisuals(scene, shadows);
      expect(scene.getMeshByName(boardName)).toBeNull();
      expect(scene.getMeshByName(bossName)).toBeNull();
      expect(shadows.getShadowMap()?.renderList).toHaveLength(0);
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
