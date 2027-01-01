import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Mesh, NullEngine, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type {
  AnimalContact,
  HarnessAssociation,
  VehicleContact,
} from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { vehicleProfile } from '../../packages/simulation/src/vehicleProfiles.js';
import {
  CART_REIN_SIDES,
  applyHillDriverMantle,
  cartDriverPosition,
  cartReinPath,
  visibleCartDrivers,
} from '../../src/battlefield/cartDriver.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

const { validateBytes } = createRequire(import.meta.url)('gltf-validator') as {
  validateBytes(bytes: Uint8Array): Promise<{
    issues: {
      numErrors: number;
      numWarnings: number;
      messages: { severity: number; message: string; pointer?: string }[];
    };
    info: { totalTriangleCount: number };
  }>;
};
const fittedDrivers = ['cart-driver', 'cart-driver-low'] as const;

it.each(fittedDrivers)('dyes the Hill mantle without changing the Reed %s', async (asset) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const bytes = await readFile(new URL(`../../public/assets/${asset}.glb`, import.meta.url));
    const container = await loadWarriorContainer(bytes, scene);
    const driver = (side: string) => {
      const instance = container.instantiateModelsToScene((name) => side + '-' + name, false);
      return instance.rootNodes
        .flatMap((node) => [node, ...node.getDescendants()])
        .find((node): node is Mesh => node instanceof Mesh && node.name.endsWith('-Body'))!;
    };
    const reed = driver('reed');
    const hill = driver('hill');
    const original = reed.geometry!;
    expect(hill.geometry).toBe(original);
    applyHillDriverMantle(hill);
    expect(reed.geometry).toBe(original);
    expect(hill.geometry).not.toBe(original);
    const colors = hill.getVerticesData('color')!;
    const stride = hill.getVertexBuffer('color')!.getSize();
    let red = 0;
    for (let i = 0; i < colors.length; i += stride) if (colors[i] > 4 * colors[i + 1]) red++;
    expect(red).toBeGreaterThan(hill.getTotalVertices() * 0.05);
    expect(red).toBeLessThan(hill.getTotalVertices() * 0.75);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it.each(fittedDrivers)('validates the fitted %s GLB and its triangle budget', async (asset) => {
  const bytes = await readFile(new URL(`../../public/assets/${asset}.glb`, import.meta.url));
  const { issues, info } = await validateBytes(bytes);
  const importantIssues = issues.messages.filter(({ severity }) => severity <= 1).slice(0, 8);
  expect(issues.numErrors + issues.numWarnings, JSON.stringify(importantIssues)).toBe(0);
  expect(info.totalTriangleCount).toBeGreaterThan(0);
  if (asset === 'cart-driver-low') expect(info.totalTriangleCount).toBeLessThanOrEqual(4500);
});

const fittedVehicles = [
  { profileId: 'cart-v1', footboardY: 0.49, footboardZ: [0.88, 1.12], gripY: [1.19, 1.34] },
  { profileId: 'carriage-v1', footboardY: 0.79, footboardZ: [1.14, 1.4], gripY: [1.49, 1.64] },
] as const;

describe.each(fittedVehicles)(
  '$profileId driver pose',
  ({ profileId, footboardY, footboardZ, gripY }) => {
    it.each(fittedDrivers)(
      'keeps the fitted %s soles and rein grips aligned through the seated idle',
      async (asset) => {
        const engine = new NullEngine();
        const scene = new Scene(engine);
        scene.useRightHandedSystem = true;
        try {
          const bytes = await readFile(
            new URL(`../../public/assets/${asset}.glb`, import.meta.url),
          );
          const container = await loadWarriorContainer(bytes, scene);
          const instance = container.instantiateModelsToScene((name) => `driver-${name}`, false);
          const seat = new TransformNode('cart-seat', scene);
          seat.position.copyFrom(
            cartDriverPosition({
              profileId,
              positionMeters: { x: 0, y: 0, z: 0 },
              facingRadians: 0,
            }),
          );
          for (const root of instance.rootNodes) root.parent = seat;
          try {
            const body = seat
              .getChildMeshes()
              .find((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() > 0);
            expect(body?.material?.name).toBe('CartDriver');
            const rig = new WarriorRig(instance.animationGroups, 'driver-', 'cart-driver');
            const point = Vector3.Zero();
            for (const progress of [0, 0.5]) {
              rig.apply('Idle', progress, 1, undefined, false, false, 0, false, true);
              body!.skeleton?.prepare(true);
              const positions = body!.getPositionData(true)!;
              const world = body!.computeWorldMatrix(true);
              for (const side of CART_REIN_SIDES) {
                const sign = side === 'L' ? -1 : 1;
                let lowest = Infinity;
                let contacts = 0;
                for (let offset = 0; offset < positions.length; offset += 3) {
                  Vector3.FromArrayToRef(positions, offset, point);
                  Vector3.TransformCoordinatesToRef(point, world, point);
                  if (point.x * sign <= 0.05) continue;
                  lowest = Math.min(lowest, point.y);
                  if (
                    Math.abs(point.y - footboardY) < 0.028 &&
                    point.z > footboardZ[0] &&
                    point.z < footboardZ[1]
                  )
                    contacts++;
                }
                expect(Math.abs(lowest - footboardY), `${side} boot clearance`).toBeLessThan(0.028);
                expect(contacts, `${side} boot points on the footboard`).toBeGreaterThan(2);
                const grip = rig.cartReinGrip(side)!;
                const hand = scene.getTransformNodeByName(`driver-Hand.${side}`)!;
                expect(grip.equalsWithEpsilon(hand.computeWorldMatrix(true).getTranslation())).toBe(
                  true,
                );
                expect(grip.y).toBeGreaterThan(gripY[0]);
                expect(grip.y).toBeLessThan(gripY[1]);
                expect(grip.z).toBeGreaterThan(footboardZ[0]);
                expect(grip.x * sign).toBeGreaterThan(0.14);
              }
            }
            const midIdleHead = rig.capture().rotations.get('Head')!;
            rig.apply('Idle', 0, 1, undefined, false, false, 0, false, true);
            const startIdleHead = rig.capture().rotations.get('Head')!;
            expect(midIdleHead.equalsWithEpsilon(startIdleHead)).toBe(false);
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
  },
);

it.each(['cart-v1', 'carriage-v1'] as const)(
  'derives driver and rein visibility from the observed %s fit and hitch phase',
  (profileId) => {
    const { body } = vehicleProfile(profileId);
    const horse: AnimalContact = {
      entityId: 'draft-horse',
      species: 'horse',
      profileId: 'horse-v1',
      body: animalProfile('horse-v1').body,
      positionMeters: { x: 5 + body.hitchOffsetMeters, y: 0.5, z: 8 },
      facingRadians: Math.PI / 2,
      activity: 'pulling',
      gait: 'walk',
      speedMetersPerSecond: 1.2,
      observedTick: 10,
      visibility: 'visible',
    };
    const cart: VehicleContact = {
      vehicleId: 'vehicle',
      factionId: 'reed',
      profileId,
      body,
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
    const fitted = (id: string) => id === cart.vehicleId;
    const driver = visibleCartDrivers(observation, fitted).get('driver');
    expect(driver).toEqual({ vehicle: cart, horse });
    const grip = new Vector3(6, 1.7, 8.22);
    const path = cartReinPath(horse, 0.01, 'L', grip);
    expect(
      path[0].equalsWithEpsilon(new Vector3(horse.positionMeters.x - 0.084, 1.82, 8.132)),
    ).toBe(true);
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
    expect(
      visibleCartDrivers(
        { ...observation, vehicleContacts: [{ ...cart, status: 'destroyed' }] },
        fitted,
      ).size,
    ).toBe(0);
  },
);
