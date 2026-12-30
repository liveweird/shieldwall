import { readFile } from 'node:fs/promises';
import { NullEngine, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import { expect, it } from 'vitest';
import type {
  AnimalContact,
  HarnessAssociation,
  VehicleContact,
} from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { vehicleProfile } from '../../packages/simulation/src/vehicleProfiles.js';
import {
  CART_DRIVER_ROOT_Y,
  CART_DRIVER_ROOT_Z,
  CART_REIN_SIDES,
  cartReinPath,
  visibleCartDrivers,
} from '../../src/battlefield/cartDriver.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

it.each(['warrior-reed-high', 'warrior-reed-low', 'warrior-hill-high'] as const)(
  'supports the %s driver’s boots on the new cart board',
  async (asset) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const bytes = await readFile(new URL(`../../public/assets/${asset}.glb`, import.meta.url));
      const container = await loadWarriorContainer(bytes, scene);
      const instance = container.instantiateModelsToScene((name) => `driver-${name}`, false);
      const seat = new TransformNode('cart-seat', scene);
      seat.position.set(0, CART_DRIVER_ROOT_Y, CART_DRIVER_ROOT_Z);
      for (const root of instance.rootNodes) root.parent = seat;
      try {
        const rig = new WarriorRig(instance.animationGroups, 'driver-');
        for (const [clip, progress] of [
          ['Idle', 0],
          ['GuardMarch', 0.6],
        ] as const) {
          rig.apply(clip, progress, 1, undefined, true, false, 0, false, true);
          for (const side of CART_REIN_SIDES) {
            const foot = scene.getTransformNodeByName(`driver-Foot.${side}`)!;
            const ball = Vector3.TransformCoordinates(
              new Vector3(side === 'L' ? -0.037 : 0.037, -0.079, 0.133),
              foot.computeWorldMatrix(true),
            );
            expect(Math.abs(ball.y - 0.49)).toBeLessThan(0.012);
            expect(ball.z).toBeGreaterThan(0.88);
            expect(ball.z).toBeLessThan(1.12);
            const grip = rig.cartReinGrip(side)!;
            const hand = scene.getTransformNodeByName(`driver-Hand.${side}`)!;
            expect(Vector3.Distance(grip, hand.getAbsolutePosition())).toBeLessThan(0.04);
            expect(grip.y).toBeGreaterThan(1.19);
            expect(grip.y).toBeLessThan(1.34);
            expect(grip.z).toBeGreaterThan(0.92);
            expect(grip.x * (side === 'L' ? -1 : 1)).toBeGreaterThan(0.19);
          }
        }
        const seated = rig.capture();
        rig.apply('Idle', 0);
        expect(rig.capture().rotations.get('LowerLeg.L')).not.toEqual(
          seated.rotations.get('LowerLeg.L'),
        );
      } finally {
        instance.dispose();
        container.dispose();
        seat.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it('derives bench and rein visibility from the observed fitted cart and hitch phase', () => {
  const horse: AnimalContact = {
    entityId: 'draft-horse',
    species: 'horse',
    profileId: 'horse-v1',
    body: animalProfile('horse-v1').body,
    positionMeters: { x: 7.6, y: 0.5, z: 8 },
    facingRadians: Math.PI / 2,
    activity: 'pulling',
    gait: 'walk',
    speedMetersPerSecond: 1.2,
    observedTick: 10,
    visibility: 'visible',
  };
  const cart: VehicleContact = {
    vehicleId: 'cart',
    factionId: 'reed',
    profileId: 'cart-v1',
    body: vehicleProfile('cart-v1').body,
    positionMeters: { x: 5, y: 0.5, z: 8 },
    facingRadians: Math.PI / 2,
    speedMetersPerSecond: 1.2,
    status: 'intact',
    observedTick: 10,
    visibility: 'visible',
  };
  const hitch: HarnessAssociation = {
    horseEntityId: horse.entityId,
    driverEntityId: 'driver',
    vehicleId: cart.vehicleId,
    phase: 'harnessed',
  };
  const observation = {
    vehicleContacts: [cart],
    animalContacts: [horse],
    harnesses: [hitch],
  };
  expect(visibleCartDrivers(observation, () => false).size).toBe(0);
  const fitted = (id: string) => id === 'cart';
  const driver = visibleCartDrivers(observation, fitted).get('driver');
  expect(driver).toEqual({ vehicle: cart, horse });
  const grip = new Vector3(6, 1.7, 8.22);
  const path = cartReinPath(horse, 0.01, 'L', grip);
  expect(path[0].equalsWithEpsilon(new Vector3(7.516, 1.82, 8.132))).toBe(true);
  expect(path.at(-1)).toEqual(grip);
  expect(
    visibleCartDrivers(
      { ...observation, animalContacts: [{ ...horse, visibility: 'last-seen' }] },
      fitted,
    ).get('driver'),
  ).toEqual({ vehicle: cart });
  expect(
    visibleCartDrivers(
      { ...observation, harnesses: [{ ...hitch, phase: 'awaiting-landing' }] },
      fitted,
    ).size,
  ).toBe(0);
  expect(
    visibleCartDrivers(
      { ...observation, vehicleContacts: [{ ...cart, visibility: 'last-seen' }] },
      fitted,
    ).size,
  ).toBe(0);
});
