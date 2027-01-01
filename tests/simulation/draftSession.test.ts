import { beforeAll, describe, expect, it } from 'vitest';
import type { CommandOrder } from '../../packages/contracts/src/index.js';
import {
  createDraftScenario,
  DRAFT_DRIVER_ID,
  DRAFT_GROUP_ID,
  DRAFT_HORSE_ID,
  DRAFT_TARGET,
  DRAFT_VEHICLE_ID,
} from '../../packages/simulation/src/draftScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

const BATTLE_ID = 'draft-session';
const HARNESS = {
  kind: 'harness',
  driverEntityId: DRAFT_DRIVER_ID,
  horseEntityId: DRAFT_HORSE_ID,
  vehicleId: DRAFT_VEHICLE_ID,
} as const;

beforeAll(initializeRapier);

function battle(scenario = createDraftScenario()) {
  return new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
}

function command(session: BattleSession, order: CommandOrder, id: string) {
  const group = session
    .observe('reed')
    .ownGroups.find(({ groupId }) => groupId === DRAFT_GROUP_ID)!;
  return session.submit('reed', {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    issuerFactionId: 'reed',
    commandId: id,
    groupId: group.groupId,
    groupRevision: group.revision,
    order,
  });
}

function harness(session: BattleSession) {
  expect(command(session, HARNESS, 'harness').status).toBe('accepted');
  session.advanceTicks(61);
  expect(session.observe('reed').harnesses).toEqual([
    expect.objectContaining({ driverEntityId: DRAFT_DRIVER_ID, phase: 'harnessed' }),
  ]);
}

function finalVehicle(session: BattleSession) {
  return session
    .exportTrace()
    .finalVehicles!.find(({ vehicleId }) => vehicleId === DRAFT_VEHICLE_ID)!;
}

function finalHorse(session: BattleSession) {
  return session.exportTrace().finalAnimals!.find(({ entityId }) => entityId === DRAFT_HORSE_ID)!;
}

