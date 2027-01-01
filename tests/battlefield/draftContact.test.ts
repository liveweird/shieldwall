import { readFile } from 'node:fs/promises';
import {
  DirectionalLight,
  FreeCamera,
  NullEngine,
  Scene,
  ShadowGenerator,
  Vector3,
  type TransformNode,
} from '@babylonjs/core';
import { beforeAll, expect, it, vi } from 'vitest';
import type { CommandOrder, Scenario } from '../../packages/contracts/src/index.js';
import {
  createDraftScenario,
  DRAFT_DRIVER_ID,
  DRAFT_GROUP_ID,
  DRAFT_HORSE_ID,
  DRAFT_VEHICLE_ID,
} from '../../packages/simulation/src/draftScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { AnimalVisuals } from '../../src/battlefield/animalVisuals.js';
import { VehicleVisuals } from '../../src/battlefield/vehicleVisuals.js';

const battleId = 'draft-contact';
const hoofNames = ['Hoof.FL', 'Hoof.FR', 'Hoof.HL', 'Hoof.HR'] as const;

beforeAll(initializeRapier);

function issue(session: BattleSession, order: CommandOrder, commandId: string): void {
  const group = session
    .observe('reed')
    .ownGroups.find(({ groupId }) => groupId === DRAFT_GROUP_ID)!;
  expect(
    session.submit('reed', {
      schemaVersion: 1,
      battleId,
      issuerFactionId: 'reed',
      commandId,
      groupId: group.groupId,
      groupRevision: group.revision,
      order,
    }).status,
  ).toBe('accepted');
}

function renderDraft(scenario: Scenario, detail: 'high' | 'low', horseAssetGate?: Promise<void>) {
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const light = new DirectionalLight('sun', new Vector3(-1, -2, 1), scene);
  const shadows = new ShadowGenerator(256, light);
  const camera = new FreeCamera('view', new Vector3(0, detail === 'high' ? 4 : 40, 9), scene);
  const tackRoles = new Map([[DRAFT_HORSE_ID, 'draft' as const]]);
  let verticalRefreshes = 0;
  const animals = new AnimalVisuals(
    scene,
    shadows,
    (_, verticalOffsetChanged) => {
      if (verticalOffsetChanged) {
        queueMicrotask(() => {
          verticalRefreshes++;
          update();
        });
      }
    },
    undefined,
    (x, z) => terrain.sample({ x, z })?.heightMeters,
  );
  const vehicles = new VehicleVisuals(scene, shadows);
  vi.stubGlobal('fetch', async (path: string) => {
    if (path.startsWith('/assets/bare-horse')) await horseAssetGate;
    const bytes = await readFile(new URL('../../public' + path, import.meta.url));
    return new Response(new Uint8Array(bytes));
  });

  function update() {
    const { animalContacts, harnesses, vehicleContacts } = session.observe('reed');
    const telemetry = animals.update(animalContacts!, tackRoles);
    vehicles.update(vehicleContacts!, animalContacts, harnesses, (id) =>
      animals.horseBobMeters(id),
    );
    return {
      horse: animalContacts!.find(({ entityId }) => entityId === DRAFT_HORSE_ID)!,
      phase: telemetry.first!.gaitPhase,
    };
  }

  return {
    session,
    scene,
    terrain,
    animals,
    vehicles,
    update,
    verticalRefreshes: () => verticalRefreshes,
    frame: () => {
      camera.getViewMatrix(true);
      scene.onBeforeRenderObservable.notifyObservers(scene);
    },
    dispose: () => {
      vi.unstubAllGlobals();
      vehicles.dispose();
      animals.dispose();
      shadows.dispose();
      scene.dispose();
      engine.dispose();
      session.dispose();
    },
  };
}

function harness(session: BattleSession): void {
  issue(
    session,
    {
      kind: 'harness',
      driverEntityId: DRAFT_DRIVER_ID,
      horseEntityId: DRAFT_HORSE_ID,
      vehicleId: DRAFT_VEHICLE_ID,
    },
    'harness',
  );
  session.advanceTicks(61);
  expect(session.observe('reed').harnesses?.[0]?.phase).toBe('harnessed');
}

