import {
  DirectionalLight,
  HemisphericLight,
  Light,
  Mesh,
  NullEngine,
  PointLight,
  Scene,
  Vector3,
} from '@babylonjs/core';
import { expect, it, vi } from 'vitest';
import type { ObservedFireEffect } from '../../packages/contracts/src/index.js';
import { FireEffects } from '../../src/battlefield/fireEffects.js';

function flame(effectId: string, strengthFraction: number, radiusMeters = 1.5): ObservedFireEffect {
  return {
    kind: 'flame',
    effectId,
    positionMeters: { x: 2, y: 1, z: 3 },
    radiusMeters,
    heightMeters: 3,
    strengthFraction,
    firstObservedTick: 0,
    observedTick: 19,
  };
}

function warmLights(scene: Scene): PointLight[] {
  return scene.lights.filter((light) => light instanceof PointLight);
}

function warmLightIds(scene: Scene): string[] {
  return warmLights(scene)
    .map(({ name }) => name.replace('observed-fire-light-', ''))
    .sort();
}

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

it('lights at most two observed overlapping flames in a stable order without culling their geometry', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const sky = new HemisphericLight('sky', Vector3.Up(), scene);
  const sun = new DirectionalLight('sun', new Vector3(1, -1, 0), scene);
  const effects = new FireEffects(scene);
  try {
    const smoke = { ...flame('smoke', 1, 3), kind: 'smoke' } as const;
    const matches = [flame('d', 0.8), flame('b', 0.8), flame('c', 0.8, 2), smoke];
    effects.adaptToCamera(12);
    expect(effects.update(matches, 19)).toMatchObject({
      flames: 3,
      smoke: 1,
      meshes: 21,
      warmLights: 2,
    });
    expect(warmLightIds(scene)).toEqual(['b', 'c']);

    const light = scene.getLightByName('observed-fire-light-b') as PointLight;
    const intensity = light.intensity;
    expect(light.getAbsolutePosition().asArray()).toEqual([2, expect.closeTo(2.8, 8), 3]);
    expect(light.range).toBeCloseTo(5.66, 8);
    expect(light.falloffType).toBe(Light.FALLOFF_STANDARD);
    expect(light.shadowEnabled).toBe(false);
    expect(light.isEnabled()).toBe(true);

    expect(effects.update([...matches].reverse(), 19).warmLights).toBe(2);
    expect(effects.adaptToCamera(90).warmLights).toBe(2);
    expect(warmLightIds(scene)).toEqual(['b', 'c']);
    expect(scene.getLightByName(light.name)).toBe(light);
    expect(light.intensity).toBe(intensity);
    effects.update(matches, 20);
    expect(light.intensity).not.toBe(intensity);

    const lightCounts: number[] = [];
    const addLight = scene.addLight.bind(scene);
    vi.spyOn(scene, 'addLight').mockImplementation((newLight) => {
      addLight(newLight);
      lightCounts.push(warmLights(scene).length);
    });
    effects.update([flame('a', 0.9, 0.8), flame('d', 0.8), ...matches.slice(2)], 21);
    expect(warmLightIds(scene)).toEqual(['a', 'c']);
    expect(lightCounts).toEqual([2]);
    expect(scene.getLightByName(light.name)).toBeNull();
    expect(scene.lights).toEqual(expect.arrayContaining([sky, sun]));
  } finally {
    effects.dispose();
    scene.dispose();
    engine.dispose();
  }
});

it('removes firelight on reduced effects, extinction, observation loss, and disposal', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const effects = new FireEffects(scene);
  try {
    const first = flame('local-alias', 0.65);
    const smoke = { ...first, kind: 'smoke' } as const;
    const fading = flame('fading', 0.015);
    expect(effects.update([first, fading], 19).warmLights).toBe(1);
    expect(effects.update([first, fading], 19, true)).toMatchObject({
      flames: 2,
      warmLights: 0,
    });
    expect(warmLights(scene)).toEqual([]);
    expect(effects.update([first, fading], 19).warmLights).toBe(1);
    expect(effects.update([smoke, fading], 20)).toMatchObject({
      smoke: 1,
      warmLights: 0,
    });
    expect(warmLights(scene)).toEqual([]);
    expect(effects.update([first], 21).warmLights).toBe(1);
    expect(effects.update([], 22)).toMatchObject({ effects: 0, warmLights: 0 });
    expect(scene.meshes).toEqual([]);
    expect(warmLights(scene)).toEqual([]);
    expect(effects.update([first], 23).warmLights).toBe(1);
  } finally {
    effects.dispose();
    try {
      expect(warmLights(scene)).toEqual([]);
      expect(scene.meshes).toEqual([]);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  }
});

it.each([
  [7, 1],
  [6, 0],
])('reserves the sky and sun on adapters with %i uniform buffers', (uniformBuffers, expected) => {
  const engine = new NullEngine();
  engine.getCaps().maxUniformBuffersPerShaderStage = uniformBuffers;
  const scene = new Scene(engine);
  const effects = new FireEffects(scene);
  try {
    expect(effects.update([flame('a', 0.8), flame('b', 0.75)], 19).warmLights).toBe(expected);
    expect(warmLights(scene)).toHaveLength(expected);
  } finally {
    effects.dispose();
    scene.dispose();
    engine.dispose();
  }
});
