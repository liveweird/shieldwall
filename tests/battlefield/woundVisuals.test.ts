import { readFile } from 'node:fs/promises';
import {
  Bone,
  Mesh,
  NullEngine,
  Quaternion,
  Scene,
  Skeleton,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { expect, it } from 'vitest';
import type { CharacterCondition, MeleeState, Wound } from '../../packages/contracts/src/index.js';
import { woundBleedingRate } from '../../packages/simulation/src/combatDamage.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';
import { WoundVisuals } from '../../src/battlefield/woundVisuals.js';

const READY: MeleeState = { phase: 'ready', phaseStartedTick: 0 };

function condition(...wounds: Wound[]): CharacterCondition {
  return { stamina: 1, wounds };
}

async function withScene(test: (scene: Scene, visuals: WoundVisuals) => void | Promise<void>) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const visuals = new WoundVisuals(scene);
  try {
    await test(scene, visuals);
  } finally {
    visuals.dispose();
    scene.dispose();
    engine.dispose();
  }
}

it('aggregates wet marks by joint and uses the existing cut and puncture rates', async () => {
  await withScene((scene, visuals) => {
    const skeleton = new Skeleton('test-rig', 'test-rig', scene);
    const joint = new TransformNode('UpperArm.L', scene);
    new Bone(joint.name, skeleton).linkTransformNode(joint);
    const binding = visuals.bind('reed-wall-2', skeleton);
    const cut = { woundId: 'cut', region: 'left-arm', kind: 'cut', severity: 0.28 } as const;
    const puncture = { ...cut, woundId: 'puncture', kind: 'puncture', severity: 0.83 } as const;
    const blunt = { ...cut, woundId: 'blunt', region: 'right-leg', kind: 'blunt' } as const;
    const burn = { ...cut, woundId: 'burn', region: 'head', kind: 'burn' } as const;
    expect(woundBleedingRate(cut)).toBe(cut.severity * 0.00009);
    expect(woundBleedingRate(puncture)).toBe(puncture.severity * 0.000065);
    expect(woundBleedingRate(blunt)).toBe(0);
    expect(woundBleedingRate(burn)).toBe(0);

    binding.update(condition(cut, blunt, burn), READY);
    const mark = scene.getMeshByName('wound-mark-reed-wall-2-left-arm')!;
    expect(mark.parent).toBe(joint);
    expect(mark.isEnabled() && !mark.isPickable && !mark.checkCollisions).toBe(true);
    expect(scene.getMeshByName('wound-mark-reed-wall-2-right-leg')).toBeNull();
    expect(scene.getMeshByName('wound-mark-reed-wall-2-head')).toBeNull();
    const faint = { visibility: mark.visibility, width: mark.scaling.x };

    binding.update(condition(cut, puncture, blunt), READY);
    const heavy = { visibility: mark.visibility, width: mark.scaling.x };
    expect(heavy.visibility).toBeGreaterThan(faint.visibility);
    expect(heavy.width).toBeGreaterThan(faint.width);
    expect(scene.meshes.filter(({ name }) => name.startsWith('wound-mark-reed-wall-2-'))).toEqual([
      mark,
    ]);

    binding.update(condition(cut, puncture, blunt), READY);
    expect(mark.visibility).toBe(heavy.visibility);
    binding.update(condition(cut, puncture), undefined);
    expect(mark.material?.name).toBe('wound-mark-dry');
    expect(mark.visibility).toBeLessThan(heavy.visibility);
    binding.update({ ...condition(cut, puncture), incapacitated: true }, READY);
    expect(mark.material?.name).toBe('wound-mark-dry');

    binding.update(undefined, undefined);
    expect(mark.isEnabled()).toBe(false);
    binding.update(condition(cut), READY);
    expect(mark.isEnabled()).toBe(true);
    expect(mark.visibility).toBe(faint.visibility);
    binding.dispose();
    expect(mark.isDisposed()).toBe(true);
    binding.update(condition(cut), READY);
    expect(scene.getMeshByName('wound-mark-reed-wall-2-left-arm')).toBeNull();
  });
});

it('reattaches the same region to both fitted Green Pike rigs and disposes each skin independently', async () => {
  await withScene(async (scene, visuals) => {
    const injured = condition({ woundId: 'cut', region: 'left-arm', kind: 'cut', severity: 0.28 });
    const geometry = (scene.getMeshByName('wound-mark-stencil')! as Mesh).geometry;
    for (const [detail, file] of ['green-pike.glb', 'green-pike-low.glb'].entries()) {
      const bytes = await readFile(new URL(`../../public/assets/${file}`, import.meta.url));
      const container = await loadWarriorContainer(bytes, scene);
      const instance = container.instantiateModelsToScene((name) => `green-${detail}-${name}`);
      try {
        const body = container.meshes.filter(
          (mesh) =>
            mesh.getTotalVertices() > 0 && (mesh.name === 'Body' || mesh.parent?.name === 'Body'),
        );
        const binding = visuals.bind('reed-wall-2', instance.skeletons[0], {
          skeleton: container.skeletons[0],
          body,
        });
        binding.update(injured, READY);
        const mark = scene.getMeshByName('wound-mark-reed-wall-2-left-arm') as Mesh;
        const joint = scene.getTransformNodeByName(`green-${detail}-UpperArm.L`)!;
        expect(mark.parent).toBe(joint);
        expect(mark.geometry).toBe(geometry);
        expect(mark.position.z).toBeGreaterThan(0.12);
        expect(mark.position.z).toBeLessThan(0.15);
        const standing = mark.computeWorldMatrix(true).getTranslation();
        joint.rotationQuaternion = Quaternion.RotationAxis(Vector3.Forward(), (2 * Math.PI) / 5);
        joint.computeWorldMatrix(true);
        const posed = mark.computeWorldMatrix(true).getTranslation();
        expect(Vector3.Distance(standing, posed)).toBeGreaterThan(0.04);
        expect(Vector3.Distance(posed, joint.getAbsolutePosition())).toBeLessThan(0.21);
        binding.dispose();
        expect(scene.getMeshByName('wound-mark-reed-wall-2-left-arm')).toBeNull();
      } finally {
        instance.dispose();
        container.dispose();
      }
    }
  });
});