function shaftGap(scene: Scene, horseRoot: TransformNode, vehicle: string, detail: string): number {
  const horseMatrix = horseRoot.computeWorldMatrix(true);
  return Math.max(
    ...['L', 'R'].map((side) => {
      const shaft = scene.getMeshByName(
        `vehicle-${DRAFT_VEHICLE_ID}-${vehicle}-${detail}-Shaft.${side}`,
      )!;
      const tip = Vector3.TransformCoordinates(
        new Vector3(0, 0, 1),
        shaft.computeWorldMatrix(true),
      );
      const tug = Vector3.TransformCoordinates(
        new Vector3(side === 'L' ? 0.315 : -0.315, 0.94, 0.015),
        horseMatrix,
      );
      return Vector3.Distance(tip, tug);
    }),
  );
}

it.each([
  ['cart-v1', 'cart', 'high'],
  ['cart-v1', 'cart', 'low'],
  ['carriage-v1', 'carriage', 'high'],
  ['carriage-v1', 'carriage', 'low'],
] as const)(
  'grounds %s hooves and aligns both shafts on the muddy grade (%s %s)',
  async (profile, tag, detail) => {
    const scenario = createDraftScenario(profile, true, 'grade');
    const { scene, terrain, session, animals, vehicles, update, frame, dispose } = renderDraft(
      scenario,
      detail,
    );

    try {
      update();
      const horseRoot = scene.getTransformNodeByName(`animal-${DRAFT_HORSE_ID}`)!;
      await vi.waitFor(
        () => {
          frame();
          expect(animals.telemetry()).toMatchObject({ horseDetail: detail, draftHarness: detail });
          expect(vehicles.hasFittedCart(DRAFT_VEHICLE_ID)).toBe(true);
        },
        { timeout: 5000 },
      );
      const hooves = hoofNames.map((name) =>
        scene.getTransformNodeByName(`horse-${DRAFT_HORSE_ID}-${detail}-${name}`)!,
      );
      const soleOffsets = hooves.map(
        (hoof) => new Vector3(0, -hoof.computeWorldMatrix(true).getTranslation().y, 0),
      );

      harness(session);
      issue(session, { kind: 'move', destinationMeters: { x: 5, z: -11 } }, 'climb');

      let maxHitchGapMeters = 0;
      let lowestSoleMeters = 0;
      let highestLowestSoleMeters = 0;
      let largestTurnRadians = 0;
      let gradedTurnTicks = 0;
      let gradeTicks = 0;
      let movingTicks = 0;
      let previousYaw = Math.PI;
      let maxTurnSlideMeters = 0;
      let turningStanceSamples = 0;
      const stanceStarts: (Vector3 | undefined)[] = [];
      const previousCycles: number[] = [];
      for (let tick = 0; tick < 600; tick++) {
        if (tick === 240)
          issue(session, { kind: 'move', destinationMeters: { x: -7, z: -12 } }, 'turn');
        session.advanceTicks(1);
        const { horse, phase } = update();
        if (horse.speedMetersPerSecond <= 0.01) continue;
        movingTicks++;
        const yaw = horse.facingRadians;
        const turn = Math.abs(Math.atan2(Math.sin(yaw - previousYaw), Math.cos(yaw - previousYaw)));
        previousYaw = yaw;
        largestTurnRadians = Math.max(largestTurnRadians, turn);
        if (horse.positionMeters.y > 0) {
          gradeTicks++;
          if (turn > 0.01) gradedTurnTicks++;
        }
        maxHitchGapMeters = Math.max(maxHitchGapMeters, shaftGap(scene, horseRoot, tag, detail));
        let nearestSoleMeters = Infinity;
        for (const [index, hoof] of hooves.entries()) {
          const sole = Vector3.TransformCoordinates(
            soleOffsets[index],
            hoof.computeWorldMatrix(true),
          );
          const ground = terrain.sample(sole)!.heightMeters;
          const clearance = sole.y - ground;
          // Trot plants each diagonal for the initial 56% of its own phase.
          const cycle = (phase + [0, 0.5, 0.5, 0][index]) % 1;
          if (horse.gait !== 'trot' || cycle >= 0.56) stanceStarts[index] = undefined;
          else if (!stanceStarts[index] || cycle < previousCycles[index])
            stanceStarts[index] = sole;
          previousCycles[index] = cycle;
          const stanceStart = stanceStarts[index];
          if (stanceStart && stanceStart !== sole && horse.positionMeters.y > 0 && turn > 0.01) {
            turningStanceSamples++;
            maxTurnSlideMeters = Math.max(
              maxTurnSlideMeters,
              Math.hypot(sole.x - stanceStart.x, sole.z - stanceStart.z),
            );
          }
          lowestSoleMeters = Math.min(lowestSoleMeters, clearance);
          nearestSoleMeters = Math.min(nearestSoleMeters, clearance);
        }
        highestLowestSoleMeters = Math.max(highestLowestSoleMeters, nearestSoleMeters);
      }
      console.info(
        JSON.stringify({
          profile,
          detail,
          movingTicks,
          gradeTicks,
          gradedTurnTicks,
          largestTurnRadians,
          maxHitchGapMeters,
          maxTurnSlideMeters,
          turningStanceSamples,
          lowestSoleMeters,
          highestLowestSoleMeters,
        }),
      );
      expect(movingTicks).toBeGreaterThan(200);
      expect(gradeTicks).toBeGreaterThan(100);
      expect(gradedTurnTicks).toBeGreaterThan(10);
      expect(turningStanceSamples).toBeGreaterThan(10);
      expect(maxTurnSlideMeters).toBeLessThan(0.02);
      expect(maxHitchGapMeters).toBeLessThan(0.04);
      expect(lowestSoleMeters).toBeGreaterThan(-0.02);
      expect(highestLowestSoleMeters).toBeLessThan(0.02);
    } finally {
      dispose();
    }
  },
  15_000,
);

