import {
  TICK_HZ,
  type EquipmentLoadout,
  type GroundPointMeters,
  type LivingEntity,
  type Scenario,
  type TerrainCell,
} from '../../contracts/src/index.js';
import { WEATHER_V2_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const CLIFF_HAMLET_SCENARIO_ID = 'cliff-hamlet';
export const CLIFF_HAMLET_REED_START: GroundPointMeters = { x: 0, z: -20 };
export const CLIFF_HAMLET_ASCENT_DESTINATION: GroundPointMeters = { x: 0, z: 10 };

const DEFAULT_SEED = 130_221;
const BOUNDS = { minX: -24, maxX: 24, minZ: -28, maxZ: 28 } as const;
const LOWER_GROUND_METERS = 0.6;
const PLATEAU_METERS = 8.6;

const SPEAR_LOADOUT: EquipmentLoadout = {
  weaponProfileId: 'norse-spear',
  shieldProfileId: 'norse-round-shield',
};

const AXE_LOADOUT: EquipmentLoadout = {
  weaponProfileId: 'norse-axe',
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

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function tent(offset: number, halfWidth: number): number {
  return Math.max(0, 1 - Math.abs(offset) / halfWidth);
}

function lowerRelief(x: number, z: number): number {
  if (z <= -10) return 0;
  const westCrest = 2.35 * tent(x + 14, 7) * tent(z + 3, 9);
  const eastCrest = 1.75 * tent(x - 15, 6) * tent(z + 1, 8);
  const eastHollow = 0.48 * tent(x - 8, 5) * tent(z + 5, 6);
  return westCrest + eastCrest - eastHollow;
}

function upperRelief(x: number, z: number): number {
  // Keep the tower pad and central courtyard level while the plateau shoulders remain legible.
  if ((x >= -14 && x <= -6 && z >= 13 && z <= 23) || Math.abs(x) <= 5) return 0;
  const westShoulder = 1.7 * tent(x + 17, 7) * tent(z - 10, 13);
  const eastShoulder = 1.15 * tent(x - 18, 7) * tent(z - 19, 10);
  const eastHollow = 0.62 * tent(x - 10, 7) * tent(z - 12, 9);
  return westShoulder + eastShoulder - eastHollow;
}

function cliffSeamShift(x: number): number {
  if (Math.abs(x) <= 3) return 0;
  if (x < 0) return 1.35 * tent(x + 15, 7) - 0.8 * tent(x + 7, 4);
  return -1.2 * tent(x - 10, 6) + 1.05 * tent(x - 19, 5);
}

function terrainHeight(x: number, z: number): number {
  if (Math.abs(x) <= 1.5) {
    if (z <= -14) return LOWER_GROUND_METERS;
    if (z < 4) return LOWER_GROUND_METERS + 8 * ((z + 14) / 18);
    return PLATEAU_METERS;
  }

  const low = LOWER_GROUND_METERS + lowerRelief(x, z);
  const high = PLATEAU_METERS + upperRelief(x, z);
  const cliffFront = 2 + cliffSeamShift(x);
  const cliffBack = cliffFront + 2;
  if (z <= cliffFront) return low;
  if (z >= cliffBack) return high;
  return low + (high - low) * clamp01((z - cliffFront) / (cliffBack - cliffFront));
}

function terrainCell(x: number, z: number): TerrainCell {
  if (Math.abs(x) < 2 && z >= -14 && z <= 12) return { surface: 'earth' };
  const cliffFront = 2 + cliffSeamShift(x);
  if (z > cliffFront - 1 && z < cliffFront + 3) return { surface: 'stone' };
  if (z >= 4 && (Math.abs(x) < 7 || (x < -5 && z > 12))) return { surface: 'stone' };
  if (z < -10 && Math.abs(x) > 5) return { surface: 'earth' };
  if ((x < -8 || x > 8) && z > -9 && z < 3) {
    return { surface: 'grass', vegetation: 'scrub' };
  }
  return { surface: 'grass' };
}

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
  equipment: EquipmentLoadout,
  leadershipRoleId?: 'norse-retinue-leader' | 'norse-hersir',
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: structuredClone(equipment),
    condition: {
      stamina: 1,
      morale: 0.9,
      wounds: [],
      bloodLossFraction: 0,
      incapacitated: false,
    },
    leadershipExpertise: leadershipRoleId === 'norse-hersir' ? 0.9 : leadershipRoleId ? 0.78 : 0,
    ...(leadershipRoleId ? { leadershipRoleId } : {}),
    ...(equipment.ranged ? { ammunition: { arrowsRemaining: 18 } } : {}),
  };
}

function addLine(
  entities: Scenario['entities'],
  groupId: string,
  factionId: string,
  count: number,
  center: GroundPointMeters,
  facingRadians: number,
  equipment: EquipmentLoadout,
  leadershipRoleId?: 'norse-retinue-leader' | 'norse-hersir',
  spacingMeters = 0.75,
): string[] {
  const memberIds = Array.from({ length: count }, (_, index) => `${groupId}-${index + 1}`);
  for (const [index, entityId] of memberIds.entries()) {
    entities.push(
      warrior(
        entityId,
        factionId,
        center.x + (index - (count - 1) / 2) * spacingMeters,
        center.z,
        facingRadians,
        equipment,
        index === Math.floor((count - 1) / 2) ? leadershipRoleId : undefined,
      ),
    );
  }
  return memberIds;
}

