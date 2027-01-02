import {
  TICK_HZ,
  type AnimalInitialization,
  type ArenaObstacle,
  type EquipmentLoadout,
  type GroundPointMeters,
  type LivingEntity,
  type Scenario,
  type Terrain,
  type VehicleInitialization,
} from '../../contracts/src/index.js';
import {
  BOW_COMMITMENT_RULESET_ID,
  COMBINED_ENGAGEMENT_MODE_RULESET_ID,
  COMBINED_WOUND_RULESET_ID,
  COMBINED_SHARED_ATTACK_RULESET_ID,
  COMBINED_SKIRMISH_RULESET_ID,
} from './rulesets.js';
import { createWeatherDefinition } from './weatherScenario.js';

export type CombinedSkirmishSize = 24 | 80 | 200;
export type CombinedBowPosition = 'standard' | 'wide';

export const COMBINED_MOUNT_TARGET: GroundPointMeters = { x: -24, z: -12 };
export const COMBINED_CART_TARGET: GroundPointMeters = { x: -14, z: -10 };
export const COMBINED_CARRIAGE_TARGET: GroundPointMeters = { x: -14, z: 10 };

export const COMBINED_REED_RIDER_ID = 'reed-rider-1';
export const COMBINED_REED_MOUNT_ID = 'reed-mount-1';
export const COMBINED_REED_RIDER_GROUP_ID = 'reed-rider';
export const COMBINED_REED_DRAFT_DRIVER_ID = 'reed-cart-driver';
export const COMBINED_REED_DRAFT_HORSE_ID = 'reed-cart-horse';
export const COMBINED_REED_VEHICLE_ID = 'reed-cart';
export const COMBINED_REED_DRAFT_GROUP_ID = 'reed-cart-team';
export const COMBINED_REED_HANDLER_ID = 'reed-handler-1';
export const COMBINED_REED_DOG_ID = 'reed-war-dog-1';
export const COMBINED_REED_HANDLER_GROUP_ID = 'reed-handler';

export const COMBINED_HILL_RIDER_ID = 'hill-rider-1';
export const COMBINED_HILL_MOUNT_ID = 'hill-mount-1';
export const COMBINED_HILL_RIDER_GROUP_ID = 'hill-rider';
export const COMBINED_HILL_DRAFT_DRIVER_ID = 'hill-carriage-driver';
export const COMBINED_HILL_DRAFT_HORSE_ID = 'hill-carriage-horse';
export const COMBINED_HILL_VEHICLE_ID = 'hill-carriage';
export const COMBINED_HILL_DRAFT_GROUP_ID = 'hill-carriage-team';
export const COMBINED_HILL_HANDLER_ID = 'hill-handler-1';
export const COMBINED_HILL_DOG_ID = 'hill-war-dog-1';
export const COMBINED_HILL_HANDLER_GROUP_ID = 'hill-handler';

const BOUNDS = { minX: -42, maxX: 42, minZ: -36, maxZ: 36 } as const;
const CELLS_X = 42;
const CELLS_Z = 36;
const FORMATION_SPACING_METERS = 0.78;
const MAX_FORMATION_ROW = 24;
const MAX_BOW_ROW = 12;

const SPEAR_LOADOUT: EquipmentLoadout = {
  weaponProfileId: 'norse-spear',
  shieldProfileId: 'norse-round-shield',
};

const BOW_LOADOUT: EquipmentLoadout = {
  weaponProfileId: 'norse-sword',
  shieldProfileId: 'norse-round-shield',
  ranged: {
    bowProfileId: 'norse-yew-bow',
    arrowProfileId: 'norse-iron-arrow',
    quiverProfileId: 'norse-quiver',
  },
};

