import type {
  GroundPointMeters,
  MoveWaypoint,
  Scenario,
  TerrainCell,
} from '../../contracts/src/index.js';
import { createTerrainGateScenario } from './terrainGateScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const MARSH_BASIN_SCENARIO_ID = 'marsh-basin';
export const MARSH_BASIN_RANK_SCENARIO_ID = 'marsh-basin-rank';
export const MARSH_BASIN_GROUP_ID = 'reed-marsh-line';
export const MARSH_BASIN_START = { x: 0, z: -11 } as const;
export const MARSH_BASIN_ASSEMBLY = { x: 0, z: 11, facingRadians: 0 } as const;

const BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
const GRID_CELLS = 64;
const HALF_CELL_METERS = (BOUNDS.maxX - BOUNDS.minX) / GRID_CELLS / 2;
const NORTH = 0;
const DRY_GRADE = 0.26;
const POOL_BED = -1.32;
const MUD_BED = -0.32;
const MUD_LANE_X = 5;

type Crossing = 'firm' | 'mud';
type MarshRoute = readonly [GroundPointMeters, ...MoveWaypoint[]];

export const MARSH_BASIN_ROUTES: Readonly<Record<Crossing, MarshRoute>> = {
  firm: [
    { x: -5, z: -7.5 },
    { x: -7, z: 0, facingRadians: NORTH },
    { x: -5, z: 7.5, facingRadians: NORTH },
    MARSH_BASIN_ASSEMBLY,
  ],
  mud: [
    { x: MUD_LANE_X, z: -7.5 },
    { x: MUD_LANE_X, z: 7.5, facingRadians: NORTH },
    MARSH_BASIN_ASSEMBLY,
  ],
};

function clampFraction(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function firmRidgeX(z: number): number {
  return -7 + 2 * clampFraction(Math.abs(z) / 7.5);
}

function basinFraction(x: number, z: number): number {
  const shoreline = 6.15 + 0.8 * Math.sin(x * 0.36) + 0.48 * Math.cos(x * 0.79);
  return clampFraction((shoreline - Math.abs(z)) / 3.2) * clampFraction((13 - Math.abs(x)) / 3.2);
}

function scrubRise(x: number, z: number): number {
  return 1.22 - 0.59 * Math.hypot(x + 1.55, z * 0.61);
}

function terrainHeight(x: number, z: number): number {
  const firm = clampFraction((Math.abs(x - firmRidgeX(z)) - 1.55) / 2.2);
  const mud = clampFraction((3.75 - Math.abs(x - MUD_LANE_X)) / 1.8);
  const bed = POOL_BED + (MUD_BED - POOL_BED) * mud;
  const basin = DRY_GRADE + (bed - DRY_GRADE) * basinFraction(x, z) * firm;
  return Math.max(basin, scrubRise(x, z));
}

function terrainCell(x: number, z: number): TerrainCell {
  const height = terrainHeight(x, z);
  const lowX = x - HALF_CELL_METERS;
  const highX = x + HALF_CELL_METERS;
  const lowZ = z - HALF_CELL_METERS;
  const highZ = z + HALF_CELL_METERS;
  // Both cells sharing a submerged edge must carry the same plane. Use the same
  // millimetre precision as the heightfield vertices at each corner.
  const lowestCorner = Math.min(
    terrainHeight(lowX, lowZ),
    terrainHeight(highX, lowZ),
    terrainHeight(lowX, highZ),
    terrainHeight(highX, highZ),
  );
  if (Math.round(lowestCorner * 1000) < 0) return { surface: 'mud', waterSurfaceMeters: 0 };
  // The scrub occupies a real rise between the routes, outside both walking lanes.
  if (scrubRise(x, z) >= 0.36) return { surface: 'grass', vegetation: 'scrub' };
  if (height < 0.18) return { surface: 'mud' };
  if (Math.abs(z) < 8 && Math.abs(x - firmRidgeX(z)) < 1.55) return { surface: 'earth' };
  return { surface: 'grass' };
}

/** A dry ridge and an open muddy channel lead the same two-person line across a screened basin. */
export function createMarshBasinScenario(seed = 130_416): Scenario {
  const source = createTerrainGateScenario('single');
  const line = source.groups.find(({ groupId }) => groupId === 'reed-south-line')!;
  const watch = source.groups.find(({ groupId }) => groupId === 'hill-bank-watch')!;
  const memberIds = line.memberIds.map((_, index) => `${MARSH_BASIN_GROUP_ID}-${index + 1}`);
  const reed = line.memberIds.map((id, index) => ({
    ...source.entities.find(({ entityId }) => entityId === id)!,
    entityId: memberIds[index],
    positionMeters: { ...MARSH_BASIN_START, x: (index - 0.5) * 0.85, y: 0 },
    facingRadians: NORTH,
  }));
  const sentry = source.entities.find(({ factionId }) => factionId === 'hill')!;
  return applyTerrain(
    {
      ...source,
      scenarioId: MARSH_BASIN_SCENARIO_ID,
      seed,
      arenaBoundsMeters: BOUNDS,
      entities: [
        ...reed,
        { ...sentry, positionMeters: { x: 13, y: 0, z: 0 }, facingRadians: 1.5 * Math.PI },
      ],
      groups: [
        {
          ...line,
          groupId: MARSH_BASIN_GROUP_ID,
          memberIds,
          initialOrder: { kind: 'hold' },
        },
        { ...watch, initialOrder: { kind: 'hold' } },
      ],
    },
    sampleTerrain(BOUNDS, GRID_CELLS, GRID_CELLS, terrainHeight, terrainCell),
  );
}

/** Six warriors follow the existing ridge or mud route with ordinary move orders. */
export function createMarshBasinRankScenario(): Scenario {
  const scenario = createMarshBasinScenario();
  const line = scenario.groups[0];
  const prototype = scenario.entities[0];
  const filesPerRank = 3;
  const memberIds = Array.from({ length: 6 }, (_, index) => `${MARSH_BASIN_GROUP_ID}-${index + 1}`);
  const rank = memberIds.map((entityId, index) => ({
    ...structuredClone(prototype),
    entityId,
    positionMeters: {
      x: MARSH_BASIN_START.x + ((index % filesPerRank) - 1) * 0.85,
      y: prototype.positionMeters.y,
      z: MARSH_BASIN_START.z + (0.5 - Math.floor(index / filesPerRank)) * 0.85,
    },
  }));
  return applyTerrain(
    {
      ...scenario,
      scenarioId: MARSH_BASIN_RANK_SCENARIO_ID,
      entities: [...rank, ...scenario.entities.filter(({ factionId }) => factionId === 'hill')],
      groups: [
        { ...line, memberIds, initialFormation: { filesPerRank, facingRadians: NORTH } },
        ...scenario.groups.slice(1),
      ],
    },
    scenario.terrain!,
  );
}
