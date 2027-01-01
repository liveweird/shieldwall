import type {
  ArenaObstacle,
  GroundPointMeters,
  MoveWaypoint,
  Scenario,
  TerrainCell,
} from '../../contracts/src/index.js';
import { createTerrainGateScenario } from './terrainGateScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const OLD_CEMETERY_SCENARIO_ID = 'old-cemetery';
export const OLD_CEMETERY_GROUP_ID = 'reed-churchyard-line';
export const OLD_CEMETERY_CHAPEL_ID = 'old-cemetery-chapel';
export const OLD_CEMETERY_WALL_PREFIX = 'old-cemetery-wall-';
export const OLD_CEMETERY_PIER_PREFIX = 'old-cemetery-pier-';
export const OLD_CEMETERY_GRAVE_PREFIX = 'old-cemetery-grave-';
export const OLD_CEMETERY_START = { x: 0, z: -12 } as const;
export const OLD_CEMETERY_DESTINATION = { x: 0, z: 5, facingRadians: 0 } as const;

const BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
const GROUND_METERS = 0.24;
const NORTH = 0;
const CHAPEL_PATH_X = -6.5;
const GRAVE_PATH_X = 4.3;
const INSIDE_GATE = { x: 0, z: -5 } as const;

type Approach = 'chapel' | 'graves';
type CemeteryRoute = readonly [GroundPointMeters, ...MoveWaypoint[]];

export const OLD_CEMETERY_ROUTES: Readonly<Record<Approach, CemeteryRoute>> = {
  chapel: [
    INSIDE_GATE,
    { x: CHAPEL_PATH_X, z: -5, facingRadians: NORTH },
    { x: CHAPEL_PATH_X, z: 5, facingRadians: NORTH },
    OLD_CEMETERY_DESTINATION,
  ],
  graves: [
    INSIDE_GATE,
    { x: GRAVE_PATH_X, z: -5, facingRadians: NORTH },
    { x: GRAVE_PATH_X, z: 5, facingRadians: NORTH },
    OLD_CEMETERY_DESTINATION,
  ],
};

function terrainHeight(x: number): number {
  return GROUND_METERS + Math.max(0, Math.abs(x) - 13) * 0.12;
}

function terrainCell(x: number, z: number): TerrainCell {
  const entry = Math.abs(x) < 1.4 && z < -4;
  const crossPath = x > -7.7 && x < 5.5 && Math.abs(Math.abs(z) - 5) < 1.15;
  const chapelPath = Math.abs(x - CHAPEL_PATH_X) < 1.15 && Math.abs(z) < 5;
  const gravePath = Math.abs(x - GRAVE_PATH_X) < 1.05 && Math.abs(z) < 5;
  if (entry || crossPath || chapelPath || gravePath) return { surface: 'earth' };
  if (x < -11.2 && z > -5.5 && z < 5.5) return { surface: 'grass', vegetation: 'woodland' };
  if (x > 11.6 && Math.abs(z + 4) < 2.8) return { surface: 'grass', vegetation: 'scrub' };
  return { surface: 'grass' };
}

function obstacle(
  obstacleId: string,
  boundsMeters: ArenaObstacle['boundsMeters'],
  heightMeters: number,
): ArenaObstacle {
  return { obstacleId, boundsMeters, baseElevationMeters: GROUND_METERS, heightMeters };
}

function churchyardObstacles(): ArenaObstacle[] {
  const wall = OLD_CEMETERY_WALL_PREFIX;
  const pier = OLD_CEMETERY_PIER_PREFIX;
  const graves = [
    { side: 'inner', minX: 1.9, maxX: 3 },
    { side: 'outer', minX: 5.6, maxX: 6.7 },
  ].flatMap(({ side, minX, maxX }) =>
    [-3, -1.7, 0.5, 1.8].map((minZ, index) =>
      obstacle(
        `${OLD_CEMETERY_GRAVE_PREFIX}${side}-${index + 1}`,
        { minX, maxX, minZ, maxZ: minZ + 1.15 },
        index % 2 === 0 ? 0.56 : 0.43,
      ),
    ),
  );
  return [
    obstacle(OLD_CEMETERY_CHAPEL_ID, { minX: -3.6, maxX: 0.6, minZ: -3, maxZ: 3 }, 4.2),
    obstacle(`${wall}south-west`, { minX: -9.6, maxX: -2.2, minZ: -7.5, maxZ: -6.75 }, 2),
    obstacle(`${pier}west`, { minX: -2.2, maxX: -1.4, minZ: -7.65, maxZ: -6.6 }, 2.2),
    obstacle(`${pier}east`, { minX: 1.4, maxX: 2.2, minZ: -7.65, maxZ: -6.6 }, 2.2),
    obstacle(`${wall}south-east`, { minX: 2.2, maxX: 9.6, minZ: -7.5, maxZ: -6.75 }, 2),
    obstacle(`${wall}west`, { minX: -9.6, maxX: -8.85, minZ: -6.75, maxZ: 7.6 }, 2),
    obstacle(`${wall}east`, { minX: 8.85, maxX: 9.6, minZ: -6.75, maxZ: 7.6 }, 2),
    obstacle(`${wall}north`, { minX: -9.6, maxX: 9.6, minZ: 7.6, maxZ: 8.35 }, 2),
    ...graves,
  ];
}

/** An enclosed churchyard with a shared entrance and two paths around a closed chapel. */
export function createOldCemeteryScenario(seed = 130_427): Scenario {
  const source = createTerrainGateScenario('single');
  const line = source.groups.find(({ groupId }) => groupId === 'reed-south-line')!;
  const watch = source.groups.find(({ groupId }) => groupId === 'hill-bank-watch')!;
  const memberIds = line.memberIds.map((_, index) => `${OLD_CEMETERY_GROUP_ID}-${index + 1}`);
  const reed = line.memberIds.map((id, index) => ({
    ...source.entities.find(({ entityId }) => entityId === id)!,
    entityId: memberIds[index],
    positionMeters: { ...OLD_CEMETERY_START, x: (index - 0.5) * 0.85, y: GROUND_METERS },
    facingRadians: NORTH,
  }));
  const sentry = source.entities.find(({ factionId }) => factionId === 'hill')!;
  const sentryId = 'hill-churchyard-sentry';
  return applyTerrain(
    {
      ...source,
      scenarioId: OLD_CEMETERY_SCENARIO_ID,
      seed,
      arenaBoundsMeters: BOUNDS,
      entities: [
        ...reed,
        {
          ...sentry,
          entityId: sentryId,
          positionMeters: { x: 7.9, y: GROUND_METERS, z: 4.2 },
          facingRadians: (5 * Math.PI) / 4,
        },
      ],
      groups: [
        { ...line, groupId: OLD_CEMETERY_GROUP_ID, memberIds, initialOrder: { kind: 'hold' } },
        {
          ...watch,
          groupId: 'hill-churchyard-watch',
          memberIds: [sentryId],
          initialOrder: { kind: 'hold' },
        },
      ],
      obstacles: churchyardObstacles(),
    },
    sampleTerrain(BOUNDS, 64, 64, terrainHeight, terrainCell),
  );
}
