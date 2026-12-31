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

it('retains the bridle and two independently rigged stirrup irons at both distances', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    let sourceHash = '';
    for (const suffix of ['', '-low']) {
      const file = (name: string) =>
        readFile(new URL('../../public/assets/' + name + suffix + '.glb', import.meta.url));
      const bytes = await file('riding-tack');
      const { issues } = await validateBytes(new Uint8Array(bytes));
      expect(issues.numErrors + issues.numWarnings, JSON.stringify(issues.messages)).toBe(0);
      const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(gltf.extras.shieldwall.quality).toBe(suffix ? 'low' : 'high');
      if (suffix) expect(gltf.extras.shieldwall.fittedSourceSha256).toBe(sourceHash);
      else sourceHash = createHash('sha256').update(bytes).digest('hex');
      const body = await loadWarriorContainer(await file('bare-horse'), scene);
      const tack = await loadWarriorContainer(bytes, scene);
      try {
        const mesh = tack.meshes.find((m) => m.name === 'RidingTack');
        if (!(mesh instanceof Mesh) || !mesh.skeleton) throw Error('Missing skinned tack');
        expect(mesh.getTotalIndices() / 3).toBeLessThanOrEqual(suffix ? 1600 : 18000);
        const bones = mesh.skeleton.bones;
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
        expect(points('Rein').some(([, y]) => y > 1.34)).toBe(true);
        for (const sign of [-1, 1]) {
          const iron = points(sign === 1 ? 'Iron.L' : 'Iron.R');
          // Check both ends of each tread and both arms of its open arch.
          expect(iron.every(([x]) => sign * x > 0.26 && sign * x < 0.35)).toBe(true);
          for (const direction of [-1, 1]) {
            expect(iron.some(([, y, z]) => y < 0.665 && (z + 0.05) * direction > 0.084)).toBe(true);
            expect(
              iron.some(([, y, z]) => y > 0.678 && y < 0.766 && (z + 0.05) * direction > 0.06),
            ).toBe(true);
          }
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

it('gathers the reins at the rider grip through a tack swap and releases them on dismount', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const camera = new FreeCamera('view', new Vector3(0, 0, 4), scene);
  const light = new DirectionalLight('sun', new Vector3(-1, -2, 1), scene);
  const shadows = new ShadowGenerator(256, light);
  let grip: Vector3 | undefined;
  const visuals = new AnimalVisuals(scene, shadows, undefined, (riderId) =>
    riderId === 'reed-rider' ? grip : undefined,
  );
  const contact: AnimalContact = {
    entityId: 'mount',
    profileId: 'horse-v1',
    species: 'horse',
    body: animalProfile('horse-v1').body,
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    activity: 'resting',
    gait: 'stand',
    speedMetersPerSecond: 0,
    observedTick: 0,
    visibility: 'visible',
  };
  const roles = new Map([[contact.entityId, 'riding']] as const);
  const seatedRiders = new Map([[contact.entityId, 'reed-rider']] as const);
  vi.stubGlobal('fetch', async (path: string) => {
    const bytes = await readFile(new URL('../../public' + path, import.meta.url));
    return new Response(new Uint8Array(bytes));
  });
  try {
    visuals.update([contact], roles);
    await vi.waitFor(
      () => {
        camera.getViewMatrix(true);
        scene.onBeforeRenderObservable.notifyObservers(scene);
        expect(visuals.telemetry().horseTack).toBe('high');
      },
      { timeout: 5000 },
    );
    const mesh = (name: string) => scene.meshes.find((m) => m.name.endsWith(name));
    const joint = (name: string, part = 'RidingTack') =>
      mesh(part)!
        .skeleton!.bones.find((b) => b.name === name)!
        .getTransformNode()!;
    expect(joint('Head')).toBe(joint('Head', 'HorseBody'));
    const rest = joint('Iron.L').position.clone();
    visuals.update([{ ...contact, activity: 'ridden' }], roles);
    for (const [name, sign] of [
      ['Iron.L', 1],
      ['Iron.R', -1],
    ] as const) {
      const iron = joint(name);
      expect(iron.position.equalsWithEpsilon(new Vector3(sign * 0.34, 0.665, 0.145))).toBe(true);
      expect(iron.rotationQuaternion!.toEulerAngles().y * sign).toBeCloseTo(1.38);
    }
    expect(joint('Crest').position.y).toBeGreaterThan(1.8);
    expect(joint('Rein').position.equalsWithEpsilon(new Vector3(-0.216, 1.455, 0.339))).toBe(true);

    grip = new Vector3(1.49, 1.74, 0.22);
    visuals.update(
      [
        {
          ...contact,
          activity: 'ridden',
          positionMeters: { x: 1.6, y: 0.25, z: 0.5 },
          facingRadians: 0.8,
          gait: 'canter',
          speedMetersPerSecond: 3,
          observedTick: 1,
        },
      ],
      roles,
      seatedRiders,
    );
    const expectGrip = () =>
      expect(
        joint('Rein').computeWorldMatrix(true).getTranslation().equalsWithEpsilon(grip!, 0.001),
      ).toBe(true);
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expectGrip();
    grip.set(1.64, 1.71, 0.28);
    camera.position.z = 25;
    await vi.waitFor(
      () => {
        camera.getViewMatrix(true);
        scene.onBeforeRenderObservable.notifyObservers(scene);
        expect(visuals.telemetry().horseTack).toBe('low');
        expectGrip();
      },
      { timeout: 5000 },
    );
    const rein = joint('Rein');
    visuals.update([contact], roles);
    scene.onBeforeRenderObservable.notifyObservers(scene);
    expect(joint('Iron.L').position.equalsWithEpsilon(rest)).toBe(true);
    expect(joint('Iron.L').rotationQuaternion!.w).toBeCloseTo(1);
    expect(rein.position.equalsWithEpsilon(new Vector3(0, 1.355, 0.124))).toBe(true);
    visuals.update([{ ...contact, visibility: 'last-seen' }], roles);
    expect(mesh('RidingTack')).toBeUndefined();
    expect(mesh('HorseBody')).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
    visuals.dispose();
    shadows.dispose();
    scene.dispose();
    engine.dispose();
  }
});