/** A playable ascent from a lower hamlet through one narrow ramp to a defended plateau. */
export function createCliffHamletScenario(seed: number = DEFAULT_SEED): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const reedWall = addLine(
    entities,
    'reed-wall',
    'reed',
    6,
    CLIFF_HAMLET_REED_START,
    0,
    SPEAR_LOADOUT,
    'norse-hersir',
  );
  const reedReserve = addLine(
    entities,
    'reed-reserve',
    'reed',
    3,
    { x: -8, z: -22 },
    0,
    AXE_LOADOUT,
    'norse-retinue-leader',
  );
  const reedArchers = addLine(
    entities,
    'reed-archers',
    'reed',
    3,
    { x: 8, z: -22 },
    0,
    BOW_LOADOUT,
    undefined,
    1,
  );
  const hillWall = addLine(
    entities,
    'hill-wall',
    'hill',
    6,
    { x: 0, z: 17 },
    Math.PI,
    SPEAR_LOADOUT,
    'norse-retinue-leader',
  );
  const hillReserve = addLine(
    entities,
    'hill-reserve',
    'hill',
    3,
    { x: -3, z: 23 },
    Math.PI,
    AXE_LOADOUT,
  );
  const hillArchers = addLine(
    entities,
    'hill-archers',
    'hill',
    3,
    { x: 9, z: 20 },
    Math.PI,
    BOW_LOADOUT,
    undefined,
    1,
  );

  groups.push(
    {
      groupId: 'reed-wall',
      factionId: 'reed',
      memberIds: reedWall,
      initialOrder: { kind: 'hold' },
      initialFormation: { filesPerRank: 6, facingRadians: 0, stance: 'shieldwall' },
    },
    {
      groupId: 'reed-reserve',
      factionId: 'reed',
      memberIds: reedReserve,
      initialOrder: { kind: 'hold' },
      initialFormation: { filesPerRank: 3, facingRadians: 0, stance: 'shieldwall' },
    },
    {
      groupId: 'reed-archers',
      factionId: 'reed',
      memberIds: reedArchers,
      initialOrder: { kind: 'shoot' },
      initialFormation: { filesPerRank: 3, facingRadians: 0 },
    },
    {
      groupId: 'hill-wall',
      factionId: 'hill',
      memberIds: hillWall,
      initialOrder: { kind: 'engage' },
      initialFormation: { filesPerRank: 6, facingRadians: Math.PI, stance: 'shieldwall' },
    },
    {
      groupId: 'hill-reserve',
      factionId: 'hill',
      memberIds: hillReserve,
      initialOrder: { kind: 'engage' },
      initialFormation: { filesPerRank: 3, facingRadians: Math.PI, stance: 'shieldwall' },
    },
    {
      groupId: 'hill-archers',
      factionId: 'hill',
      memberIds: hillArchers,
      initialOrder: { kind: 'shoot' },
      initialFormation: { filesPerRank: 3, facingRadians: Math.PI },
    },
  );

  const terrain = sampleTerrain(BOUNDS, 48, 56, terrainHeight, terrainCell);
  return applyTerrain(
    {
      schemaVersion: 1,
      scenarioId: CLIFF_HAMLET_SCENARIO_ID,
      rulesetId: WEATHER_V2_RULESET_ID,
      seed,
      tickHz: TICK_HZ,
      arenaBoundsMeters: BOUNDS,
      factionIds: ['reed', 'hill'],
      entities,
      groups,
      contactPolicy: 'line-of-sight',
      terrain,
      environment: createWeatherDefinition('daylight'),
      obstacles: [
        {
          obstacleId: 'cliff-hamlet-house-1',
          boundsMeters: { minX: -18, maxX: -13, minZ: -25, maxZ: -19 },
          baseElevationMeters: LOWER_GROUND_METERS,
          heightMeters: 3.8,
        },
        {
          obstacleId: 'cliff-hamlet-house-2',
          boundsMeters: { minX: 13, maxX: 18, minZ: -25, maxZ: -19 },
          baseElevationMeters: LOWER_GROUND_METERS,
          heightMeters: 3.6,
        },
        {
          obstacleId: 'cliff-hamlet-house-3',
          boundsMeters: { minX: -16, maxX: -10, minZ: -17, maxZ: -12 },
          baseElevationMeters: LOWER_GROUND_METERS,
          heightMeters: 4.1,
        },
        {
          obstacleId: 'cliff-hamlet-house-4',
          boundsMeters: { minX: 10, maxX: 16, minZ: -16, maxZ: -11 },
          baseElevationMeters: LOWER_GROUND_METERS,
          heightMeters: 3.9,
        },
        {
          obstacleId: 'cliff-hamlet-tower',
          boundsMeters: { minX: -13, maxX: -7, minZ: 14, maxZ: 22 },
          baseElevationMeters: PLATEAU_METERS,
          heightMeters: 8.2,
        },
      ],
      skirmish: {
        aiFactionIds: ['hill'],
        timeLimitTicks: 3_000,
        breakGraceTicks: 300,
        breakSteadyFraction: 0.25,
      },
    },
    terrain,
  );
}
