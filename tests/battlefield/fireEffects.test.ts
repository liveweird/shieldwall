import { Mesh, NullEngine, Scene } from '@babylonjs/core';
import { expect, it } from 'vitest';
import { FireEffects } from '../../src/battlefield/fireEffects.js';

it('preserves the observed smoke plume height with a simplified stationary silhouette', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const effects = new FireEffects(scene);
  try {
    const smoke = {
      kind: 'smoke',
      effectId: 'visible-smoke',
      positionMeters: { x: 0, y: 1, z: 0 },
      heightMeters: 3,
      radiusMeters: 2,
      strengthFraction: 0.8,
      firstObservedTick: 0,
      observedTick: 19,
    } as const;
    const top = () =>
      Math.max(
        ...scene.meshes
          .filter((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.isEnabled())
          .map(({ position, scaling }) => position.y + scaling.y / 2),
      );
    effects.adaptToCamera(12);
    const full = effects.update([smoke], 19);
    const fullHeight = top();
    const reduced = effects.update([smoke], 19, true);
    expect(full.meshes).toBeGreaterThan(reduced.meshes);
    expect(top()).toBeCloseTo(fullHeight);
    expect(reduced.phase).toBe(0);
    expect(reduced.latestObservedTick).toBe(full.latestObservedTick);
    expect(effects.update([smoke], 20, true).phase).toBe(0);
  } finally {
    effects.dispose();
    scene.dispose();
    engine.dispose();
  }
});
