import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
} from '../../contracts/src/index.js';
import {
  distance,
  expandForFormation,
  insetBounds,
  pointInside,
  segmentEntersBounds,
  type MovementPlanningQueries,
} from './spatial.js';
import type { TerrainModel } from './terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE, type TerrainTraversalProfile } from './terrainProfiles.js';

export const GROUP_SPEED_METERS_PER_SECOND = 1.8;

const FULL_TURN = 2 * Math.PI;

export function normalizedFacing(facing: number): number {
  const remainder = facing % FULL_TURN;
  const normalized = remainder < 0 ? remainder + FULL_TURN : remainder;
  return normalized === FULL_TURN ? 0 : normalized;
}

export function shortestFacingTurn(from: number, to: number): number {
  const clockwise = normalizedFacing(to - from);
  return clockwise > Math.PI ? clockwise - FULL_TURN : clockwise;
}

export function rotateOffset(
  offset: GroundPointMeters,
  sine: number,
  cosine: number,
): GroundPointMeters {
  return { x: offset.x * cosine + offset.z * sine, z: offset.z * cosine - offset.x * sine };
}

/** Ordinary move ingress checks the exact arena bounds and the desired endpoint footprint. */
export function moveDestinationRejection(
  destination: GroundPointMeters,
  offsets: readonly GroundPointMeters[],
  bounds: ArenaBoundsMeters,
  terrain?: TerrainModel,
  traversalProfile: TerrainTraversalProfile = INFANTRY_TRAVERSAL_PROFILE,
): 'outside-arena' | 'impassable-terrain' | undefined {
  if (!(
    destination.x >= bounds.minX &&
    destination.x <= bounds.maxX &&
    destination.z >= bounds.minZ &&
    destination.z <= bounds.maxZ
  )) {
    return 'outside-arena';
  }
  if (
    terrain &&
    offsets.some((offset) => {
      const point = { x: destination.x + offset.x, z: destination.z + offset.z };
      return !terrain.inspectSweep({ from: point, to: point }, traversalProfile).traversable;
    })
  ) {
    return 'impassable-terrain';
  }
}

function visible(
  from: GroundPointMeters,
  to: GroundPointMeters,
  obstacles: readonly ArenaBoundsMeters[],
): boolean {
  return obstacles.every((bounds) => !segmentEntersBounds({ from, to }, bounds));
}

/** Deterministic visibility-graph route for a rigid translated formation. */
export function planFormationRoute(
  start: GroundPointMeters,
  destination: GroundPointMeters,
  offsets: readonly GroundPointMeters[],
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  planning?: MovementPlanningQueries,
): GroundPointMeters[] | undefined {
  if (planning) return planning.route(start, destination, offsets);
  const allowed = insetBounds(arena, offsets);
  const forbidden = obstacles.map((obstacle) => expandForFormation(obstacle.boundsMeters, offsets));
  if (!pointInside(allowed, start) || !pointInside(allowed, destination)) return undefined;
  if (forbidden.some((bounds) => pointInside(bounds, destination))) return undefined;

  const nodes: GroundPointMeters[] = [start, destination];
  for (const bounds of forbidden) {
    nodes.push(
      { x: bounds.minX, z: bounds.minZ },
      { x: bounds.minX, z: bounds.maxZ },
      { x: bounds.maxX, z: bounds.minZ },
      { x: bounds.maxX, z: bounds.maxZ },
    );
  }
  const usable = nodes.map((node) => pointInside(allowed, node));
  const costs = nodes.map(() => Number.POSITIVE_INFINITY);
  const previous = nodes.map(() => -1);
  const visited = nodes.map(() => false);
  costs[0] = 0;
  for (let iteration = 0; iteration < nodes.length; iteration += 1) {
    let current = -1;
    for (let index = 0; index < nodes.length; index += 1) {
      if (!visited[index] && usable[index] && (current < 0 || costs[index] < costs[current]))
        current = index;
    }
    if (current < 0 || !Number.isFinite(costs[current])) break;
    if (current === 1) break;
    visited[current] = true;
    for (let next = 0; next < nodes.length; next += 1) {
      if (
        next === current ||
        visited[next] ||
        !usable[next] ||
        !visible(nodes[current], nodes[next], forbidden)
      )
        continue;
      const candidate = costs[current] + distance(nodes[current], nodes[next]);
      if (
        candidate < costs[next] - 1e-9 ||
        (Math.abs(candidate - costs[next]) <= 1e-9 && current < previous[next])
      ) {
        costs[next] = candidate;
        previous[next] = current;
      }
    }
  }
  if (!Number.isFinite(costs[1])) return undefined;
  const route: GroundPointMeters[] = [];
  for (let index = 1; index > 0; index = previous[index]) route.push(nodes[index]);
  route.reverse();
  return route;
}

export function stepToward(
  from: GroundPointMeters,
  to: GroundPointMeters,
  maximumDistance: number,
): GroundPointMeters {
  const remaining = distance(from, to);
  if (remaining <= maximumDistance) return { ...to };
  const scale = maximumDistance / remaining;
  return { x: from.x + (to.x - from.x) * scale, z: from.z + (to.z - from.z) * scale };
}