const APPROACH_COVER: readonly ArenaObstacle[] = [
  {
    obstacleId: 'combined-mount-draft-divider',
    boundsMeters: { minX: -20.35, maxX: -19.65, minZ: -7, maxZ: 7 },
    heightMeters: 0.8,
  },
  {
    obstacleId: 'combined-draft-foot-divider',
    boundsMeters: { minX: -9.35, maxX: -8.65, minZ: -7, maxZ: 7 },
    heightMeters: 0.8,
  },
  {
    obstacleId: 'combined-east-sight-screen',
    boundsMeters: { minX: 18, maxX: 32, minZ: -0.65, maxZ: 0.65 },
    heightMeters: 2.5,
  },
];

function levelTerrain(): Terrain {
  return {
    cellsX: CELLS_X,
    cellsZ: CELLS_Z,
    heightsMeters: Array.from({ length: (CELLS_X + 1) * (CELLS_Z + 1) }, () => 0),
    cells: Array.from({ length: CELLS_X * CELLS_Z }, (_, index) => {
      const x = BOUNDS.minX + 2 * (index % CELLS_X) + 1;
      return { surface: x < -9 ? ('earth' as const) : ('grass' as const) };
    }),
  };
}

function condition(): NonNullable<LivingEntity['condition']> {
  return {
    stamina: 1,
    morale: 0.88,
    wounds: [],
    bloodLossFraction: 0,
    incapacitated: false,
  };
}

function warrior(
  entityId: string,
  factionId: string,
  positionMeters: LivingEntity['positionMeters'],
  facingRadians: number,
  equipment: EquipmentLoadout,
  capabilities: LivingEntity['capabilities'] = ['group-movement'],
  leader = false,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: [...capabilities],
    positionMeters,
    facingRadians,
    equipment: structuredClone(equipment),
    condition: condition(),
    leadershipExpertise: leader ? 0.82 : 0,
    ...(leader ? { leadershipRoleId: 'norse-retinue-leader' as const } : {}),
    ...(equipment.ranged ? { ammunition: { arrowsRemaining: 18 } } : {}),
  };
}

function addFormationRows(
  scenario: Pick<Scenario, 'entities' | 'groups'>,
  factionId: 'reed' | 'hill',
  role: 'line' | 'bow',
  count: number,
  facingRadians: number,
  offsetXMeters = 0,
): void {
  const maximumRow = role === 'line' ? MAX_FORMATION_ROW : MAX_BOW_ROW;
  const equipment = role === 'line' ? SPEAR_LOADOUT : BOW_LOADOUT;
  const factionDirection = factionId === 'reed' ? 1 : -1;
  let firstMemberIndex = 0;
  let rowIndex = 0;

  while (firstMemberIndex < count) {
    const rowCount = Math.min(maximumRow, count - firstMemberIndex);
    const groupId = `${factionId}-${role}-${rowIndex + 1}`;
    const centerX = role === 'line' ? [5, 10, 1][rowIndex % 3] : 8;
    const frontZ = role === 'line' ? 17 : 26;
    const rowDepth = role === 'line' ? 2.25 : 2;
    const centerZ = factionDirection * (frontZ + rowIndex * rowDepth);
    const memberIds = Array.from(
      { length: rowCount },
      (_, index) => `${factionId}-${role}-${firstMemberIndex + index + 1}`,
    );

    for (const [index, entityId] of memberIds.entries()) {
      scenario.entities.push(
        warrior(
          entityId,
          factionId,
          {
            x: centerX + (index - (rowCount - 1) / 2) * FORMATION_SPACING_METERS + offsetXMeters,
            y: 0,
            z: centerZ,
          },
          facingRadians,
          equipment,
          ['group-movement'],
          index === Math.floor(rowCount / 2),
        ),
      );
    }
    scenario.groups.push({
      groupId,
      factionId,
      memberIds,
      initialFormation: {
        filesPerRank: rowCount,
        facingRadians,
        ...(role === 'line' ? { stance: 'shieldwall' as const } : {}),
      },
      initialFormationSpacing: 'authored',
    });
    firstMemberIndex += rowCount;
    rowIndex += 1;
  }
}

