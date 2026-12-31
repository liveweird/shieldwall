import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import {
  DirectionalLight,
  FreeCamera,
  Mesh,
  NullEngine,
  Scene,
  ShadowGenerator,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { expect, it, vi } from 'vitest';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { AnimalVisuals } from '../../src/battlefield/animalVisuals.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

const { validateBytes } = createRequire(import.meta.url)('gltf-validator') as {
  validateBytes(bytes: Uint8Array): Promise<{
    issues: { numErrors: number; numWarnings: number; messages: unknown[] };
  }>;
};

it('fits one continuous strap and an open throat ring to both DogRig detail levels', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    let highHash = '';
    for (const suffix of ['', '-low']) {
      const file = (name: string) =>
        readFile(new URL('../../public/assets/' + name + suffix + '.glb', import.meta.url));
      const bytes = await file('dog-collar');
      const { issues } = await validateBytes(new Uint8Array(bytes));
      expect(issues.numErrors + issues.numWarnings, JSON.stringify(issues.messages)).toBe(0);
      const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(gltf.extras.shieldwall.quality).toBe(suffix ? 'low' : 'high');
      if (suffix) expect(gltf.extras.shieldwall.fittedSourceSha256).toBe(highHash);
      else highHash = createHash('sha256').update(bytes).digest('hex');
      const body = await loadWarriorContainer(await file('bare-dog'), scene);
      const collar = await loadWarriorContainer(bytes, scene);
      try {
        const mesh = collar.meshes.find((m) => m.name === 'DogCollar');
        if (!(mesh instanceof Mesh) || !mesh.skeleton) throw Error('Missing dog collar');
        expect(mesh.getTotalIndices() / 3).toBeLessThanOrEqual(suffix ? 250 : 3200);
        expect(mesh.isVerticesDataPresent(VertexBuffer.ColorKind)).toBe(Boolean(suffix));
        const bones = mesh.skeleton.bones;
        expect(bones).toHaveLength(20);
        for (const [index, bone] of body.skeletons[0].bones.entries()) {
          expect(bones[index].name).toBe(bone.name);
          expect(bones[index].getBindMatrix().equalsWithEpsilon(bone.getBindMatrix())).toBe(true);
        }
        const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
        const joints = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
        const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
        const influences = new Set<string>();
        const rim: number[][] = [];
        const ringBindings = new Set<string>();
        const band = new Set<number>();
        for (let i = 0; i < mesh.getTotalVertices(); i++) {
          const [x, y, z] = positions.slice(3 * i, 3 * i + 3);
          for (let j = 4 * i; j < 4 * i + 4; j++)
            if (weights[j] > 0) influences.add(bones[joints[j]].name);
          // Project the band back onto the tilted plane of the ruff. Both edges
          // should reach around the neck even with the reduced formation mesh.
          const t = 0.842 * (y - 0.565) + 0.54 * (z - 0.268);
          const f = 0.842 * (z - 0.268) - 0.54 * (y - 0.565);
          if (Math.abs(Math.abs(t) - 0.02) < 0.002 && Math.hypot(x, f) > 0.08) {
            const sector = Math.round((Math.atan2(x, f) * 8) / Math.PI + 16) % 16;
            band.add(sector + (t > 0 ? 16 : 0));
          }
          if (y < 0.457 && z > 0.37) rim.push([x, y - 0.435, z]);
          // Below the connecting link the iron must move as one casting.
          if (y < 0.444 && z > 0.37) {
            ringBindings.add(
              [joints, weights].map((data) => data.slice(4 * i, 4 * i + 4).join()).join('/'),
            );
          }
        }
        expect(band.size).toBe(32);
        expect([...influences].sort()).toEqual(['Head', 'Neck', 'Root']);
        expect(rim.length).toBeGreaterThan(20);
        expect(ringBindings.size).toBe(1);
        expect(Math.min(...rim.map(([x, y]) => Math.hypot(x, y)))).toBeGreaterThan(0.008);
        for (const sign of [-1, 1])
          expect(rim.some(([x, y]) => x * sign > 0.016 && Math.abs(y) < 0.007)).toBe(true);
        expect(rim.some(([, y]) => y < -0.017)).toBe(true);
      } finally {
        collar.dispose();
        body.dispose();
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('removes the collar and its shadow when the association or visible contact goes away', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const camera = new FreeCamera('view', new Vector3(0, 0, 4), scene);
  const light = new DirectionalLight('sun', new Vector3(-1, -2, 1), scene);
  const shadows = new ShadowGenerator(256, light);
  const visuals = new AnimalVisuals(scene, shadows);
  const dog: AnimalContact = {
    entityId: 'scout',
    profileId: 'dog-v1',
    species: 'dog',
    body: animalProfile('dog-v1').body,
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    activity: 'roaming',
    gait: 'stand',
    speedMetersPerSecond: 0,
    observedTick: 0,
    visibility: 'visible',
  };
  vi.stubGlobal(
    'fetch',
    async (path: string) =>
      new Response(new Uint8Array(await readFile(new URL('../../public' + path, import.meta.url)))),
  );
  const render = () => {
    camera.getViewMatrix(true);
    scene.onBeforeRenderObservable.notifyObservers(scene);
  };
  const equipped = () => visuals.update([dog], undefined, undefined, new Set([dog.entityId]));
  const mesh = (part: string) => scene.meshes.find((m) => m.name.endsWith(part));
  const casters = () =>
    shadows.getShadowMap()?.renderList?.filter((m) => m.name.endsWith('DogCollar'));
  try {
    equipped();
    await vi.waitFor(
      () => {
        render();
        expect(mesh('DogCollar')).toBeDefined();
      },
      { timeout: 5000 },
    );
    const body = mesh('DogBody');
    expect(casters()).toEqual([mesh('DogCollar')]);
    visuals.update([dog]);
    render();
    expect(mesh('DogBody')).toBe(body);
    expect(mesh('DogCollar')).toBeUndefined();
    expect(casters()).toEqual([]);
    equipped();
    render();
    expect(mesh('DogCollar')).toBeDefined();
    visuals.update(
      [{ ...dog, visibility: 'last-seen' }],
      undefined,
      undefined,
      new Set([dog.entityId]),
    );
    render();
    expect(mesh('DogCollar')).toBeUndefined();
    expect(mesh('DogBody')).toBeUndefined();
    expect(casters()).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
    visuals.dispose();
    shadows.dispose();
    scene.dispose();
    engine.dispose();
  }
});
