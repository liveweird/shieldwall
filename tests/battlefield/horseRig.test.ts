import { readFile } from 'node:fs/promises';
import { Mesh, NullEngine, Scene } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import {
  ANIMAL_LOW_POSE_DROP_FRACTION,
  animalProfile,
} from '../../packages/simulation/src/animalProfiles.js';
import { HorseRig, HorseStepCycle } from '../../src/battlefield/horseRig.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

const HORSE = {
  species: 'horse',
  profileId: 'horse-v1',
  body: animalProfile('horse-v1').body,
  entityId: 'rig-horse',
  visibility: 'visible',
  positionMeters: { x: 0, y: 0, z: 0 },
  facingRadians: 0,
  observedTick: 30,
  activity: 'ridden',
  speedMetersPerSecond: 4,
  gait: 'trot',
} satisfies AnimalContact;

describe('fitted horse rig', () => {
  it('plants the trotting diagonal and lifts its opposite before returning both detail levels to rest', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const poses = [];
      for (const [detail, file] of [
        ['high', 'bare-horse.glb'],
        ['low', 'bare-horse-low.glb'],
      ]) {
        const bytes = await readFile(new URL(`../../public/assets/${file}`, import.meta.url));
        const container = await loadWarriorContainer(bytes, scene);
        const instance = container.instantiateModelsToScene((name) => `${detail}-${name}`);
        try {
          const mesh = scene.getMeshByName(`${detail}-HorseBody`);
          expect(mesh).toBeInstanceOf(Mesh);
          const skeleton = mesh!.skeleton!;
          expect(skeleton).toBe(instance.skeletons[0]);
          const rig = HorseRig.bind(skeleton)!;
          expect(rig).toBeDefined();
          const jointPosition = (name: string) => {
            const node = scene.getTransformNodeByName(`${detail}-${name}`)!;
            return node.computeWorldMatrix(true).getTranslation();
          };
          const names = ['Hoof.FL', 'Hoof.FR', 'Hoof.HL', 'Hoof.HR'];
          const rest = names.map(jointPosition);
          const bob = 0.015;
          rig.apply(HORSE, 0.16, bob);
          const firstPose = names.map(jointPosition);
          for (const index of [0, 3]) {
            expect(Math.abs(firstPose[index].y + bob - rest[index].y)).toBeLessThan(0.035);
          }
          for (const index of [1, 2]) {
            expect(firstPose[index].y + bob - rest[index].y).toBeGreaterThan(0.07);
          }
          rig.apply(HORSE, 0.66, bob);
          const secondPose = names.map(jointPosition);
          for (const index of [0, 3]) {
            expect(secondPose[index].y + bob - rest[index].y).toBeGreaterThan(0.07);
          }
          rig.apply(HORSE, 0.16, bob);
          expect(names.map(jointPosition)).toEqual(firstPose);
          rig.apply({ ...HORSE, gait: 'stand', speedMetersPerSecond: 0 }, 0, 0);
          expect(names.map(jointPosition)).toEqual(rest);
          poses.push([rest, firstPose, secondPose]);
        } finally {
          instance.dispose();
          container.dispose();
        }
      }
      expect(poses[0]).toEqual(poses[1]);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('keeps the standing hoof in place as the fitted horse accelerates on level ground', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const bytes = await readFile(
        new URL('../../public/assets/bare-horse-low.glb', import.meta.url),
      );
      const container = await loadWarriorContainer(bytes, scene);
      const instance = container.instantiateModelsToScene((name) => `walk-${name}`);
      try {
        const rig = HorseRig.bind(instance.skeletons[0])!;
        const steps = new HorseStepCycle();
        const hoof = scene.getTransformNodeByName('walk-Hoof.FL')!;
        const frontZ = [];
        for (const [index, [z, speed]] of [
          [0, 0.9],
          [0.04, 1.2],
          [0.09, 1.5],
          [0.15, 1.8],
          [0.22, 2.1],
        ].entries()) {
          const sample = {
            ...HORSE,
            gait: 'walk',
            speedMetersPerSecond: speed,
            positionMeters: { x: 0, y: 0, z },
            observedTick: HORSE.observedTick + index,
          } as const;
          const phase = steps.sample(sample);
          const bob = 0.025 * Math.abs(Math.sin(index));
          rig.apply(sample, phase, bob);
          const point = hoof.computeWorldMatrix(true).getTranslation();
          frontZ.push(point.z + z);
          expect(point.y + bob).toBeCloseTo(0.16, 3);
          expect(steps.sample(sample)).toBe(phase);
        }
        expect(Math.max(...frontZ) - Math.min(...frontZ)).toBeLessThan(0.005);
        const rested = {
          ...HORSE,
          activity: 'incapacitated',
          gait: 'stand',
          speedMetersPerSecond: 0,
          observedTick: HORSE.observedTick + 5,
        } as const;
        const drop = HORSE.body.withersHeightMeters * ANIMAL_LOW_POSE_DROP_FRACTION;
        rig.apply(rested, steps.sample(rested), -drop);
        expect(hoof.computeWorldMatrix(true).getTranslation().y - drop).toBeLessThan(0.24);
        expect(
          Math.abs(scene.getTransformNodeByName('walk-Lower.FL')!.rotationQuaternion!.w),
        ).toBeLessThan(0.8);
        const mesh = scene.getMeshByName('walk-HorseBody')!;
        mesh.skeleton!.prepare(true);
        const points = mesh.getPositionData(true, false)!;
        let lowest = Infinity;
        let highest = -Infinity;
        for (let index = 0; index < points.length; index += 3) {
          const height = points[index + 1] * Math.cos(0.1) + points[index] * Math.sin(0.1) - drop;
          lowest = Math.min(lowest, height);
          highest = Math.max(highest, height);
        }
        expect(lowest).toBeGreaterThan(-0.02);
        expect(lowest).toBeLessThan(0.04);
        expect(highest).toBeLessThan(1.2);
      } finally {
        instance.dispose();
        container.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
