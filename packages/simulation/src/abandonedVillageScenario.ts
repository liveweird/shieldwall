import type {
  ArenaObstacle,
  GroundPointMeters,
  MoveWaypoint,
  Scenario,
  TerrainCell,
} from '../../contracts/src/index.js';
import { createTerrainGateScenario } from './terrainGateScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const ABANDONED_VILLAGE_SCENARIO_ID = 'abandoned-village';
export const ABANDONED_VILLAGE_GROUP_ID = 'reed-village-line';
export const ABANDONED_VILLAGE_WALL_PREFIX = 'abandoned-village-wall-';
export const ABANDONED_VILLAGE_RUBBLE_PREFIX = 'abandoned-village-rubble-';
export const ABANDONED_VILLAGE_START = { x: 0, z: -12 } as const;
export const ABANDONED_VILLAGE_GREEN = { x: 0, z: 7, facingRadians: 0 } as const;

const BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
const GROUND_METERS = 0.22;
const NORTH = 0;
const YARD_X = -6.3;

type Approach = 'lane' | 'yard';
type VillageRoute = readonly [GroundPointMeters, ...MoveWaypoint[]];

export const ABANDONED_VILLAGE_ROUTES: Readonly<Record<Approach, VillageRoute>> = {
  lane: [{ x: ABANDONED_VILLAGE_GREEN.x, z: ABANDONED_VILLAGE_GREEN.z }],
  yard: [
    { x: YARD_X, z: -8 },
    { x: YARD_X, z: -1, facingRadians: NORTH },
    { x: -10.7, z: -1, facingRadians: NORTH },
    { x: -10.7, z: 4.7, facingRadians: NORTH },
    ABANDONED_VILLAGE_GREEN,
  ],
};

function terrainHeight(x: number): number {
  return GROUND_METERS + Math.max(0, Math.abs(x) - 13) * 0.18;
}

function terrainCell(x: number, z: number): TerrainCell {
  const isLane = Math.abs(x) < 2.2;
  const isGreen = Math.abs(x + 2.5) < 8 && z > 4 && z < 9;
  const southApproach = Math.abs(x - YARD_X) < 1.4 && z < -5.5 && z > -10;
  const yard = x > -9.6 && x < -3.35 && z > -5.5 && z < 3.2;
  if (isLane || isGreen || southApproach || yard) return { surface: 'earth' };
  if (x < -12.2 && Math.abs(z) < 6.8) return { surface: 'grass', vegetation: 'scrub' };
  if (x > 9.1 && z > -6 && z < 4.4) return { surface: 'grass', vegetation: 'scrub' };
  return { surface: 'grass' };
}

function obstacle(
  obstacleId: string,
  boundsMeters: ArenaObstacle['boundsMeters'],
  heightMeters: number,
): ArenaObstacle {
  return { obstacleId, boundsMeters, baseElevationMeters: GROUND_METERS, heightMeters };
}

function ruins(): ArenaObstacle[] {
  const wall = ABANDONED_VILLAGE_WALL_PREFIX;
  const rubble = ABANDONED_VILLAGE_RUBBLE_PREFIX;
  return [
    obstacle(`${wall}yard-south-west`, { minX: -9.6, maxX: -7.65, minZ: -5.5, maxZ: -4.75 }, 1.65),
    obstacle(
      `${rubble}yard-south-east`,
      { minX: -4.95, maxX: -3.35, minZ: -5.5, maxZ: -4.75 },
      0.62,
    ),
    obstacle(`${wall}yard-east`, { minX: -4.05, maxX: -3.35, minZ: -4.75, maxZ: 2.4 }, 2.05),
    obstacle(`${wall}yard-north`, { minX: -9.6, maxX: -3.35, minZ: 2.4, maxZ: 3.2 }, 2.12),
    obstacle(
      `${rubble}yard-west-south`,
      { minX: -9.6, maxX: -8.85, minZ: -4.75, maxZ: -2.5 },
      0.65,
    ),
    obstacle(`${rubble}yard-west-north`, { minX: -9.6, maxX: -8.85, minZ: 0.5, maxZ: 2.4 }, 0.45),
    obstacle(`${wall}house-east`, { minX: 7.7, maxX: 8.35, minZ: -4.8, maxZ: 1.4 }, 1.6),
    obstacle(`${wall}house-south`, { minX: 4.4, maxX: 7.7, minZ: -4.8, maxZ: -4.1 }, 1.05),
    obstacle(`${rubble}house-north`, { minX: 4.4, maxX: 7.7, minZ: 0.7, maxZ: 1.4 }, 0.5),
  ];
}

/** An exposed lane and a screened, breached yard lead to the same village green. */
export function createAbandonedVillageScenario(seed = 130_417): Scenario {
  const source = createTerrainGateScenario('single');
  const line = source.groups.find(({ groupId }) => groupId === 'reed-south-line')!;
  const watch = source.groups.find(({ groupId }) => groupId === 'hill-bank-watch')!;
  const memberIds = line.memberIds.map((_, index) => `${ABANDONED_VILLAGE_GROUP_ID}-${index + 1}`);
  const reed = line.memberIds.map((id, index) => ({
    ...source.entities.find(({ entityId }) => entityId === id)!,
    entityId: memberIds[index],
    positionMeters: { ...ABANDONED_VILLAGE_START, x: (index - 0.5) * 0.85, y: 0 },
    facingRadians: NORTH,
  }));
  const sentry = source.entities.find(({ factionId }) => factionId === 'hill')!;
  return applyTerrain(
    {
      ...source,
      scenarioId: ABANDONED_VILLAGE_SCENARIO_ID,
      seed,
      arenaBoundsMeters: BOUNDS,
      entities: [
        ...reed,
        { ...sentry, positionMeters: { x: 0, y: 0, z: 12.5 }, facingRadians: Math.PI },
      ],
      groups: [
        {
          ...line,
          groupId: ABANDONED_VILLAGE_GROUP_ID,
          memberIds,
          initialOrder: { kind: 'hold' },
        },
        { ...watch, initialOrder: { kind: 'hold' } },
      ],
      obstacles: ruins(),
    },
    sampleTerrain(BOUNDS, 64, 64, terrainHeight, terrainCell),
  );
}
