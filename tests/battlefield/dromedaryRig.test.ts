import { readFile } from 'node:fs/promises';
import {
  DirectionalLight,
  FreeCamera,
  Mesh,
  NullEngine,
  Scene,
  ShadowGenerator,
  Vector3,
} from '@babylonjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { AnimalVisuals } from '../../src/battlefield/animalVisuals.js';
import { DromedaryRig, DromedaryStepCycle } from '../../src/battlefield/dromedaryRig.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

const STANDING = {
  species: 'dromedary',
  profileId: 'dromedary-v1',
  body: animalProfile('dromedary-v1').body,
  entityId: 'rig-dromedary',
  visibility: 'visible',
  positionMeters: { x: 0, y: 0, z: 0 },
  facingRadians: 0,
  observedTick: 30,
  activity: 'roaming',
  speedMetersPerSecond: 0,
  gait: 'stand',
} satisfies AnimalContact;

const PACING = { ...STANDING, speedMetersPerSecond: 4.2, gait: 'pace' } as const;
const FEET = ['Paw.FL', 'Paw.FR', 'Paw.HL', 'Paw.HR'];
const FILES = ['bare-dromedary.glb', 'bare-dromedary-low.glb'];

function bytes(file: string) {
  return readFile(new URL(`../../public/assets/${file}`, import.meta.url));
}