describe('S26 draft transport session', () => {
  it.each([false, true])('can walk and hitch beside a parked carriage (loaded %s)', (loaded) => {
    const scenario = createDraftScenario('carriage-v1', loaded, 'grade');
    const session = battle(scenario);
    const hitchSession = battle(scenario);
    const clear = { x: 4, z: 9 };
    const parked = { x: 0, z: 12 };
    try {
      const observed = session.observe('reed');
      expect(calculateRoutePreview(observed, DRAFT_GROUP_ID, clear)?.kind).toBe('formation');
      expect(calculateRoutePreview(observed, DRAFT_GROUP_ID, parked)?.kind).toBe('unreachable');
      expect(command(session, { kind: 'move', destinationMeters: parked }, 'parked').status).toBe(
        'accepted',
      );
      session.advanceTicks(1);
      expect(session.observe('reed').ownGroups[0].movement).toMatchObject({
        status: 'blocked',
        reason: 'no-route',
      });
      expect(command(session, { kind: 'move', destinationMeters: clear }, 'clear').status).toBe(
        'accepted',
      );
      session.advanceTicks(180);
      const driver = session
        .observe('reed')
        .ownEntities.find(({ entityId }) => entityId === DRAFT_DRIVER_ID)!;
      expect(driver.positionMeters).toMatchObject(clear);

      harness(hitchSession);
      expect(
        command(hitchSession, { kind: 'move', destinationMeters: DRAFT_TARGET }, 'drive').status,
      ).toBe('accepted');
      hitchSession.advanceTicks(180);
      expect(finalHorse(hitchSession).positionMeters.z).toBeLessThan(8);
    } finally {
      session.dispose();
      hitchSession.dispose();
    }
  });

  it('reserves a compatible horse and vehicle, drives the coupled assembly, and replays exactly', () => {
    const session = battle();
    try {
      harness(session);
      expect(
        command(session, { kind: 'move', destinationMeters: DRAFT_TARGET }, 'drive').status,
      ).toBe('accepted');
      session.advanceTicks(500);
      const horse = finalHorse(session);
      const vehicle = finalVehicle(session);
      expect(horse.activity).toBe('pulling');
      expect(horse.positionMeters.z).toBeLessThan(-9.8);
      expect(vehicle.positionMeters.z - horse.positionMeters.z).toBeCloseTo(2.6, 6);
      expect(session.observe('reed').vehicleContacts?.[0]).toMatchObject({
        vehicleId: DRAFT_VEHICLE_ID,
        visibility: 'visible',
        ownVehicleCondition: { cargoMassKilograms: 120 },
      });
      const trace = session.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      session.dispose();
    }
  });

  it('reinstalls a move that executes on the harness completion tick', () => {
    const session = battle();
    try {
      expect(command(session, HARNESS, 'harness').status).toBe('accepted');
      session.advanceTicks(60);
      expect(
        command(session, { kind: 'move', destinationMeters: DRAFT_TARGET }, 'drive').status,
      ).toBe('accepted');
      session.advanceTicks(180);
      expect(finalHorse(session).positionMeters.z).toBeLessThan(8);
      expect(session.commandOutcomes('reed')).toEqual([
        expect.objectContaining({ commandId: 'harness', status: 'executed' }),
        expect.objectContaining({ commandId: 'drive', status: 'executed' }),
      ]);
    } finally {
      session.dispose();
    }
  });

  it('rejects conflicting and misaligned associations without reserving the participants', () => {
    const scenario = createDraftScenario();
    scenario.vehicles![0].facingRadians = Math.PI / 2;
    const session = battle(scenario);
    try {
      expect(command(session, HARNESS, 'sideways')).toMatchObject({
        status: 'rejected',
        reason: 'harness-unavailable',
      });
      expect(session.observe('reed').harnesses).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('fits the cart through the matched gate while the wider carriage remains before it', () => {
    const cart = battle(createDraftScenario('cart-v1', true, 'gate'));
    const carriage = battle(createDraftScenario('carriage-v1', true, 'gate'));
    try {
      for (const session of [cart, carriage]) {
        harness(session);
        command(session, { kind: 'move', destinationMeters: DRAFT_TARGET }, 'drive');
        session.advanceTicks(700);
      }
      expect(finalHorse(cart).positionMeters.z).toBeLessThan(-9);
      expect(finalVehicle(carriage).positionMeters.z).toBeGreaterThan(1);
      expect(finalHorse(carriage).positionMeters.z).toBeGreaterThan(-2);
    } finally {
      cart.dispose();
      carriage.dispose();
    }
  });

  it('keeps loaded braking coupled and stops without rotating through a blocked turn', () => {
    const scenario = createDraftScenario('cart-v1', true, 'lane');
    const driver = scenario.entities.find(({ entityId }) => entityId === DRAFT_DRIVER_ID)!;
    driver.positionMeters.x = -1.7;
    driver.facingRadians = Math.PI * 0.75;
    scenario.obstacles = [
      {
        obstacleId: 'turn-wall',
        boundsMeters: { minX: 1.4, maxX: 2, minZ: 5, maxZ: 13 },
        heightMeters: 1.6,
      },
    ];
    const session = battle(scenario);
    try {
      harness(session);
      command(session, { kind: 'move', destinationMeters: { x: 8, z: 7 } }, 'blocked-turn');
      session.advanceTicks(80);
      const stopped = finalVehicle(session);
      const horse = finalHorse(session);
      session.advanceTicks(80);
      expect(finalVehicle(session).positionMeters).toEqual(stopped.positionMeters);
      expect(finalVehicle(session).facingRadians).toBe(stopped.facingRadians);
      expect(stopped.positionMeters.x).toBeLessThan(0.2);
      expect(horse.facingRadians).toBe(stopped.facingRadians);
      expect(stopped.speedMetersPerSecond).toBe(0);
    } finally {
      session.dispose();
    }
  });

  it('applies weaker one-tick braking to the more heavily loaded cart', () => {
    const empty = battle(createDraftScenario('cart-v1', false));
    const loaded = battle(createDraftScenario('cart-v1', true));
    try {
      for (const session of [empty, loaded]) {
        harness(session);
        command(session, { kind: 'move', destinationMeters: DRAFT_TARGET }, 'drive');
        session.advanceTicks(90);
      }
      const emptyBefore = finalVehicle(empty).speedMetersPerSecond;
      const loadedBefore = finalVehicle(loaded).speedMetersPerSecond;
      command(empty, { kind: 'hold' }, 'brake');
      command(loaded, { kind: 'hold' }, 'brake');
      empty.advanceTicks(1);
      loaded.advanceTicks(1);
      const emptyDeceleration = emptyBefore - finalVehicle(empty).speedMetersPerSecond;
      const loadedDeceleration = loadedBefore - finalVehicle(loaded).speedMetersPerSecond;
      expect(emptyDeceleration).toBeGreaterThan(0);
      expect(loadedDeceleration).toBeGreaterThan(0);
      expect(loadedDeceleration).toBeLessThan(emptyDeceleration);
      empty.advanceTicks(90);
      loaded.advanceTicks(90);
      expect(finalVehicle(loaded).speedMetersPerSecond).toBe(0);
    } finally {
      empty.dispose();
      loaded.dispose();
    }
  });

  it('uses the current wheel surface for draft acceleration', () => {
    const dryScenario = createDraftScenario('cart-v1', true);
    const mudScenario = createDraftScenario('cart-v1', true);
    mudScenario.terrain!.cells = mudScenario.terrain!.cells.map(() => ({ surface: 'mud' }));
    const dry = battle(dryScenario);
    const mud = battle(mudScenario);
    try {
      for (const session of [dry, mud]) {
        harness(session);
        command(session, { kind: 'move', destinationMeters: DRAFT_TARGET }, 'drive');
        session.advanceTicks(30);
      }
      expect(finalVehicle(dry).speedMetersPerSecond).toBeGreaterThan(
        finalVehicle(mud).speedMetersPerSecond,
      );
    } finally {
      dry.dispose();
      mud.dispose();
    }
  });

  it('routes around another visible parked wagon', () => {
    const scenario = createDraftScenario('cart-v1', true);
    scenario.vehicles!.push({
      vehicleId: 'parked-wagon',
      factionId: 'reed',
      profileId: 'cart-v1',
      positionMeters: { x: 0, y: 0, z: 0 },
      facingRadians: Math.PI,
      cargoMassKilograms: 0,
    });
    const session = battle(scenario);
    try {
      harness(session);
      command(session, { kind: 'move', destinationMeters: DRAFT_TARGET }, 'detour');
      let widestDetour = 0;
      for (let tick = 0; tick < 800; tick += 1) {
        session.advanceTicks(1);
        widestDetour = Math.max(widestDetour, Math.abs(finalHorse(session).positionMeters.x));
      }
      expect(finalHorse(session).positionMeters.z).toBeLessThan(-9);
      expect(widestDetour).toBeGreaterThan(1);
      expect(
        session.exportTrace().finalVehicles!.find(({ vehicleId }) => vehicleId === 'parked-wagon')!
          .positionMeters,
      ).toEqual({ x: 0, y: 0, z: 0 });
    } finally {
      session.dispose();
    }
  });

  it('accounts cargo after fire destroys the parked vehicle and releases control', () => {
    const session = battle(createDraftScenario('cart-v1', true, 'fire'));
    try {
      harness(session);
      session.advanceTicks(1_500);
      expect(finalVehicle(session)).toMatchObject({
        status: 'destroyed',
        cargoMassKilograms: 120,
      });
      expect(finalVehicle(session).cargoConditionFraction).toBeLessThan(1);
      expect(session.observe('reed').harnesses).toEqual([]);
      expect(
        session
          .observe('reed')
          .ownEntities.find(({ entityId }) => entityId === 'reed-draft-yard-sentry')?.condition
          ?.wounds,
      ).toEqual([]);
      const trace = JSON.parse(JSON.stringify(session.exportTrace()));
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    } finally {
      session.dispose();
    }
  });

  it('frees the horse while a forced release waits for an occupied landing', () => {
    const scenario = createDraftScenario('cart-v1', true, 'lane');
    const vehicle = scenario.vehicles![0];
    const landingRadius = Math.hypot(2.2 / 2, 1.25 / 2) + 0.32 + 0.1;
    const landingPoints = [
      { x: -landingRadius, y: 0, z: vehicle.positionMeters.z },
      { x: landingRadius, y: 0, z: vehicle.positionMeters.z },
      { x: 0, y: 0, z: vehicle.positionMeters.z + landingRadius },
    ];
    for (const [index, positionMeters] of landingPoints.entries()) {
      const entityId = `landing-blocker-${index}`;
      scenario.entities.push({
        ...structuredClone(scenario.entities[0]),
        entityId,
        capabilities: ['group-movement'],
        positionMeters,
      });
      scenario.groups.push({
        factionId: 'reed',
        groupId: `landing-blocker-group-${index}`,
        memberIds: [entityId],
        initialOrder: { kind: 'hold' },
      });
    }
    const session = battle(scenario);
    try {
      harness(session);
      (
        session as unknown as {
          animals: {
            injure(
              entityId: string,
              injuryFraction: number,
              threat: { x: number; z: number },
            ): void;
          };
        }
      ).animals.injure(DRAFT_HORSE_ID, 1, { x: 0, z: 8 });
      session.advanceTicks(1);
      expect(finalVehicle(session)).toMatchObject({ status: 'intact', speedMetersPerSecond: 0 });
      expect(session.observe('reed').harnesses).toEqual([
        expect.objectContaining({ phase: 'awaiting-landing', horseEntityId: DRAFT_HORSE_ID }),
      ]);
      expect(finalHorse(session).activity).not.toBe('pulling');
      (
        session as unknown as {
          entityById: Map<string, { positionMeters: { x: number; y: number; z: number } }>;
        }
      ).entityById.get('landing-blocker-0')!.positionMeters = { x: -8, y: 0, z: 0 };
      session.advanceTicks(1);
      expect(session.observe('reed').harnesses).toEqual([]);
    } finally {
      session.dispose();
    }
  });
});
