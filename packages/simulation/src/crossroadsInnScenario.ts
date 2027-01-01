import type {
  ArenaObstacle,
  GroundPointMeters,
  Scenario,
  TerrainCell,
} from '../../contracts/src/index.js';
import { createCliffHamletScenario } from './cliffHamletScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const CROSSROADS_INN_SCENARIO_ID = 'crossroads-inn';
export const CROSSROADS_INN_BUILDING_ID = 'crossroads-inn-building';
export const CROSSROADS_INN_STABLE_ID = 'crossroads-inn-stable';
export const CROSSROADS_INN_WELL_ID = 'crossroads-inn-well';
export const CROSSROADS_INN_WALL_PREFIX = 'crossroads-inn-wall-';
export const CROSSROADS_INN_PIER_PREFIX = 'crossroads-inn-pier-';

type Approach = 'road' | 'yard';
type Route = readonly [GroundPointMeters, ...GroundPointMeters[]];

const JUNCTION: GroundPointMeters = { x: 0, z: 5.5 };

export const CROSSROADS_INN_ROUTES: Readonly<Record<Approach, Route>> = {
  road: [JUNCTION],
  yard: [{ x: 11.4, z: -16 }, { x: 11.4, z: -10 }, { x: 11.8, z: 4.1 }, JUNCTION],
};

const BOUNDS = { minX: -24, maxX: 24, minZ: -26, maxZ: 26 };
const GROUND_METERS = 0.35;
const DEFAULT_SEED = 130_224;

const STARTS: Readonly<Record<string, GroundPointMeters>> = {
  'reed-wall': { x: 0, z: -21 },
  'reed-reserve': { x: -7.5, z: -20 },
  'reed-archers': { x: 8.5, z: -22 },
  'hill-wall': { x: 0, z: 17.5 },
  'hill-reserve': { x: -7.5, z: 17 },
  'hill-archers': { x: 0, z: 12.5 },
};

function terrainHeight(x: number, z: number): number {
  const bank = Math.max(0, Math.abs(x + 1) - 19) * 0.14;
  const rise = Math.max(0, z - 10) * Math.max(0, 1 - Math.abs(x + 7) / 15) * 0.08;
  return GROUND_METERS + bank + rise;
}

function terrainCell(x: number, z: number): TerrainCell {
  const isRoad = Math.abs(x) < 3.4 || (z >= 2.4 && z < 6.6);
  const isYard = x >= 7.3 && x < 17.5 && z >= -14.1 && z < -3.5;
  const isTrack = x >= 10 && x < 13.3 && z >= -18 && z < 2.4;
  if (isRoad || isYard || isTrack) return { surface: 'earth' };
  if (x < -16 && z < -4) return { surface: 'grass', vegetation: 'scrub' };
  return { surface: 'grass' };
}

function obstacle(
  obstacleId: string,
  boundsMeters: ArenaObstacle['boundsMeters'],
  heightMeters: number,
): ArenaObstacle {
  return { obstacleId, boundsMeters, baseElevationMeters: GROUND_METERS, heightMeters };
}

export function createCrossroadsInnScenario(seed = DEFAULT_SEED): Scenario {
  const source = createCliffHamletScenario(seed);
  const terrain = sampleTerrain(BOUNDS, 48, 52, terrainHeight, terrainCell);
  const starts = new Map(
    source.groups.flatMap(({ groupId, memberIds, initialFormation }) =>
      memberIds.map((id, index) => {
        const { x, z } = STARTS[groupId];
        const spacing = initialFormation?.stance === 'shieldwall' ? 0.75 : 1;
        return [id, { x: x + (index - (memberIds.length - 1) / 2) * spacing, y: 0, z }] as const;
      }),
    ),
  );
  const obstacles = [
    obstacle(CROSSROADS_INN_BUILDING_ID, { minX: 3.5, maxX: 10, minZ: -3.5, maxZ: 1.5 }, 4.6),
    obstacle(CROSSROADS_INN_STABLE_ID, { minX: 14.6, maxX: 17.5, minZ: -10.8, maxZ: -3.5 }, 3.65),
    obstacle(CROSSROADS_INN_WELL_ID, { minX: 14.5, maxX: 16.1, minZ: -13.1, maxZ: -11.5 }, 0.95),
    obstacle(
      `${CROSSROADS_INN_WALL_PREFIX}west`,
      { minX: 7.3, maxX: 7.9, minZ: -14.1, maxZ: -3.5 },
      1.38,
    ),
    obstacle(
      `${CROSSROADS_INN_WALL_PREFIX}south-west`,
      { minX: 7.9, maxX: 9.25, minZ: -14.1, maxZ: -13.5 },
      1.38,
    ),
    obstacle(
      `${CROSSROADS_INN_PIER_PREFIX}south-west`,
      { minX: 9.25, maxX: 9.85, minZ: -14.1, maxZ: -13.5 },
      1.66,
    ),
    obstacle(
      `${CROSSROADS_INN_PIER_PREFIX}south-east`,
      { minX: 12.95, maxX: 13.55, minZ: -14.1, maxZ: -13.5 },
      1.66,
    ),
    obstacle(
      `${CROSSROADS_INN_WALL_PREFIX}south-east`,
      { minX: 13.55, maxX: 16.9, minZ: -14.1, maxZ: -13.5 },
      1.38,
    ),
    obstacle(
      `${CROSSROADS_INN_WALL_PREFIX}east`,
      { minX: 16.9, maxX: 17.5, minZ: -14.1, maxZ: -10.8 },
      1.38,
    ),
    obstacle(
      `${CROSSROADS_INN_PIER_PREFIX}exit-west`,
      { minX: 9.9, maxX: 10.5, minZ: -4.1, maxZ: -3.5 },
      1.66,
    ),
    obstacle(
      `${CROSSROADS_INN_PIER_PREFIX}exit-east`,
      { minX: 14, maxX: 14.6, minZ: -4.1, maxZ: -3.5 },
      1.66,
    ),
  ];
  return applyTerrain(
    {
      ...source,
      scenarioId: CROSSROADS_INN_SCENARIO_ID,
      arenaBoundsMeters: BOUNDS,
      terrain,
      obstacles,
      entities: source.entities.map((entity) => ({
        ...entity,
        positionMeters: starts.get(entity.entityId)!,
      })),
    },
    terrain,
  );
}