function addSpecialists(
  scenario: Pick<Scenario, 'entities' | 'groups'>,
  animals: AnimalInitialization[],
  vehicles: VehicleInitialization[],
  factionId: 'reed' | 'hill',
): void {
  const reed = factionId === 'reed';
  const facingRadians = reed ? Math.PI : 0;
  const direction = reed ? 1 : -1;
  const riderId = reed ? COMBINED_REED_RIDER_ID : COMBINED_HILL_RIDER_ID;
  const mountId = reed ? COMBINED_REED_MOUNT_ID : COMBINED_HILL_MOUNT_ID;
  const riderGroupId = reed ? COMBINED_REED_RIDER_GROUP_ID : COMBINED_HILL_RIDER_GROUP_ID;
  const driverId = reed ? COMBINED_REED_DRAFT_DRIVER_ID : COMBINED_HILL_DRAFT_DRIVER_ID;
  const draftHorseId = reed ? COMBINED_REED_DRAFT_HORSE_ID : COMBINED_HILL_DRAFT_HORSE_ID;
  const vehicleId = reed ? COMBINED_REED_VEHICLE_ID : COMBINED_HILL_VEHICLE_ID;
  const draftGroupId = reed ? COMBINED_REED_DRAFT_GROUP_ID : COMBINED_HILL_DRAFT_GROUP_ID;
  const handlerId = reed ? COMBINED_REED_HANDLER_ID : COMBINED_HILL_HANDLER_ID;
  const dogId = reed ? COMBINED_REED_DOG_ID : COMBINED_HILL_DOG_ID;
  const handlerGroupId = reed ? COMBINED_REED_HANDLER_GROUP_ID : COMBINED_HILL_HANDLER_GROUP_ID;
  const vehicleProfileId = reed ? ('cart-v1' as const) : ('carriage-v1' as const);
  const hitchOffset = reed ? 2.6 : 2.95;

  scenario.entities.push(
    warrior(riderId, factionId, { x: -24, y: 0, z: direction * 29 }, facingRadians, SPEAR_LOADOUT, [
      'group-movement',
      'mount-horse',
    ]),
    warrior(
      driverId,
      factionId,
      { x: -12, y: 0, z: direction * 27 },
      facingRadians,
      SPEAR_LOADOUT,
      ['group-movement', 'drive-vehicle', 'mount-horse'],
    ),
    warrior(
      handlerId,
      factionId,
      { x: 25, y: 0, z: direction * 28 },
      facingRadians,
      { weaponProfileId: 'norse-axe', shieldProfileId: 'norse-round-shield' },
      ['group-movement', 'handle-war-dog'],
    ),
  );
  scenario.groups.push(
    { groupId: riderGroupId, factionId, memberIds: [riderId], initialOrder: { kind: 'hold' } },
    { groupId: draftGroupId, factionId, memberIds: [driverId], initialOrder: { kind: 'hold' } },
    {
      groupId: handlerGroupId,
      factionId,
      memberIds: [handlerId],
      initialOrder: { kind: 'hold' },
    },
  );
  animals.push(
    {
      entityId: mountId,
      profileId: 'horse-v1',
      positionMeters: { x: -24, y: 0, z: direction * 26.8 },
      facingRadians,
    },
    {
      entityId: draftHorseId,
      profileId: 'horse-v1',
      positionMeters: { x: -14, y: 0, z: direction * 25.5 },
      facingRadians,
    },
    {
      entityId: dogId,
      profileId: 'dog-v1',
      positionMeters: { x: 25, y: 0, z: direction * 26.2 },
      facingRadians,
    },
  );
  vehicles.push({
    vehicleId,
    factionId,
    profileId: vehicleProfileId,
    positionMeters: { x: -14, y: 0, z: direction * (25.5 + hitchOffset) },
    facingRadians,
    cargoMassKilograms: reed ? 120 : 180,
  });
}

