import {
  TICK_HZ,
  type ArenaObstacle,
  type EquipmentLoadout,
  type LivingEntity,
  type Scenario,
  type TerrainCell,
} from '../../contracts/src/index.js';
import { COVER_ROUTING_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const BARRICADE_LAYOUTS = ['open', 'barricaded'] as const;
export type BarricadeLayout = (typeof BARRICADE_LAYOUTS)[number];

export const BARRICADE_OBSTACLE_ID = 'barricade-trial-barrier';
export const BARRICADE_DESTINATION = { x: 0, z: -8 } as const;
export const BARRICADE_OBSTACLE = {
  obstacleId: BARRICADE_OBSTACLE_ID,
  boundsMeters: { minX: -3.5, maxX: 3.5, minZ: -0.5, maxZ: 0.5 },
  heightMeters: 1.25,
} as const satisfies ArenaObstacle;

const DEFAULT_SEED = 130_207;
const BOUNDS = { minX: -18, maxX: 18, minZ: -18, maxZ: 18 } as const;
const WALL_SIZE = 6;

const SHIELDWALL_LOADOUT: EquipmentLoadout = {
  weaponProfileId: 'norse-spear',
  shieldProfileId: 'norse-round-shield',
};

function smoothstep(value: number): number {
  const bounded = Math.min(1, Math.max(0, value));
  return bounded * bounded * (3 - 2 * bounded);
}

function shoulder(x: number, center: number, halfWidth: number): number {
  return smoothstep(1 - Math.abs(x - center) / halfWidth);
}

function terrainHeight(x: number, z: number): number {
  // Keep the authored barrier footprint level while making its two shoulders recognizable.
  const nearBarrier = smoothstep(1 - Math.abs(z) / 5.5);
  const westShoulder = 0.48 * shoulder(x, -8, 3.2) * nearBarrier;
  const eastShoulder = 0.22 * shoulder(x, 7.2, 4.2) * nearBarrier;
  return westShoulder + eastShoulder;
}

function terrainCell(x: number, z: number): TerrainCell {
  if (Math.abs(z) < 2 && Math.abs(x) < 5) return { surface: 'earth' };
  if (x < -5 && Math.abs(z) < 6) return { surface: 'stone', vegetation: 'scrub' };
  if (x > 5 && Math.abs(z) < 7) return { surface: 'grass', vegetation: 'scrub' };
  return { surface: 'grass' };
}

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
  leader: boolean,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: structuredClone(SHIELDWALL_LOADOUT),
    condition: {
      stamina: 1,
      morale: 0.88,
      wounds: [],
      bloodLossFraction: 0,
      incapacitated: false,
    },
    leadershipExpertise: leader ? 0.8 : 0,
    ...(leader ? { leadershipRoleId: 'norse-retinue-leader' } : {}),
  };
}

/** A compact infantry movement trial with a low, solid barrier across the direct lane. */
export function createBarricadeScenario(
  layout: BarricadeLayout = 'barricaded',
  seed: number = DEFAULT_SEED,
): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];

  for (const factionId of ['reed', 'hill']) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? Math.PI : 0;
    const z = reed ? 12 : -12;
    const memberIds = Array.from(
      { length: WALL_SIZE },
      (_, index) => `${factionId}-wall-${index + 1}`,
    );
    for (const [index, entityId] of memberIds.entries()) {
      entities.push(
        warrior(
          entityId,
          factionId,
          (index - (WALL_SIZE - 1) / 2) * 0.75,
          z,
          facingRadians,
          index === 2,
        ),
      );
    }
    groups.push({
      groupId: `${factionId}-wall`,
      factionId,
      memberIds,
      initialOrder: { kind: 'hold' },
      initialFormation: { filesPerRank: WALL_SIZE, facingRadians, stance: 'shieldwall' },
    });
  }

  const terrain = sampleTerrain(BOUNDS, 36, 36, terrainHeight, terrainCell);
  return applyTerrain(
    {
      schemaVersion: 1,
      scenarioId: `barricade-trial-${layout}`,
      rulesetId: COVER_ROUTING_RULESET_ID,
      seed,
      tickHz: TICK_HZ,
      arenaBoundsMeters: BOUNDS,
      factionIds: ['reed', 'hill'],
      entities,
      groups,
      contactPolicy: 'line-of-sight',
      terrain,
      environment: createWeatherDefinition('daylight'),
      obstacles: layout === 'barricaded' ? [structuredClone(BARRICADE_OBSTACLE)] : [],
      skirmish: {
        aiFactionIds: ['hill'],
        timeLimitTicks: 1_800,
        breakGraceTicks: 300,
        breakSteadyFraction: 0.25,
      },
    },
    terrain,
  );
}
