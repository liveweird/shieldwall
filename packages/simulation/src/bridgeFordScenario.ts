import type {
  ArenaObstacle,
  GroundPointMeters,
  MoveWaypoint,
  Scenario,
  TerrainCell,
} from '../../contracts/src/index.js';
import { createTerrainGateScenario } from './terrainGateScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const BRIDGE_FORD_SCENARIO_ID = 'bridge-and-ford';
export const BRIDGE_FORD_GROUP_ID = 'reed-crossing-line';
export const BRIDGE_FORD_PARAPET_PREFIX = 'bridge-ford-parapet-';
export const BRIDGE_FORD_CAUSEWAY_ELEVATION = 0.25;
export const BRIDGE_FORD_CAUSEWAY_BOUNDS = { minX: -7.5, maxX: -4.5, minZ: -4.5, maxZ: 4.5 };

type Crossing = 'causeway' | 'ford';
type Route = readonly [GroundPointMeters, ...MoveWaypoint[]];

const NORTH_ASSEMBLY: MoveWaypoint = { x: 0, z: 11, facingRadians: 0 };
const BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
const CAUSEWAY_CENTER_X = -6;
const FORD_CENTER_X = 6;
const BANK_RUN_METERS = 3;
const RIVER_HALF_WIDTH = BRIDGE_FORD_CAUSEWAY_BOUNDS.maxZ;
const DEEP_BED_METERS = -1.4;
const FORD_BED_METERS = -0.32;

export const BRIDGE_FORD_ROUTES: Readonly<Record<Crossing, Route>> = {
  causeway: [
    { x: CAUSEWAY_CENTER_X, z: -6 },
    { x: CAUSEWAY_CENTER_X, z: 6, facingRadians: 0 },
    NORTH_ASSEMBLY,
  ],
  ford: [{ x: FORD_CENTER_X, z: -6 }, { x: FORD_CENTER_X, z: 6, facingRadians: 0 }, NORTH_ASSEMBLY],
};

function isCauseway(x: number): boolean {
  const { minX, maxX } = BRIDGE_FORD_CAUSEWAY_BOUNDS;
  return x >= minX && x <= maxX;
}

function terrainHeight(x: number, z: number): number {
  const bankHeight = BRIDGE_FORD_CAUSEWAY_ELEVATION;
  if (isCauseway(x)) return bankHeight;
  const channel = Math.min(1, Math.max(0, (RIVER_HALF_WIDTH - Math.abs(z)) / BANK_RUN_METERS));
  const ford = Math.min(1, Math.max(0, (3.5 - Math.abs(x - FORD_CENTER_X)) / 1.5));
  const shoal =
    0.42 * Math.max(0, 1 - Math.abs(x + 11) / 2.5) * Math.max(0, 1 - Math.abs(z - 0.5) / 2);
  const bed = DEEP_BED_METERS + (FORD_BED_METERS - DEEP_BED_METERS) * ford + shoal;
  return bankHeight + (bed - bankHeight) * channel;
}

function terrainCell(x: number, z: number): TerrainCell {
  const bankDistance = Math.abs(z);
  if (bankDistance < RIVER_HALF_WIDTH) {
    if (isCauseway(x)) return { surface: 'earth' };
    return {
      surface: bankDistance > 3.25 && Math.abs(x - FORD_CENTER_X) > 2 ? 'mud' : 'stone',
      waterSurfaceMeters: 0,
    };
  }
  const approachX = Math.max(0, Math.min(6, (11 - bankDistance) * 1.2));
  if (Math.abs(Math.abs(x) - approachX) < 1.5) return { surface: 'earth' };
  if (bankDistance < 5.5) return { surface: 'mud' };
  return { surface: 'grass' };
}

function causewayParapets(): ArenaObstacle[] {
  const { minX, maxX, minZ, maxZ } = BRIDGE_FORD_CAUSEWAY_BOUNDS;
  return [
    { side: 'west', minX, maxX: minX + 0.2 },
    { side: 'east', minX: maxX - 0.2, maxX },
  ].map(({ side, minX, maxX }) => ({
    obstacleId: `${BRIDGE_FORD_PARAPET_PREFIX}${side}`,
    boundsMeters: { minX, maxX, minZ, maxZ },
    baseElevationMeters: BRIDGE_FORD_CAUSEWAY_ELEVATION,
    heightMeters: 0.7,
  }));
}

/** Two routes across one channel. The dry causeway is solid terrain. */
export function createBridgeFordScenario(seed = 130_204): Scenario {
  const source = createTerrainGateScenario('single');
  const line = source.groups.find(({ groupId }) => groupId === 'reed-south-line')!;
  const watch = source.groups.find(({ groupId }) => groupId === 'hill-bank-watch')!;
  const memberIds = line.memberIds.map((_, index) => `${BRIDGE_FORD_GROUP_ID}-${index + 1}`);
  const terrain = sampleTerrain(BOUNDS, 64, 64, terrainHeight, terrainCell);
  const reed = line.memberIds.map((id, index) => ({
    ...source.entities.find(({ entityId }) => entityId === id)!,
    entityId: memberIds[index],
    positionMeters: { x: (index - 0.5) * 0.85, y: 0, z: -11 },
    facingRadians: 0,
  }));
  const sentry = source.entities.find(({ factionId }) => factionId === 'hill')!;
  return applyTerrain(
    {
      ...source,
      scenarioId: BRIDGE_FORD_SCENARIO_ID,
      seed,
      arenaBoundsMeters: BOUNDS,
      contactPolicy: 'line-of-sight',
      entities: [...reed, { ...sentry, positionMeters: { x: 13, y: 0, z: -13 } }],
      groups: [
        {
          ...line,
          groupId: BRIDGE_FORD_GROUP_ID,
          memberIds,
          initialFormation: { filesPerRank: 2, facingRadians: 0 },
          initialOrder: { kind: 'hold' },
        },
        { ...watch, initialOrder: { kind: 'hold' } },
      ],
      obstacles: causewayParapets(),
    },
    terrain,
  );
}
