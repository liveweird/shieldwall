import type {
  ArenaObstacle,
  GroundPointMeters,
  Scenario,
  Terrain,
} from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { TERRAIN_TRAFFIC_RULESET_ID } from './rulesets.js';

export type TrafficCourse = 'single' | 'double';

const courses = {
  single: {
    bounds: { minX: -16, maxX: 16, minZ: -14, maxZ: 14 },
    centers: [{ x: 0, z: 0 }],
    starts: [
      { x: 0, z: 6 },
      { x: 0, z: -6 },
      { x: 0, z: 9 },
      { x: 0, z: -9 },
    ],
    ends: [
      { x: 4, z: -7 },
      { x: 4, z: 7 },
      { x: -2, z: -10 },
      { x: -2, z: 10 },
    ],
    sentry: { x: 14, z: 12 },
    columns: 17,
    rows: 14,
  },
  double: {
    bounds: { minX: -22, maxX: 22, minZ: -22, maxZ: 22 },
    centers: [
      { x: -2, z: 4 },
      { x: 2, z: -4 },
    ],
    starts: [
      { x: -2, z: 11 },
      { x: 2, z: -11 },
      { x: -2, z: 15 },
      { x: 2, z: -15 },
    ],
    ends: [
      { x: 6, z: -15 },
      { x: -6, z: 15 },
      { x: -5, z: -19 },
      { x: 5, z: 19 },
    ],
    sentry: { x: 17, z: -18 },
    columns: 22,
    rows: 22,
  },
} as const;

export function terrainTrafficOrders(course: TrafficCourse = 'double') {
  return courses[course].ends.map((destinationMeters, index) => ({
    groupId: `reed-${index}-line`,
    destinationMeters,
  }));
}

/** Opposing friendly lines in shared passages, with a second pair queued behind them. */
export function createTerrainTrafficScenario(course: TrafficCourse = 'double'): Scenario {
  const design = courses[course];
  const { bounds, centers, columns, rows, sentry, starts } = design;
  const base = createPerceptionScenario();
  const warrior = base.entities.find(({ factionId }) => factionId === 'hill')!;
  const height = course === 'double' ? (x: number, z: number) => 0.015 * x + 0.025 * z : () => 0;
  const position = ({ x, z }: GroundPointMeters) => ({ x, y: height(x, z), z });
  const vertices = (columns + 1) * (rows + 1);
  const spacingX = (bounds.maxX - bounds.minX) / columns;
  const spacingZ = (bounds.maxZ - bounds.minZ) / rows;
  const terrain: Terrain = {
    cellsX: columns,
    cellsZ: rows,
    heightsMeters: Array.from({ length: vertices }, (_, index) =>
      height(
        bounds.minX + (index % (columns + 1)) * spacingX,
        bounds.minZ + Math.floor(index / (columns + 1)) * spacingZ,
      ),
    ),
    cells: Array.from({ length: columns * rows }, (_, index) => {
      const x = bounds.minX + ((index % columns) + 0.5) * spacingX;
      const z = bounds.minZ + (Math.floor(index / columns) + 0.5) * spacingZ;
      return { surface: course === 'double' && Math.abs(z) < 6 && x < 0 ? 'mud' : 'grass' };
    }),
  };
  const obstacles: ArenaObstacle[] = centers.flatMap(({ x, z }, index) => {
    const minZ = z - 0.8;
    const maxZ = z + 0.8;
    return [
      { minX: bounds.minX, maxX: x - 0.9, minZ, maxZ },
      { minX: x + 0.9, maxX: bounds.maxX, minZ, maxZ },
    ].map((boundsMeters, side) => ({
      obstacleId: `stone-gate-${index}-${side}`,
      boundsMeters,
      baseElevationMeters: height(boundsMeters.minX, minZ),
      heightMeters: 1.8,
    }));
  });
  const entities = starts.flatMap(({ x, z }, index) =>
    [-0.425, 0.425].map((offset, member) => ({
      ...warrior,
      entityId: `reed-${index}-${member}`,
      factionId: 'reed',
      positionMeters: position({ x: x + offset, z }),
      facingRadians: z > 0 ? Math.PI : 0,
    })),
  );
  entities.push({ ...warrior, entityId: 'hill-sentry', positionMeters: position(sentry) });
  return {
    ...base,
    scenarioId: course === 'double' ? 'double-stone-gates' : 'queued-stone-gate',
    rulesetId: TERRAIN_TRAFFIC_RULESET_ID,
    seed: 130_181,
    arenaBoundsMeters: bounds,
    terrain,
    obstacles,
    entities,
    groups: [
      ...terrainTrafficOrders(course).map(({ groupId }, index) => ({
        groupId,
        factionId: 'reed',
        memberIds: [`reed-${index}-0`, `reed-${index}-1`],
      })),
      { groupId: 'hill-sentry', factionId: 'hill', memberIds: ['hill-sentry'] },
    ],
    skirmish: { ...base.skirmish!, timeLimitTicks: 10_000 },
  };
}
