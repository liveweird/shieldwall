import { readFile } from 'node:fs/promises';
import { Mesh, NullEngine, Scene } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { DogRig, DogStepCycle, dogRootPose } from '../../src/battlefield/dogRig.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

const DOG = {
  species: 'dog',
  profileId: 'dog-v1',
  body: animalProfile('dog-v1').body,
  entityId: 'rig-dog',
  visibility: 'visible',
  positionMeters: { x: 0, y: 0, z: 0 },
  facingRadians: 0,
  observedTick: 30,
  activity: 'roaming',
  speedMetersPerSecond: 2.1,
  gait: 'trot',
} satisfies AnimalContact;

const STANDING = { ...DOG, gait: 'stand', speedMetersPerSecond: 0 } as const;
const FEET = ['Paw.FL', 'Paw.FR', 'Paw.HL', 'Paw.HR'];
const FILES = ['bare-dog.glb', 'bare-dog-low.glb'];

describe('fitted dog rig', () => {
  it('plants the trotting diagonal and lifts its opposite before matching the bind pose at both distances', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const poses = [];
      for (const [detail, file] of FILES.entries()) {
        const bytes = await readFile(new URL(`../../public/assets/${file}`, import.meta.url));
        const container = await loadWarriorContainer(bytes, scene);
        const instance = container.instantiateModelsToScene((name) => `dog-${detail}-${name}`);
        try {
          const mesh = scene.getMeshByName(`dog-${detail}-DogBody`);
          expect(mesh).toBeInstanceOf(Mesh);
          expect(mesh?.skeleton).toBe(instance.skeletons[0]);
          const rig = DogRig.bind(instance.skeletons[0]);
          expect(rig).toBeDefined();
          const pawPositions = () =>
            FEET.map((name) =>
              scene
                .getTransformNodeByName(`dog-${detail}-${name}`)!
                .computeWorldMatrix(true)
                .getTranslation(),
            );
          const rest = pawPositions();
          const bob = 0.008;
          rig!.apply(DOG, 0.23, bob);
          const firstPose = pawPositions();
          for (const index of [0, 3]) {
            expect(firstPose[index].y + bob).toBeCloseTo(rest[index].y, 3);
          }
          for (const index of [1, 2]) {
            expect(firstPose[index].y + bob - rest[index].y).toBeGreaterThan(0.06);
          }
          rig!.apply(DOG, 0.73, bob);
          const secondPose = pawPositions();
          for (const index of [1, 2]) {
            expect(secondPose[index].y + bob).toBeCloseTo(rest[index].y, 3);
          }
          for (const index of [0, 3]) {
            expect(secondPose[index].y + bob - rest[index].y).toBeGreaterThan(0.06);
          }
          rig!.apply(DOG, 0.23, bob);
          expect(pawPositions()).toEqual(firstPose);
          rig!.apply(STANDING, 0, 0);
          expect(pawPositions()).toEqual(rest);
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

  it('keeps the standing paw in place through a walking acceleration and freezes when paused', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const bytes = await readFile(
        new URL('../../public/assets/bare-dog-low.glb', import.meta.url),
      );
      const container = await loadWarriorContainer(bytes, scene);
      const instance = container.instantiateModelsToScene((name) => `walk-${name}`);
      try {
        const rig = DogRig.bind(instance.skeletons[0])!;
        const steps = new DogStepCycle();
        const paw = scene.getTransformNodeByName('walk-Paw.FL')!;
        const standingY = paw.computeWorldMatrix(true).getTranslation().y;
        const samples = [];
        for (const [index, [z, speed]] of [
          [0, 0.42],
          [0.018, 0.54],
          [0.042, 0.72],
          [0.073, 0.93],
          [0.107, 1.05],
        ].entries()) {
          const contact = {
            ...DOG,
            gait: 'walk',
            speedMetersPerSecond: speed,
            positionMeters: { x: 0, y: 0, z },
            observedTick: DOG.observedTick + index,
          } as const;
          const phase = steps.sample(contact);
          const { offsetY: bob } = dogRootPose(contact, phase);
          rig.apply(contact, phase, bob);
          expect(steps.sample(contact)).toBe(phase);
          const point = paw.computeWorldMatrix(true).getTranslation();
          expect(point.y + bob).toBeCloseTo(standingY, 3);
          samples.push(point.z + z);
        }
        expect(Math.max(...samples) - Math.min(...samples)).toBeLessThan(0.003);
        expect(steps.sample(DOG)).toBe(0);
        expect(steps.sample(STANDING)).toBe(0);
      } finally {
        instance.dispose();
        container.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it.each(FILES)('folds %s near the ground without dragging paws below it', async (file) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const bytes = await readFile(new URL(`../../public/assets/${file}`, import.meta.url));
      const container = await loadWarriorContainer(bytes, scene);
      const instance = container.instantiateModelsToScene((name) => `down-${name}`);
      try {
        const mesh = scene.getMeshByName('down-DogBody') as Mesh;
        const down = { ...STANDING, activity: 'incapacitated' } as const;
        const { offsetY, roll } = dogRootPose(down, 0);
        const rig = DogRig.bind(instance.skeletons[0])!;
        rig.apply(down, 0, offsetY);
        for (const name of FEET) {
          const joint = scene.getTransformNodeByName(`down-${name}`)!;
          const point = joint.computeWorldMatrix(true).getTranslation();
          expect(point.y + offsetY).toBeGreaterThan(0.025);
          expect(point.y + offsetY).toBeLessThan(0.1);
        }
        mesh.skeleton!.prepare(true);
        const points = mesh.getPositionData(true, false)!;
        let lowest = Infinity;
        let highest = -Infinity;
        for (let index = 0; index < points.length; index += 3) {
          const y = points[index + 1] * Math.cos(roll) + points[index] * Math.sin(roll) + offsetY;
          lowest = Math.min(lowest, y);
          highest = Math.max(highest, y);
        }
        expect(lowest).toBeGreaterThan(-0.025);
        expect(lowest).toBeLessThan(0.05);
        expect(highest).toBeLessThan(0.52);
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