describe('fitted dromedary rig', () => {
  it.each(FILES)(
    'paces laterally and folds without driving joints under the ground in %s',
    async (file) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      try {
        const container = await loadWarriorContainer(await bytes(file), scene);
        const instance = container.instantiateModelsToScene((name) => `fit-${name}`);
        try {
          expect(instance.skeletons[0].bones).toHaveLength(20);
          const rig = DromedaryRig.bind(instance.skeletons[0])!;
          const mesh = scene.getMeshByName('fit-DromedaryBody') as Mesh;
          const pawPositions = () =>
            FEET.map((name) =>
              scene
                .getTransformNodeByName(`fit-${name}`)!
                .computeWorldMatrix(true)
                .getTranslation(),
            );
          const rest = pawPositions();
          const offsetY = 0.015;
          for (const [phase, support, swing] of [
            [0.26, [0, 2], [1, 3]],
            [0.76, [1, 3], [0, 2]],
          ] as const) {
            rig.apply(PACING, { phase, offsetY, fold: 0 });
            const pose = pawPositions();
            for (const index of support)
              expect(pose[index].y + offsetY).toBeCloseTo(rest[index].y, 3);
            for (const index of swing)
              expect(pose[index].y + offsetY - rest[index].y).toBeGreaterThan(0.13);
          }
          const down = { ...STANDING, packGear: { posture: 'kneeling', loaded: true } } as const;
          const fold = new DromedaryStepCycle().sample(down);
          rig.apply(down, fold);
          for (const [index, foot] of pawPositions().entries()) {
            expect(foot.y + fold.offsetY).toBeCloseTo(rest[index].y, 3);
            expect((foot.z - rest[index].z) * (index < 2 ? -1 : 1)).toBeGreaterThan(0.16);
          }
          for (const activity of ['roaming', 'incapacitated'] as const) {
            rig.apply({ ...down, activity }, fold);
            mesh.skeleton!.prepare(true);
            const points = mesh.getPositionData(true, false)!;
            let lowest = Infinity;
            let highest = -Infinity;
            let radius = 0;
            for (let index = 0; index < points.length; index += 3) {
              const y = points[index + 1] + fold.offsetY;
              lowest = Math.min(lowest, y);
              highest = Math.max(highest, y);
              radius = Math.max(radius, Math.hypot(points[index], points[index + 2]));
            }
            expect(lowest).toBeGreaterThan(-0.027);
            expect(highest).toBeLessThan(2.05);
            expect(radius).toBeLessThanOrEqual(STANDING.body.clearanceRadiusMeters);
          }
          rig.apply(STANDING, new DromedaryStepCycle().sample(STANDING));
          expect(pawPositions()).toEqual(rest);
        } finally {
          instance.dispose();
          container.dispose();
        }
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('advances walking by distance and kneeling by observed ticks, including pause and rewind', () => {
    const steps = new DromedaryStepCycle();
    const start = { ...STANDING, speedMetersPerSecond: 1.35, gait: 'walk' } as const;
    expect(steps.sample(start).phase).toBe(0);
    const paused = {
      ...start,
      positionMeters: { ...start.positionMeters, z: 0.045 },
      observedTick: 31,
    } as const;
    const walking = steps.sample(paused);
    expect(walking.phase).toBeGreaterThan(0);
    expect(steps.sample(paused)).toEqual(walking);
    expect(steps.sample({ ...paused, observedTick: 32 })).toEqual(walking);
    const kneeling = {
      ...STANDING,
      observedTick: 38,
      packGear: { posture: 'kneeling', loaded: true },
    } as const;
    const lowering = steps.sample(kneeling);
    expect(lowering.phase).toBe(0);
    expect(lowering.fold).toBeCloseTo(0.5);
    expect(steps.sample(kneeling)).toEqual(lowering);
    const down = steps.sample({ ...kneeling, observedTick: 50 });
    expect(down.fold).toBe(1);
    expect(down.offsetY).toBeLessThan(-0.7);
    expect(steps.sample({ ...STANDING, observedTick: 62 })).toEqual({
      phase: 0,
      offsetY: 0,
      fold: 0,
    });
    expect(steps.sample({ ...kneeling, observedTick: 40 }).fold).toBe(1);
  });

  it('keeps visible tack and packs on the fitted body until unloaded or lost from sight', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    new FreeCamera('view', new Vector3(3, 3, 4), scene);
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(256, light);
    const visuals = new AnimalVisuals(scene, shadows);
    try {
      const asset = await bytes(FILES[0]);
      const request = vi.fn(async () => new Response(new Uint8Array(asset)));
      vi.stubGlobal('fetch', request);
      const loaded = {
        ...STANDING,
        packGear: { loaded: true, posture: 'standing' },
      } as const;
      const enabledPacks = () =>
        scene.meshes.filter((mesh) => mesh.name.includes('water-pack') && mesh.isEnabled());
      visuals.update([loaded]);
      await expect
        .poll(() => {
          scene.render();
          return visuals.telemetry().dromedaryDetail;
        })
        .toBe('high');
      expect(request).toHaveBeenCalledWith('/assets/bare-dromedary.glb', expect.anything());
      expect(enabledPacks()).toHaveLength(2);
      expect(visuals.telemetry()).toMatchObject({ liveMeshes: 4, pickableMeshes: 0 });
      const root = scene.getTransformNodeByName('animal-rig-dromedary')!;
      for (const pack of enabledPacks()) expect(pack.parent).toBe(root);
      visuals.update([
        { ...loaded, observedTick: 42, packGear: { ...loaded.packGear, posture: 'kneeling' } },
      ]);
      expect(root.position.y).toBeLessThan(-0.7);
      expect(enabledPacks()).toHaveLength(2);
      visuals.update([
        { ...loaded, observedTick: 43, packGear: { loaded: false, posture: 'kneeling' } },
      ]);
      expect(enabledPacks()).toHaveLength(0);
      expect(visuals.telemetry()).toMatchObject({ liveMeshes: 2 });
      visuals.update([{ ...loaded, observedTick: 44, visibility: 'last-seen' }]);
      expect(visuals.telemetry()).toMatchObject({ liveMeshes: 0, lastSeen: 1, pickableMeshes: 0 });
      expect(scene.meshes.some(({ name }) => name.endsWith('DromedaryBody'))).toBe(false);
    } finally {
      visuals.dispose();
      shadows.dispose();
      scene.dispose();
      engine.dispose();
      vi.unstubAllGlobals();
    }
  });
});