it('refreshes both shafts once when the fitted horse loads on an already-hitched paused grade', async () => {
  const scenario = createDraftScenario('cart-v1', true, 'grade');
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const team = [
    scenario.animals![0],
    scenario.vehicles![0],
    scenario.entities.find(({ entityId }) => entityId === DRAFT_DRIVER_ID)!,
  ];
  for (const { positionMeters: point } of team) {
    point.z -= 11;
    point.y = terrain.sample(point)!.heightMeters;
  }
  let loadHorse!: () => void;
  const gate = new Promise<void>((resolve) => {
    loadHorse = resolve;
  });
  const { scene, session, animals, vehicles, update, frame, dispose, verticalRefreshes } =
    renderDraft(scenario, 'high', gate);
  try {
    harness(session);
    const { horse } = update();
    const horseRoot = scene.getTransformNodeByName(`animal-${DRAFT_HORSE_ID}`)!;
    await vi.waitFor(() => {
      frame();
      expect(vehicles.hasFittedCart(DRAFT_VEHICLE_ID)).toBe(true);
    });
    expect(animals.telemetry().horseDetail).toBe('stock');
    expect(shaftGap(scene, horseRoot, 'cart', 'high')).toBeLessThan(0.001);
    const before = horseRoot.position.y;
    loadHorse();
    await vi.waitFor(() => {
      frame();
      expect(animals.telemetry().horseDetail).toBe('high');
      expect(verticalRefreshes()).toBe(1);
    });
    expect(horseRoot.position.y).toBeLessThan(before - 0.005);
    expect(shaftGap(scene, horseRoot, 'cart', 'high')).toBeLessThan(0.001);
    expect(animals.telemetry().first?.observedTick).toBe(horse.observedTick);
    frame();
    await Promise.resolve();
    expect(verticalRefreshes()).toBe(1);
    console.info(
      JSON.stringify({
        pausedTick: horse.observedTick,
        stockToFittedVerticalChangeMeters: horseRoot.position.y - before,
        verticalRefreshes: verticalRefreshes(),
      }),
    );
  } finally {
    loadHorse();
    dispose();
  }
});
