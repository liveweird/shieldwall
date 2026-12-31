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
import { expect, it, vi } from 'vitest';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { AnimalVisuals } from '../../src/battlefield/animalVisuals.js';

const STANDING = {
  species: 'dromedary',
  profileId: 'dromedary-v1',
  body: animalProfile('dromedary-v1').body,
  entityId: 'water-dromedary',
  visibility: 'visible',
  positionMeters: { x: 0, y: 0, z: 0 },
  facingRadians: 0,
  observedTick: 30,
  activity: 'roaming',
  speedMetersPerSecond: 0,
  gait: 'stand',
  packGear: { loaded: false, posture: 'standing' },
} satisfies AnimalContact;

const PARTS = ['DromedaryBody', 'DromedaryHarness', 'DromedaryWater'];
const ASSETS = ['bare-dromedary', 'dromedary-harness', 'dromedary-water'];

function createPackView(missing?: string) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const camera = new FreeCamera('view', new Vector3(3, 3, 4), scene);
  const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
  const shadows = new ShadowGenerator(256, light);
  const detailChange = vi.fn();
  const visuals = new AnimalVisuals(scene, shadows, detailChange);
  const request = vi.fn(async (path: string) => {
    const file = path.split('/').at(-1);
    if (!file || (missing && file.startsWith(missing))) return new Response(null, { status: 404 });
    if (!ASSETS.some((asset) => file === asset + '.glb' || file === asset + '-low.glb'))
      return new Response(null, { status: 404 });
    const bytes = await readFile(new URL(`../../public/assets/${file}`, import.meta.url));
    return new Response(new Uint8Array(bytes));
  });
  vi.stubGlobal('fetch', request);
  return {
    camera,
    detailChange,
    request,
    scene,
    shadows,
    visuals,
    fitted(detail: 'high' | 'low', mesh: string) {
      return scene.getMeshByName(`dromedary-${STANDING.entityId}-${detail}-${mesh}`) as Mesh | null;
    },
    stock(part: string) {
      return scene.meshes.filter((mesh) => mesh.name.includes(part) && mesh.isEnabled());
    },
    dispose() {
      visuals.dispose();
      shadows.dispose();
      scene.dispose();
      engine.dispose();
      vi.unstubAllGlobals();
    },
  };
}

it('keeps the fitted harness on the body while loading, kneeling, changing detail and unloading', async () => {
  const view = createPackView();
  const { camera, scene, shadows, visuals } = view;
  const expectParts = (detail: 'high' | 'low', parts: string[]) =>
    expect
      .poll(
        () => {
          scene.render();
          return PARTS.filter((part) => view.fitted(detail, part)?.isEnabled());
        },
        { timeout: 5000 },
      )
      .toEqual(parts);
  try {
    const free = { ...STANDING, packGear: undefined };
    visuals.update([free]);
    await expectParts('high', PARTS.slice(0, 1));
    expect(view.request).toHaveBeenCalledTimes(1);
    expect(visuals.dromedaryLeadRing(STANDING.entityId)).toBeUndefined();

    visuals.update([STANDING]);
    await expectParts('high', PARTS.slice(0, 2));
    expect(view.stock('pack-saddle')).toHaveLength(0);
    expect(view.stock('water-pack')).toHaveLength(0);
    const standingRing = visuals.dromedaryLeadRing(STANDING.entityId);
    expect(standingRing?.point.y).toBeGreaterThan(2.15);

    const loaded = {
      ...STANDING,
      observedTick: 42,
      packGear: { loaded: true, posture: 'kneeling' },
    } as const;
    visuals.update([loaded]);
    await expectParts('high', PARTS);
    const high = PARTS.map((part) => view.fitted('high', part)!);
    const [body, harness, water] = high;
    const kneelingRing = visuals.dromedaryLeadRing(STANDING.entityId);
    expect(standingRing!.point.y - kneelingRing!.point.y).toBeGreaterThan(0.65);
    expect(view.stock('pack-saddle')).toHaveLength(0);
    expect(view.stock('water-pack')).toHaveLength(0);
    expect(visuals.telemetry()).toMatchObject({
      liveMeshes: 3,
      shadowCasters: 3,
      pickableMeshes: 0,
    });
    expect(scene.getTransformNodeByName(`animal-${STANDING.entityId}`)!.position.y).toBeLessThan(
      -0.7,
    );
    for (const gear of [harness, water]) {
      for (const name of ['Root', 'Neck', 'Head']) {
        const joint = (mesh: Mesh) =>
          mesh.skeleton!.bones.find((bone) => bone.name === name)!.getTransformNode();
        expect(joint(gear)).toBe(joint(body));
      }
    }

    camera.position.set(6, 8, 24);
    await expectParts('low', PARTS);
    const distantRing = visuals.dromedaryLeadRing(STANDING.entityId);
    expect(distantRing?.point.equalsWithEpsilon(kneelingRing!.point, 0.001)).toBe(true);
    for (const mesh of high) {
      expect(mesh.isDisposed()).toBe(true);
      expect(shadows.getShadowMap()?.renderList).not.toContain(mesh);
    }
    const lowHarness = view.fitted('low', 'DromedaryHarness')!;
    const lowWater = view.fitted('low', 'DromedaryWater')!;
    visuals.update([
      { ...loaded, observedTick: 43, packGear: { ...loaded.packGear, loaded: false } },
    ]);
    await expectParts('low', PARTS.slice(0, 2));
    expect(view.fitted('low', 'DromedaryHarness')).toBe(lowHarness);
    expect(lowWater.isDisposed()).toBe(true);
    expect(shadows.getShadowMap()?.renderList).not.toContain(lowWater);
    expect(view.stock('water-pack')).toHaveLength(0);

    visuals.update([{ ...loaded, observedTick: 44, visibility: 'last-seen' }]);
    expect(visuals.telemetry()).toMatchObject({ liveMeshes: 0, lastSeen: 1 });
    expect(visuals.dromedaryLeadRing(STANDING.entityId)).toBeUndefined();
    expect(view.fitted('low', 'DromedaryBody')).toBeNull();
    expect(lowHarness.isDisposed()).toBe(true);
    expect(shadows.getShadowMap()?.renderList).not.toContain(lowHarness);
  } finally {
    view.dispose();
  }
}, 15_000);

it.each([
  ['dromedary-water', 0, true],
  ['dromedary-harness', 1, false],
] as const)('uses the stock parts when %s is unavailable', async (missing, saddleCount, fitted) => {
  const view = createPackView(missing);
  try {
    const loaded = { ...STANDING, packGear: { ...STANDING.packGear, loaded: true } };
    view.visuals.update([loaded]);
    await expect
      .poll(() => {
        view.scene.render();
        return view.visuals.telemetry().dromedaryDetail;
      })
      .toBe('high');
    await expect
      .poll(() => {
        view.scene.render();
        return {
          saddle: view.stock('pack-saddle').length,
          packs: view.stock('water-pack').length,
          harness: !!view.fitted('high', 'DromedaryHarness'),
        };
      })
      .toEqual({ saddle: saddleCount, packs: 2, harness: fitted });
    expect(view.fitted('high', 'DromedaryWater')).toBeNull();
    const changes = view.detailChange.mock.calls.length;
    for (let tick = 31; tick <= 35; tick++) {
      view.visuals.update([{ ...loaded, observedTick: tick }]);
      view.scene.render();
    }
    expect(view.detailChange).toHaveBeenCalledTimes(changes);
    expect(
      view.request.mock.calls.filter(([path]) => path === `/assets/${missing}.glb`),
    ).toHaveLength(1);
  } finally {
    view.dispose();
  }
});
