import { readFile } from 'node:fs/promises';
import {
  DirectionalLight,
  FreeCamera,
  NullEngine,
  Scene,
  ShadowGenerator,
  Vector3,
} from '@babylonjs/core';
import { expect, it, vi } from 'vitest';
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

const fittedVehicles = [
  {
    profileId: 'cart-v1',
    meshTag: 'cart',
    asset: 'two-wheeled-cart',
    bodyMesh: 'CartBody',
    wheels: ['Wheel.L', 'Wheel.R'],
    floorHeight: 0.59,
    parkedTip: [0.36, 0.5, 2.55],
  },
  {
    profileId: 'carriage-v1',
    meshTag: 'carriage',
    asset: 'four-wheeled-carriage',
    bodyMesh: 'CarriageBody',
    wheels: ['Wheel.Front.L', 'Wheel.Front.R', 'Wheel.Rear.L', 'Wheel.Rear.R'],
    floorHeight: 0.8,
    parkedTip: [0.38, 0.72, 2.9],
  },
] as const;

it.each(fittedVehicles)(
  'preserves hitch fit, wheel travel and cargo when swapping $profileId detail',
  async (fit) => {
    const assetPaths = [`/assets/${fit.asset}-low.glb`, `/assets/${fit.asset}.glb`];
    const assetBytes = new Map(
      await Promise.all(
        assetPaths.map(
          async (path) =>
            [
              path,
              new Uint8Array(await readFile(new URL('../../public' + path, import.meta.url))),
            ] as const,
        ),
      ),
    );
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const light = new DirectionalLight('sun', new Vector3(-1, -2, 1), scene);
    const shadows = new ShadowGenerator(256, light);
    const camera = new FreeCamera('view', new Vector3(0, 3, 25), scene);
    const onArtChange = vi.fn();
    const visuals = new VehicleVisuals(scene, shadows, onArtChange);
    const vehicle: VehicleContact = {
      vehicleId: 'draft-vehicle',
      factionId: 'reed',
      profileId: fit.profileId,
      body: vehicleProfile(fit.profileId).body,
      positionMeters: { x: 0, y: 0, z: 0 },
      facingRadians: 0,
      speedMetersPerSecond: 0,
      status: 'intact',
      ownVehicleCondition: {
        integrityFraction: 1,
        cargoMassKilograms: 120,
        cargoConditionFraction: 1,
      },
      observedTick: 10,
      visibility: 'visible',
    };
    const horse: AnimalContact = {
      entityId: 'draft-horse',
      species: 'horse',
      profileId: 'horse-v1',
      body: animalProfile('horse-v1').body,
      positionMeters: { x: 0, y: 0.1, z: vehicle.body.hitchOffsetMeters },
      facingRadians: 0,
      activity: 'pulling',
      gait: 'stand',
      speedMetersPerSecond: 0,
      observedTick: 10,
      visibility: 'visible',
    };
    const harness: HarnessAssociation = {
      horseEntityId: horse.entityId,
      driverEntityId: 'draft-driver',
      vehicleId: vehicle.vehicleId,
      phase: 'harnessed',
    };
    const fitted = (detail: 'high' | 'low', name: string) =>
      scene.getMeshByName(`vehicle-draft-vehicle-${fit.meshTag}-${detail}-${name}`);
    const loadFitted = async (detail: 'high' | 'low') =>
      vi.waitFor(
        () => {
          camera.getViewMatrix(true);
          scene.onBeforeRenderObservable.notifyObservers(scene);
          expect(fitted(detail, fit.bodyMesh)).toBeTruthy();
        },
        { timeout: 5000 },
      );
    const bobMeters = 0.025;
    const fetchAsset = vi.fn(async (path: string) => {
      const bytes = assetBytes.get(path);
      return bytes ? new Response(bytes) : new Response(null, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchAsset);
    try {
      visuals.update([vehicle], [horse], [harness], () => bobMeters);
      const stockBed = scene.getMeshByName('vehicle-draft-vehicle-bed')!;
      expect(stockBed.isEnabled()).toBe(true);
      await loadFitted('low');
      expect(visuals.hasFittedCart(vehicle.vehicleId)).toBe(true);
      expect(stockBed.isEnabled()).toBe(false);

      const travel = 0.25;
      const moved = { ...vehicle, positionMeters: { x: 0, y: 0, z: travel } };
      const pulling = {
        ...horse,
        positionMeters: { ...horse.positionMeters, z: vehicle.body.hitchOffsetMeters + travel },
      };
      visuals.update([moved], [pulling], [harness], () => bobMeters);
      const lowWheels = fit.wheels.map((wheel) => fitted('low', wheel)!);
      for (const wheel of lowWheels)
        expect(wheel.rotation.x).toBeCloseTo(travel / vehicle.body.wheelRadiusMeters);
      camera.position.set(1, 2, 3);
      await loadFitted('high');
      expect(onArtChange).toHaveBeenCalledTimes(1);
      expect(fetchAsset.mock.calls.map(([path]) => path)).toEqual(assetPaths);
      const highWheels = fit.wheels.map((wheel) => fitted('high', wheel)!);
      for (const wheel of lowWheels) expect(wheel.isDisposed()).toBe(true);
      for (const wheel of highWheels) {
        expect(wheel.rotation.x).toBeCloseTo(travel / vehicle.body.wheelRadiusMeters);
        expect(wheel.isPickable).toBe(false);
        expect(shadows.getShadowMap()?.renderList).toContain(wheel);
      }
      expect(shadows.getShadowMap()?.renderList).not.toContain(stockBed);
      for (const [part, sign] of [
        ['Shaft.L', 1],
        ['Shaft.R', -1],
      ] as const) {
        const shaft = fitted('high', part)!;
        const tip = Vector3.TransformCoordinates(
          new Vector3(0, 0, 1),
          shaft.computeWorldMatrix(true),
        );
        expect(tip.x).toBeCloseTo(sign * 0.315);
        expect(tip.y).toBeCloseTo(pulling.positionMeters.y + 0.94 + bobMeters);
        expect(tip.z).toBeCloseTo(pulling.positionMeters.z + 0.015);
      }

      const bundles = scene.meshes.filter(({ name }) =>
        name.startsWith('vehicle-draft-vehicle-cargo-'),
      );
      expect(bundles).toHaveLength(2);
      expect(bundles.every((bundle) => bundle.isEnabled())).toBe(true);
      for (const bundle of bundles) {
        const { minimum } = bundle.getBoundingInfo().boundingBox;
        expect(bundle.position.y + minimum.y).toBeCloseTo(fit.floorHeight);
      }
      // Hide the horse while the vehicle remains visible. Both shafts must
      // return to their authored parked pose instead of tracking the hidden tug.
      visuals.update([moved], [{ ...pulling, visibility: 'last-seen' }], [harness]);
      for (const [part, sign] of [
        ['Shaft.L', 1],
        ['Shaft.R', -1],
      ] as const) {
        const shaft = fitted('high', part)!;
        const tip = Vector3.TransformCoordinates(
          new Vector3(0, 0, 1),
          shaft.computeWorldMatrix(true),
        );
        expect(tip.x).toBeCloseTo(sign * fit.parkedTip[0]);
        expect(tip.y).toBeCloseTo(fit.parkedTip[1]);
        expect(tip.z).toBeCloseTo(fit.parkedTip[2] + travel);
      }
      visuals.update([{ ...moved, status: 'destroyed' }], [pulling], [harness]);
      for (const wheel of highWheels) expect(wheel.visibility).toBeCloseTo(0.58);
      expect(bundles.every((bundle) => bundle.isEnabled())).toBe(true);
      visuals.update([
        {
          ...moved,
          ownVehicleCondition: { ...vehicle.ownVehicleCondition!, cargoMassKilograms: 0 },
        },
      ]);
      expect(bundles.every((bundle) => !bundle.isEnabled())).toBe(true);
      visuals.update([{ ...moved, visibility: 'last-seen' }]);
      expect(visuals.hasFittedCart(vehicle.vehicleId)).toBe(false);
      for (const wheel of highWheels) {
        expect(wheel.isDisposed()).toBe(true);
        expect(shadows.getShadowMap()?.renderList).not.toContain(wheel);
      }
      expect(scene.getMeshByName('vehicle-last-seen-ring-draft-vehicle')).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
      visuals.dispose();
      shadows.dispose();
      scene.dispose();
      engine.dispose();
    }
  },
);
