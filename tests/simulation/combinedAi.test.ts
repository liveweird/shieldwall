import { describe, expect, it } from 'vitest';

import type {
  AnimalContact,
  CommandOutcome,
  FactionObservation,
  LivingEntity,
  ObservedGroup,
  VehicleContact,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { COMBINED_SKIRMISH_RULESET_ID } from '../../packages/simulation/src/rulesets.js';

function specialist(
  entityId: string,
  capability: 'mount-horse' | 'drive-vehicle' | 'handle-war-dog',
  x: number,
): LivingEntity {
  return {
    entityId,
    factionId: 'hill',
    speciesId: 'human',
    capabilities:
      capability === 'drive-vehicle'
        ? ['group-movement', 'drive-vehicle', 'mount-horse']
        : ['group-movement', capability],
    positionMeters: { x, y: 0, z: 8 },
    facingRadians: Math.PI,
    equipment: {
      weaponProfileId: 'norse-spear',
      shieldProfileId: 'norse-round-shield',
    },
    condition: { stamina: 0.9, morale: 0.8, wounds: [] },
    moraleState: { status: 'steady', changedTick: 0, leaderInfluence: 0.5, support: 0.5 },
  };
}

function group(member: LivingEntity): ObservedGroup {
  return {
    groupId: `${member.entityId}-group`,
    revision: 1,
    memberIds: [member.entityId],
    movementMemberIds: [member.entityId],
    activeOrder: { kind: 'hold' },
    movement: { status: 'holding', changedTick: 0 },
    formation: { filesPerRank: 1, facingRadians: Math.PI },
    cohesion: 1,
  };
}

function horse(entityId: string, x: number): AnimalContact {
  return {
    entityId,
    profileId: 'horse-v1',
    species: 'horse',
    body: {
      withersHeightMeters: 1.35,
      torsoLengthMeters: 1.9,
      shoulderWidthMeters: 0.55,
      pelvisWidthMeters: 0.5,
      clearanceRadiusMeters: 1.22,
    },
    positionMeters: { x, y: 0, z: 7 },
    facingRadians: Math.PI,
    activity: 'resting',
    gait: 'stand',
    speedMetersPerSecond: 0,
    observedTick: 1,
    visibility: 'visible',
  };
}

function vehicle(vehicleId: string, x: number): VehicleContact {
  return {
    vehicleId,
    factionId: 'hill',
    profileId: 'carriage-v1',
    body: {
      lengthMeters: 2.8,
      widthMeters: 1.5,
      heightMeters: 1.65,
      wheelRadiusMeters: 0.58,
      hitchOffsetMeters: 2.95,
    },
    positionMeters: { x, y: 0, z: 9.95 },
    facingRadians: Math.PI,
    speedMetersPerSecond: 0,
    status: 'intact',
    ownVehicleCondition: {
      integrityFraction: 1,
      cargoMassKilograms: 180,
      cargoConditionFraction: 1,
    },
    observedTick: 1,
    visibility: 'visible',
  };
}

function observation(): FactionObservation {
  const rider = specialist('hill-rider', 'mount-horse', -5);
  const driver = specialist('hill-driver', 'drive-vehicle', 0);
  const handler = specialist('hill-handler', 'handle-war-dog', 5);
  return {
    schemaVersion: 1,
    rulesetId: COMBINED_SKIRMISH_RULESET_ID,
    scenarioId: 'combined-ai-test',
    factionId: 'hill',
    tick: 1,
    tickHz: 30,
    ownEntities: [handler, driver, rider],
    ownGroups: [group(handler), group(driver), group(rider)],
    enemyContacts: [
      {
        entityId: 'reed-foot',
        observedTick: 1,
        visibility: 'visible',
        positionMeters: { x: 5, y: 0, z: 2 },
        facingRadians: 0,
      },
    ],
    animalContacts: [
      horse('hill-mount', -5),
      horse('hill-draft-horse', 0),
      {
        ...horse('hill-war-dog', 5),
        profileId: 'dog-v1',
        species: 'dog',
      },
    ],
    vehicleContacts: [vehicle('hill-carriage', 0)],
    mounts: [],
    harnesses: [],
    warDogs: [
      {
        handlerEntityId: handler.entityId,
        dogEntityId: 'hill-war-dog',
        mode: 'following',
        canCommand: true,
        staminaFraction: 1,
        fearFraction: 0,
        injuryFraction: 0,
      },
    ],
    battleId: 'combined-ai-battle',
    arenaBoundsMeters: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    obstacles: [],
  };
}

function atTick(source: FactionObservation, tick: number): FactionObservation {
  const next = structuredClone(source);
  next.tick = tick;
  for (const contact of next.enemyContacts) contact.observedTick = tick;
  for (const contact of next.animalContacts ?? []) contact.observedTick = tick;
  for (const contact of next.vehicleContacts ?? []) contact.observedTick = tick;
  return next;
}

describe('M5 combined-skirmish specialist AI', () => {
  it('deterministically claims separate mount and draft teams and releases a trained dog', () => {
    const input = observation();
    const reordered = structuredClone(input);
    reordered.ownGroups.reverse();
    reordered.ownEntities.reverse();
    reordered.animalContacts!.reverse();

    const first = decideAi(input, createAiCommanderState(), []);
    const second = decideAi(reordered, createAiCommanderState(), []);

    expect(second).toEqual(first);
    expect(first.commands.map(({ order }) => order)).toEqual([
      {
        kind: 'harness',
        driverEntityId: 'hill-driver',
        horseEntityId: 'hill-draft-horse',
        vehicleId: 'hill-carriage',
      },
      {
        kind: 'war-dog',
        handlerEntityId: 'hill-handler',
        dogEntityId: 'hill-war-dog',
        action: 'release',
      },
      { kind: 'mount', riderEntityId: 'hill-rider', horseEntityId: 'hill-mount' },
    ]);
  });

  it('recalls a released dog after contact is lost', () => {
    const input = observation();
    input.ownEntities = input.ownEntities.filter(({ entityId }) => entityId === 'hill-handler');
    input.ownGroups = input.ownGroups.filter(({ memberIds }) => memberIds.includes('hill-handler'));
    input.enemyContacts = [];
    input.animalContacts = [];
    input.vehicleContacts = [];
    input.warDogs![0].mode = 'released';

    expect(decideAi(input, createAiCommanderState(), []).commands[0]?.order).toEqual({
      kind: 'war-dog',
      handlerEntityId: 'hill-handler',
      dogEntityId: 'hill-war-dog',
      action: 'recall',
    });
  });

  it('skips a nearer horse that is not aligned with the visible vehicle hitch', () => {
    const input = observation();
    input.ownEntities = input.ownEntities.filter(({ entityId }) => entityId === 'hill-driver');
    input.ownGroups = input.ownGroups.filter(({ memberIds }) => memberIds.includes('hill-driver'));
    input.animalContacts = [
      { ...horse('near-but-unaligned', 0), positionMeters: { x: 0, y: 0, z: 7.5 } },
      horse('aligned-draft-horse', 0),
    ];
    input.warDogs = [];

    expect(decideAi(input, createAiCommanderState(), []).commands[0]?.order).toEqual({
      kind: 'harness',
      driverEntityId: 'hill-driver',
      horseEntityId: 'aligned-draft-horse',
      vehicleId: 'hill-carriage',
    });
  });

  it('stops retrying a mount claim after two rejected commands', () => {
    const input = observation();
    input.ownEntities = input.ownEntities.filter(({ entityId }) => entityId === 'hill-rider');
    input.ownGroups = input.ownGroups.filter(({ memberIds }) => memberIds.includes('hill-rider'));
    input.animalContacts = input.animalContacts!.filter(({ entityId }) =>
      entityId.includes('mount'),
    );
    input.vehicleContacts = [];
    input.warDogs = [];
    const first = decideAi(input, createAiCommanderState(), []);
    const rejection = (commandId: string, tick: number): CommandOutcome => ({
      schemaVersion: 1,
      commandId,
      status: 'rejected',
      rejectedTick: tick,
      reason: 'mount-unavailable',
    });
    const second = decideAi(atTick(input, 11), first.state, [
      rejection(first.commands[0].commandId, 1),
    ]);
    const third = decideAi(atTick(input, 21), second.state, [
      rejection(second.commands[0].commandId, 11),
    ]);

    expect(first.commands[0].order.kind).toBe('mount');
    expect(second.commands[0].order.kind).toBe('mount');
    expect(third.commands).toEqual([]);
    expect(third.decisions[0]).toMatchObject({
      action: 'hold',
      reason: 'stop retrying a repeatedly rejected mount claim',
    });
  });

  it('does not issue infantry formation orders to associated specialists', () => {
    const input = observation();
    input.mounts = [{ riderEntityId: 'hill-rider', horseEntityId: 'hill-mount', phase: 'mounted' }];
    input.harnesses = [
      {
        driverEntityId: 'hill-driver',
        horseEntityId: 'hill-draft-horse',
        vehicleId: 'hill-carriage',
        phase: 'harnessed',
      },
    ];

    const decision = decideAi(input, createAiCommanderState(), []);
    const specialistOrders = decision.commands
      .filter(({ groupId }) => groupId.includes('rider') || groupId.includes('driver'))
      .map(({ order }) => order);
    expect(specialistOrders.every(({ kind }) => kind === 'move')).toBe(true);
    expect(
      specialistOrders.every((order) => order.kind === 'move' && order.destinationMeters.z < 8),
    ).toBe(true);
  });
});