/** A deterministic mixed-force battle with symmetric specialist roles and 24/80/200 actors. */
export function createCombinedSkirmishScenario(
  size: CombinedSkirmishSize = 24,
  {
    bowCommitment = false,
    bowPosition = 'standard',
  }: { readonly bowCommitment?: boolean; readonly bowPosition?: CombinedBowPosition } = {},
): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const animals: AnimalInitialization[] = [];
  const vehicles: VehicleInitialization[] = [];
  const ordinaryHumansPerFaction = size / 2 - 7;
  const bowCount = size === 24 ? 2 : size === 80 ? 8 : 24;
  const lineCount = ordinaryHumansPerFaction - bowCount;
  const wideBows = size === 80 && !bowCommitment && bowPosition === 'wide';

  for (const factionId of ['reed', 'hill'] as const) {
    const facingRadians = factionId === 'reed' ? Math.PI : 0;
    const bowOffsetXMeters = wideBows && factionId === 'reed' ? 10 : 0;
    addFormationRows({ entities, groups }, factionId, 'line', lineCount, facingRadians);
    addFormationRows(
      { entities, groups },
      factionId,
      'bow',
      bowCount,
      facingRadians,
      bowOffsetXMeters,
    );
    addSpecialists({ entities, groups }, animals, vehicles, factionId);
  }

  return {
    schemaVersion: 1,
    scenarioId: `m5-combined-skirmish-${size}${wideBows ? '-wide-bows' : ''}`,
    rulesetId: bowCommitment ? BOW_COMMITMENT_RULESET_ID : COMBINED_SKIRMISH_RULESET_ID,
    seed: 150_500 + size,
    tickHz: TICK_HZ,
    arenaBoundsMeters: BOUNDS,
    factionIds: ['reed', 'hill'],
    entities,
    groups,
    contactPolicy: 'line-of-sight',
    terrain: levelTerrain(),
    environment: createWeatherDefinition('daylight'),
    fire: {
      patches: [
        {
          patchId: 'combined-distant-hearth',
          positionMeters: { x: 38, z: 32 },
          radiusMeters: 1.2,
          materialId: 'timber',
          initialFuelFraction: 0.4,
          initialMoistureFraction: 0.25,
          ignitionTick: 3_500,
        },
      ],
    },
    obstacles: APPROACH_COVER.map((obstacle) => structuredClone(obstacle)),
    animals,
    vehicles,
    dogHandlers: [
      { handlerEntityId: COMBINED_REED_HANDLER_ID, dogEntityId: COMBINED_REED_DOG_ID },
      { handlerEntityId: COMBINED_HILL_HANDLER_ID, dogEntityId: COMBINED_HILL_DOG_ID },
    ],
    skirmish: {
      aiFactionIds: ['hill'],
      timeLimitTicks: 3_600,
      breakGraceTicks: 450,
      breakSteadyFraction: 0.25,
    },
  };
}

/** Opt-in playable mixed battle with targeted mounted Attack. */
export function createCombinedSharedAttackScenario({ seed }: { seed?: number } = {}): Scenario {
  const scenario = createCombinedSkirmishScenario(24);
  return {
    ...scenario,
    rulesetId: COMBINED_SHARED_ATTACK_RULESET_ID,
    seed: seed ?? scenario.seed,
  };
}

/** The authored 24-actor mixed battle with opt-in foot engagement modes. */
export function createCombinedEngagementModeScenario(options: { seed?: number } = {}): Scenario {
  return {
    ...createCombinedSharedAttackScenario(options),
    rulesetId: COMBINED_ENGAGEMENT_MODE_RULESET_ID,
  };
}

/** Wound response and critical outcomes in the same authored 24-actor mixed battle. */
export function createCombinedWoundScenario(options: { seed?: number } = {}): Scenario {
  return {
    ...createCombinedEngagementModeScenario(options),
    rulesetId: COMBINED_WOUND_RULESET_ID,
  };
}
