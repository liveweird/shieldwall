import {
  TICK_HZ,
  type GroundPointMeters,
  type Scenario,
  type TerrainCell,
} from '../../contracts/src/index.js';
import { createRidgeFenceScenario } from './ridgeFenceScenario.js';
import { WEATHER_V2_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const FLANKING_APPROACHES = ['open', 'sheltered'] as const;
export type FlankingApproach = (typeof FLANKING_APPROACHES)[number];

export const FLANKING_WAYPOINTS: Readonly<Record<FlankingApproach, GroundPointMeters>> = {
  open: { x: -14, z: 12 },
  sheltered: { x: 14, z: 12 },
};

export const FLANKING_CONTACT_POINT: GroundPointMeters = { x: 0, z: 12 };
export const FLANKING_TREE_ID = 'flanking-trial-tree';
export const FLANKING_BUILDING_ID = 'flanking-trial-building';

const SEED = 130_204;
const BOUNDS = { minX: -24, maxX: 24, minZ: -24, maxZ: 24 } as const;

function terrainHeight(x: number, z: number): number {
  const eastRise = Math.max(0, 1 - Math.abs(x - 10) / 14);
  const approachRise = Math.max(0, 1 - Math.abs(z - 10) / 18);
  return 0.8 * eastRise * approachRise;
}

function terrainCell(x: number, z: number): TerrainCell {
  if (x >= 4 && x < 6 && z >= 16 && z < 18) return { surface: 'earth', vegetation: 'woodland' };
  if (x >= 6 && x < 16 && z >= 0 && z < 10) return { surface: 'earth' };
  return { surface: 'grass' };
}

/** Matched 12v12 approaches compare an exposed lane with solid and vegetative cover. */
export function createFlankingScenario(approach: FlankingApproach = 'open'): Scenario {
  const source = createRidgeFenceScenario('wounded');
  const terrain = sampleTerrain(BOUNDS, 24, 24, terrainHeight, terrainCell);

  const entities = source.entities.map((entity) => {
    const [, role, ordinal = '1'] = entity.entityId.split('-');
    const index = Number(ordinal) - 1;
    const reed = entity.factionId === 'reed';
    const wall = role === 'wall';
    return {
      ...entity,
      condition: {
        ...entity.condition!,
        wounds:
          entity.entityId === 'reed-wall-2'
            ? entity.condition!.wounds.filter(({ region }) => region === 'right-leg')
            : entity.condition!.wounds,
      },
      positionMeters: {
        x: wall ? (index - 3.5) * 0.75 : reed ? -7.5 + index : -12.5 + index,
        y: 0,
        z: wall ? (reed ? 18 : -9.5) : reed ? 21.5 : -12.5,
      },
    };
  });

  return applyTerrain(
    {
      ...source,
      scenarioId: `flanking-trial-${approach}`,
      rulesetId: WEATHER_V2_RULESET_ID,
      seed: SEED,
      tickHz: TICK_HZ,
      arenaBoundsMeters: BOUNDS,
      entities,
      groups: source.groups.map((group) => ({
        ...group,
        initialOrder: group.groupId === 'reed-wall' ? { kind: 'hold' } : group.initialOrder,
      })),
      terrain,
      environment: createWeatherDefinition('daylight'),
      obstacles: [
        {
          obstacleId: FLANKING_TREE_ID,
          boundsMeters: { minX: 4, maxX: 5, minZ: 15.5, maxZ: 16.5 },
          heightMeters: 3.2,
        },
        {
          obstacleId: FLANKING_BUILDING_ID,
          boundsMeters: { minX: 7, maxX: 15, minZ: 1, maxZ: 10 },
          heightMeters: 4.5,
        },
      ],
      skirmish: {
        ...source.skirmish!,
        aiFactionIds: ['hill'],
        timeLimitTicks: 2_250,
        breakGraceTicks: 300,
      },
    },
    terrain,
  );
}
