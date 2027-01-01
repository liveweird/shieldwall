import type {
  GroundPointMeters,
  MoveWaypoint,
  Scenario,
  TerrainCell,
} from '../../contracts/src/index.js';
import { CLIFF_HAMLET_REED_START } from './cliffHamletScenario.js';
import { createHamletYardScenario } from './hamletYardScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const CLIFF_HAMLET_HILLSIDE_SCENARIO_ID = 'cliff-hamlet-hillside';
export const CLIFF_HAMLET_HILLSIDE_GROUP_ID = 'reed-wall';
export const CLIFF_HAMLET_HILLSIDE_DESTINATION = { x: 0, z: 10, facingRadians: 0 } as const;

const BOUNDS = { minX: -32, maxX: 32, minZ: -30, maxZ: 34 };
const GRID_CELLS = 64;
const FOOT_OF_HILL = { x: 0, z: -9 } as const;
const YARD_ELEVATION_METERS = 0.6;
const HILL_RISE_METERS = 8;

type Approach = 'switchback' | 'screened';
type Route = readonly [GroundPointMeters, ...MoveWaypoint[]];

export const CLIFF_HAMLET_HILLSIDE_ROUTES: Readonly<Record<Approach, Route>> = {
  switchback: [
    FOOT_OF_HILL,
    { x: -13, z: -5 },
    { x: -5, z: 0 },
    { x: -14, z: 5 },
    { x: -9, z: 9 },
    CLIFF_HAMLET_HILLSIDE_DESTINATION,
  ],
  screened: [
    FOOT_OF_HILL,
    { x: 8, z: -5 },
    { x: 8, z: 4 },
    { x: 6, z: 8 },
    CLIFF_HAMLET_HILLSIDE_DESTINATION,
  ],
};

function terrainHeight(x: number, z: number): number {
  // Distances from the level summit pad make an irregular rise with rounded shoulders.
  const west = Math.max(0, -14 - x) / 18;
  const east = Math.max(0, x - 5) / 16;
  const south = Math.max(0, 10 - z) / 20;
  const north = Math.max(0, z - 22) / 15;
  const rise = 1 - Math.hypot(west, east, south, north);
  return YARD_ELEVATION_METERS + HILL_RISE_METERS * Math.max(0, rise);
}

function distanceToRoute(x: number, z: number, route: Route): number {
  let nearest = Infinity;
  let previous: GroundPointMeters = CLIFF_HAMLET_REED_START;
  for (const point of route) {
    const dx = point.x - previous.x;
    const dz = point.z - previous.z;
    const fraction = Math.min(
      1,
      Math.max(0, ((x - previous.x) * dx + (z - previous.z) * dz) / (dx * dx + dz * dz)),
    );
    nearest = Math.min(
      nearest,
      Math.hypot(x - previous.x - fraction * dx, z - previous.z - fraction * dz),
    );
    previous = point;
  }
  return nearest;
}

function terrainCell(x: number, z: number): TerrainCell {
  if (z >= 9.5 && z <= 22 && x >= -14 && x <= 5) return { surface: 'stone' };
  if (z > -9 && distanceToRoute(x, z, CLIFF_HAMLET_HILLSIDE_ROUTES.screened) < 1.15)
    return { surface: 'stone' };
  if (distanceToRoute(x, z, CLIFF_HAMLET_HILLSIDE_ROUTES.switchback) < 1.55)
    return { surface: 'earth' };
  if (x > 1.5 && x < 5.5 && z > -6 && z < 9) return { surface: 'grass', vegetation: 'woodland' };
  if ((x < -18 && z > -6 && z < 14) || (x > 11 && x < 19 && z > -6 && z < 8))
    return { surface: 'grass', vegetation: 'scrub' };
  return { surface: 'grass' };
}

/** A six-warrior rank climbs a grassy height by an open switchback or a screened trail. */
export function createCliffHamletHillsideScenario(seed = 130_432): Scenario {
  const source = createHamletYardScenario(seed);
  const line = source.groups.find(({ groupId }) => groupId === CLIFF_HAMLET_HILLSIDE_GROUP_ID)!;
  const watch = source.groups.find(({ groupId }) => groupId === 'hill-wall')!;
  const sentry = source.entities.find(({ entityId }) => entityId === watch.memberIds[0])!;
  return applyTerrain(
    {
      ...source,
      scenarioId: CLIFF_HAMLET_HILLSIDE_SCENARIO_ID,
      arenaBoundsMeters: BOUNDS,
      entities: [
        ...source.entities.filter(({ entityId }) => line.memberIds.includes(entityId)),
        { ...sentry, positionMeters: { x: 0, y: 0, z: 16.5 } },
      ],
      groups: [
        line,
        {
          ...watch,
          memberIds: [sentry.entityId],
          initialFormation: { filesPerRank: 1, facingRadians: Math.PI },
          initialOrder: { kind: 'hold' },
        },
      ],
      skirmish: { ...source.skirmish!, aiFactionIds: [] },
    },
    sampleTerrain(BOUNDS, GRID_CELLS, GRID_CELLS, terrainHeight, terrainCell),
  );
}
