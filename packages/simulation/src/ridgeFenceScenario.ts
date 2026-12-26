import {
  TICK_HZ,
  type EquipmentLoadout,
  type LivingEntity,
  type Scenario,
} from '../../contracts/src/index.js';
import { WEATHER_V2_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const RIDGE_FENCE_LINE_PRESETS = ['intact', 'wounded', 'gap'] as const;
export type RidgeFenceLinePreset = (typeof RIDGE_FENCE_LINE_PRESETS)[number];

export const RIDGE_FENCE_OBSTACLE_ID = 'ridge-fence-cover';

const SEED = 130_202;
const BOUNDS = { minX: -20, maxX: 20, minZ: -22, maxZ: 22 } as const;
const FENCE_BASE_ELEVATION_METERS = 2.4;

const SHIELDWALL_LOADOUT: EquipmentLoadout = {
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

function smoothstep(value: number): number {
  const bounded = Math.min(1, Math.max(0, value));
  return bounded * bounded * (3 - 2 * bounded);
}

function tent(offset: number, halfWidth: number): number {
  return Math.max(0, 1 - Math.abs(offset) / halfWidth);
}

function terrainHeight(x: number, z: number): number {
  const northernRise = 2.4 * smoothstep((z + 14) / 19);
  const bowLaneCrownFactor = x > 3 ? 0.32 : 1;
  const unevenCrown =
    (1.25 + 0.38 * Math.cos((x + 4) * 0.42)) * bowLaneCrownFactor * tent(z - 1, 6.5);
  return northernRise + unevenCrown;
}

function condition(wounded: boolean): NonNullable<LivingEntity['condition']> {
  return {
    stamina: 1,
    morale: 0.85,
    wounds: wounded
      ? [
          {
            woundId: 'reed-wall-2-left-arm-cut',
            region: 'left-arm',
            kind: 'cut',
            severity: 0.28,
          },
          {
            woundId: 'reed-wall-2-right-leg-blunt',
            region: 'right-leg',
            kind: 'blunt',
            severity: 0.34,
          },
        ]
      : [],
    bloodLossFraction: 0,
    incapacitated: false,
  };
}

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
  equipment: EquipmentLoadout,
  leader: boolean,
  wounded = false,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: structuredClone(equipment),
    condition: condition(wounded),
    leadershipExpertise: leader ? 0.8 : 0,
    ...(leader ? { leadershipRoleId: 'norse-retinue-leader' } : {}),
    ...(equipment.ranged ? { ammunition: { arrowsRemaining: 18 } } : {}),
  };
}

/** A 12v12 qualification battle over a ridge, with one protected and one exposed bow lane. */
export function createRidgeFenceScenario(line: RidgeFenceLinePreset = 'intact'): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];

  for (const factionId of ['reed', 'hill']) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? Math.PI : 0;
    const wallIds = Array.from({ length: 8 }, (_, index) => `${factionId}-wall-${index + 1}`);
    const hasGap = line === 'gap' && reed;
    const survivingWallIds = hasGap
      ? wallIds.filter((entityId) => entityId !== 'reed-wall-2')
      : wallIds;
    const reserveIds = Array.from({ length: 4 }, (_, index) => `${factionId}-reserve-${index + 1}`);

    for (const [index, entityId] of wallIds.entries()) {
      if (hasGap && entityId === 'reed-wall-2') continue;
      entities.push(
        warrior(
          entityId,
          factionId,
          -4 + (index - 3.5) * 0.75,
          reed ? 6.5 : -10.5,
          facingRadians,
          SHIELDWALL_LOADOUT,
          index === 4,
          line === 'wounded' && entityId === 'reed-wall-2',
        ),
      );
    }

    for (const [index, entityId] of reserveIds.entries()) {
      entities.push(
        warrior(
          entityId,
          factionId,
          8.5 + (index - 1.5),
          reed ? 12.5 : -14,
          facingRadians,
          BOW_LOADOUT,
          index === 1,
        ),
      );
    }

    groups.push(
      {
        groupId: `${factionId}-wall`,
        factionId,
        memberIds: survivingWallIds,
        initialOrder: { kind: reed ? 'hold' : 'engage' },
        initialFormation: {
          filesPerRank: survivingWallIds.length,
          facingRadians,
          stance: 'shieldwall',
        },
        ...(hasGap ? { initialFormationSpacing: 'authored' as const } : {}),
      },
      {
        groupId: `${factionId}-reserve`,
        factionId,
        memberIds: reserveIds,
        initialOrder: { kind: 'shoot' },
        initialFormation: { filesPerRank: 4, facingRadians },
      },
    );
  }

  const terrain = sampleTerrain(BOUNDS, 20, 22, terrainHeight, (x, z) => {
    if (Math.abs(z - 1) < 4.5 && x < 3) return { surface: 'earth', vegetation: 'scrub' };
    if (z > 8 && x > 4.5) return { surface: 'earth' };
    return { surface: 'grass' };
  });

  return applyTerrain(
    {
      schemaVersion: 1,
      scenarioId: `ridge-fence-${line}`,
      rulesetId: WEATHER_V2_RULESET_ID,
      seed: SEED,
      tickHz: TICK_HZ,
      arenaBoundsMeters: BOUNDS,
      factionIds: ['reed', 'hill'],
      entities,
      groups,
      contactPolicy: 'line-of-sight',
      skirmish: {
        aiFactionIds: ['hill'],
        timeLimitTicks: 2_250,
        breakGraceTicks: 300,
        breakSteadyFraction: 0.3,
      },
      terrain,
      environment: createWeatherDefinition('daylight'),
      obstacles: [
        {
          obstacleId: RIDGE_FENCE_OBSTACLE_ID,
          boundsMeters: { minX: 5.3, maxX: 11.7, minZ: 9, maxZ: 9.6 },
          baseElevationMeters: FENCE_BASE_ELEVATION_METERS,
          heightMeters: 0.9,
        },
      ],
    },
    terrain,
  );
}
