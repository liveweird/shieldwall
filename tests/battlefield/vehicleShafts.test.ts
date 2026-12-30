import { DirectionalLight, NullEngine, Scene, ShadowGenerator, Vector3 } from '@babylonjs/core';
import { expect, it } from 'vitest';
import type {
  AnimalContact,
  HarnessAssociation,
  VehicleContact,
} from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { vehicleProfile } from '../../packages/simulation/src/vehicleProfiles.js';
import { VehicleVisuals } from '../../src/battlefield/vehicleVisuals.js';

it.each(['cart-v1', 'carriage-v1'] as const)(
  'fits both %s shafts to the visible horse through a turn, grade and release',
  (profileId) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const light = new DirectionalLight('sun', new Vector3(-1, -2, 1), scene);
    const shadows = new ShadowGenerator(256, light);
    const visuals = new VehicleVisuals(scene, shadows);
    const body = vehicleProfile(profileId).body;
    const horse: AnimalContact = {
      entityId: 'draft-horse',
      species: 'horse',
      profileId: 'horse-v1',
      body: animalProfile('horse-v1').body,
      positionMeters: { x: 7, y: 0.62, z: 8 },
      facingRadians: 0.8,
      activity: 'pulling',
      gait: 'walk',
      speedMetersPerSecond: 1.2,
      observedTick: 10,
      visibility: 'visible',
    };
    const cos = Math.cos(horse.facingRadians);
    const sin = Math.sin(horse.facingRadians);
    const { x, y, z } = horse.positionMeters;
    const vehicle: VehicleContact = {
      vehicleId: 'draft-vehicle',
      factionId: 'reed',
      profileId,
      body,
      positionMeters: {
        x: x - sin * body.hitchOffsetMeters - 0.3 * cos,
        y: 0.26,
        z: z - cos * body.hitchOffsetMeters + 0.3 * sin,
      },
      facingRadians: horse.facingRadians + 0.037,
      speedMetersPerSecond: 1.2,
      status: 'intact',
      observedTick: 10,
      visibility: 'visible',
    };
    const harness: HarnessAssociation = {
      horseEntityId: horse.entityId,
      driverEntityId: 'draft-driver',
      vehicleId: vehicle.vehicleId,
      phase: 'harnessed',
    };
    const tip = (side: number) =>
      Vector3.TransformCoordinates(
        new Vector3(0, 0, 0.5),
        scene.getMeshByName(`vehicle-draft-vehicle-shaft-${side}`)!.computeWorldMatrix(true),
      );
    try {
      visuals.update([vehicle], [horse], [{ ...harness, phase: 'harnessing' }]);
      const parked = [-1, 1].map(tip);
      const bed = scene.getMeshByName('vehicle-draft-vehicle-bed')!;
      for (const side of [-1, 1]) {
        const shaft = scene.getMeshByName('vehicle-draft-vehicle-shaft-' + side)!;
        expect(shaft.position.y).toBeCloseTo(bed.position.y - 0.08);
      }
      const meshCount = scene.meshes.length;
      const bob = 0.022;
      visuals.update([vehicle], [horse], [harness], () => bob);
      for (const side of [-1, 1]) {
        const tugLoop = new Vector3(
          x + side * 0.315 * cos + 0.015 * sin,
          y + 0.94 + bob,
          z - side * 0.315 * sin + 0.015 * cos,
        );
        expect(Vector3.Distance(tip(side), tugLoop)).toBeLessThan(0.00001);
      }
      const innerBend = scene.getMeshByName('vehicle-draft-vehicle-shaft-rear-1')!;
      expect(innerBend.isEnabled()).toBe(true);
      expect(scene.getMeshByName('vehicle-draft-vehicle-shaft-rear--1')!.isEnabled()).toBe(false);
      expect(scene.meshes).toHaveLength(meshCount);

      for (const phase of ['unharnessing', 'awaiting-landing'] as const) {
        visuals.update([vehicle], [horse], [{ ...harness, phase }]);
        expect(innerBend.isEnabled()).toBe(phase === 'unharnessing');
      }
      expect(tip(-1).equalsWithEpsilon(parked[0])).toBe(true);
      expect(tip(1).equalsWithEpsilon(parked[1])).toBe(true);

      for (const separated of [
        { ...horse, visibility: 'last-seen' as const },
        { ...horse, positionMeters: { x, y, z: z + 6 } },
      ]) {
        visuals.update([vehicle], [separated], [harness]);
        expect(tip(1).equalsWithEpsilon(parked[1])).toBe(true);
        expect(innerBend.isEnabled()).toBe(false);
      }
      expect(scene.meshes).toHaveLength(meshCount);
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  },
);
