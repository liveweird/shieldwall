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

it('retains both trace rings, breeching, tug loops and the horse bind pose at both distances', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    let sourceHash = '';
    for (const suffix of ['', '-low']) {
      const file = (name: string) =>
        readFile(new URL('../../public/assets/' + name + suffix + '.glb', import.meta.url));
      const bytes = await file('draft-harness');
      const { issues } = await validateBytes(new Uint8Array(bytes));
      expect(issues.numErrors + issues.numWarnings, JSON.stringify(issues.messages)).toBe(0);
      const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(gltf.extras.shieldwall.quality).toBe(suffix ? 'low' : 'high');
      if (suffix) expect(gltf.extras.shieldwall.fittedSourceSha256).toBe(sourceHash);
      else sourceHash = createHash('sha256').update(bytes).digest('hex');
      const body = await loadWarriorContainer(await file('bare-horse'), scene);
      const tack = await loadWarriorContainer(bytes, scene);
      try {
        const mesh = tack.meshes.find((m) => m.name === 'DraftHarness');
        if (!(mesh instanceof Mesh) || !mesh.skeleton) throw Error('Missing skinned tack');
        expect(mesh.getTotalIndices() / 3).toBeLessThanOrEqual(suffix ? 2200 : 14000);
        expect(mesh.isVerticesDataPresent(VertexBuffer.ColorKind)).toBe(Boolean(suffix));
        const bones = mesh.skeleton.bones;
        expect(bones).toHaveLength(16);
        for (const [index, bone] of body.skeletons[0].bones.entries()) {
          expect(bones[index].name).toBe(bone.name);
          expect(bones[index].getBindMatrix().equalsWithEpsilon(bone.getBindMatrix())).toBe(true);
        }
        const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
        const joints = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
        const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
        const points = (name: string) => {
          const result: number[][] = [];
          for (let i = 0; i < mesh.getTotalVertices(); i++) {
            if (bones[joints[i * 4]].name === name && weights[i * 4] > 0.99)
              result.push(Array.from(positions.slice(i * 3, i * 3 + 3)));
          }
          return result;
        };
        expect(points('Head').some(([, y, z]) => y > 1.28 && z > 1.04)).toBe(true);
        const positionsAtRest = Array.from({ length: mesh.getTotalVertices() }, (_, i) =>
          Array.from(positions.slice(i * 3, i * 3 + 3)),
        );
        for (const sign of [-1, 1]) {
          const closeTo = (x: number, y: number, z: number, radius: number) =>
            positionsAtRest.some(([a, b, c]) => Math.hypot(a - x * sign, b - y, c - z) < radius);
          // Both lines should clear the throat and turn outside each hame.
          for (const offset of [0, 0.024]) {
            expect(closeTo(0.206, 1.167 + offset, 0.74, 0.015)).toBe(true);
            expect(closeTo(0.31, 1.173 + offset, 0.474, 0.015)).toBe(true);
          }
          expect(closeTo(0.29, 0.94, 0.498, 0.025)).toBe(true);
          expect(closeTo(0.29, 1.015, 0.498, 0.025)).toBe(true);
          expect(closeTo(0.28, 0.95, -0.46, 0.06)).toBe(true);
          expect(closeTo(0.36, 0.94, 0.015, 0.04)).toBe(true);
          expect(closeTo(0.31, 0.894, 0.015, 0.03)).toBe(true);
        }
      } finally {
        tack.dispose();
        body.dispose();
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('shares the body joints during hauling and removes draft gear on role and visibility changes', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const camera = new FreeCamera('view', new Vector3(0, 0, 4), scene);
  const light = new DirectionalLight('sun', new Vector3(-1, -2, 1), scene);
  const shadows = new ShadowGenerator(256, light);
  const visuals = new AnimalVisuals(scene, shadows);
  const contact: AnimalContact = {
    entityId: 'team',
    profileId: 'horse-v1',
    species: 'horse',
    body: animalProfile('horse-v1').body,
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    activity: 'pulling',
    gait: 'stand',
    speedMetersPerSecond: 0,
    observedTick: 0,
    visibility: 'visible',
  };
  vi.stubGlobal('fetch', async (path: string) => {
    const bytes = await readFile(new URL('../../public' + path, import.meta.url));
    return new Response(new Uint8Array(bytes));
  });
  try {
    visuals.update([contact]);
    await vi.waitFor(
      () => {
        camera.getViewMatrix(true);
        scene.onBeforeRenderObservable.notifyObservers(scene);
        expect(visuals.telemetry().draftHarness).toBe('high');
      },
      { timeout: 5000 },
    );
    const mesh = (name: string) => scene.meshes.find((m) => m.name.endsWith(name));
    const joint = (name: string, part = 'DraftHarness') =>
      mesh(part)!
        .skeleton!.bones.find((b) => b.name === name)!
        .getTransformNode()!;
    for (const name of ['Root', 'Neck', 'Head']) expect(joint(name)).toBe(joint(name, 'HorseBody'));
    const unhitched = { ...contact, activity: 'resting' as const };
    visuals.update([unhitched]);
    expect(mesh('DraftHarness')).toBeUndefined();
    expect(visuals.telemetry().draftHarness).toBe('none');
    expect(mesh('HorseBody')).toBeDefined();
    visuals.update([unhitched], new Map([[contact.entityId, 'draft']]));
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(visuals.telemetry().draftHarness).toBe('high');
    visuals.update([{ ...contact, visibility: 'last-seen' }]);
    expect(mesh('DraftHarness')).toBeUndefined();
    expect(mesh('HorseBody')).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
    visuals.dispose();
    shadows.dispose();
    scene.dispose();
    engine.dispose();
  }
});
