import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
  PositionMeters,
} from '../../contracts/src/index.js';

export const CHARACTER_RADIUS_METERS = 0.32;
export const STATIC_SAFETY_METERS = 0.05;
const EPSILON = 1e-9;

export interface Segment {
  readonly from: GroundPointMeters;
  readonly to: GroundPointMeters;
  /** Maximum deviation from the synchronized chord when following a turn arc. */
  readonly deviationMeters?: number;
}

/** Shared route and clearance model for authoritative movement and known-map planning. */
export interface MovementPlanningQueries {
  sweepIsClear(sweep: Segment): boolean;
  route(
    start: GroundPointMeters,
    destination: GroundPointMeters,
    offsets: readonly GroundPointMeters[],
  ): GroundPointMeters[] | undefined;
}

/** Authoritative static geometry queries owned by one initialized battle session. */
export interface SpatialQueryDiagnostics {
  readonly backend: 'rapier';
  readonly shapeCasts: number;
  readonly overlapChecks: number;
}

export interface StaticSpatialQueries {
  sweepIsClear(sweep: Segment): boolean;
  liftedSweepIsClear?(path: readonly PositionMeters[]): boolean;
  diagnostics(): SpatialQueryDiagnostics;
  dispose(): void;
}

/** Upright actor envelope used when a caller needs non-human static clearance. */
export interface StaticSpatialShape {
  readonly kind: 'capsule' | 'cylinder';
  readonly radiusMeters: number;
  readonly heightMeters: number;
}

export type StaticSpatialFactory = (
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  shape?: StaticSpatialShape,
) => StaticSpatialQueries;

/** Validate a proposed character sweep against the flat arena and static geometry. */
export function staticSweepIsClear(
  sweep: Segment,
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  planning?: MovementPlanningQueries,
): boolean {
  if (planning) return planning.sweepIsClear(sweep);
  const radius = CHARACTER_RADIUS_METERS + (sweep.deviationMeters ?? 0);
  const margin = radius + STATIC_SAFETY_METERS;
  return (
    pointInside(
      {
        minX: arena.minX + radius,
        maxX: arena.maxX - radius,
        minZ: arena.minZ + radius,
        maxZ: arena.maxZ - radius,
      },
      sweep.to,
    ) &&
    obstacles.every(
      ({ boundsMeters: bounds }) =>
        !segmentEntersBounds(sweep, {
          minX: bounds.minX - margin,
          maxX: bounds.maxX + margin,
          minZ: bounds.minZ - margin,
          maxZ: bounds.maxZ + margin,
        }),
    )
  );
}

export function distanceSquared(a: GroundPointMeters, b: GroundPointMeters): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

export function distance(a: GroundPointMeters, b: GroundPointMeters): number {
  return Math.sqrt(distanceSquared(a, b));
}

export function pointInside(bounds: ArenaBoundsMeters, point: GroundPointMeters): boolean {
  return (
    point.x >= bounds.minX - EPSILON &&
    point.x <= bounds.maxX + EPSILON &&
    point.z >= bounds.minZ - EPSILON &&
    point.z <= bounds.maxZ + EPSILON
  );
}

export function insetBounds(
  bounds: ArenaBoundsMeters,
  offsets: readonly GroundPointMeters[],
  margin = CHARACTER_RADIUS_METERS,
): ArenaBoundsMeters {
  return {
    minX: bounds.minX - Math.min(...offsets.map((offset) => offset.x)) + margin,
    maxX: bounds.maxX - Math.max(...offsets.map((offset) => offset.x)) - margin,
    minZ: bounds.minZ - Math.min(...offsets.map((offset) => offset.z)) + margin,
    maxZ: bounds.maxZ - Math.max(...offsets.map((offset) => offset.z)) - margin,
  };
}

export function expandForFormation(
  bounds: ArenaBoundsMeters,
  offsets: readonly GroundPointMeters[],
  margin = CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS,
): ArenaBoundsMeters {
  return {
    minX: bounds.minX - Math.max(...offsets.map((offset) => offset.x)) - margin,
    maxX: bounds.maxX - Math.min(...offsets.map((offset) => offset.x)) + margin,
    minZ: bounds.minZ - Math.max(...offsets.map((offset) => offset.z)) - margin,
    maxZ: bounds.maxZ - Math.min(...offsets.map((offset) => offset.z)) + margin,
  };
}

/** Segment fractions inside a rectangle, excluding tangencies along an edge. */
export function segmentBoundsInterval(
  segment: Segment,
  bounds: ArenaBoundsMeters,
): readonly [number, number] | undefined {
  let enter = 0;
  let exit = 1;
  const dx = segment.to.x - segment.from.x;
  const dz = segment.to.z - segment.from.z;
  const slabs: readonly [number, number, number][] = [
    [segment.from.x, dx, bounds.minX],
    [-segment.from.x, -dx, -bounds.maxX],
    [segment.from.z, dz, bounds.minZ],
    [-segment.from.z, -dz, -bounds.maxZ],
  ];
  for (const [origin, delta, minimum] of slabs) {
    if (Math.abs(delta) < EPSILON) {
      if (origin < minimum - EPSILON) return undefined;
      continue;
    }
    const crossing = (minimum - origin) / delta;
    if (delta > 0) enter = Math.max(enter, crossing);
    else exit = Math.min(exit, crossing);
  }
  if (enter > exit - EPSILON || exit < EPSILON || enter > 1 - EPSILON) return undefined;
  const middle = Math.max(0, enter) + (Math.min(1, exit) - Math.max(0, enter)) / 2;
  const x = segment.from.x + dx * middle;
  const z = segment.from.z + dz * middle;
  return x > bounds.minX + EPSILON &&
    x < bounds.maxX - EPSILON &&
    z > bounds.minZ + EPSILON &&
    z < bounds.maxZ - EPSILON
    ? [enter, exit]
    : undefined;
}

/** True only when a segment enters a rectangle's interior; touching an edge is allowed. */
export function segmentEntersBounds(segment: Segment, bounds: ArenaBoundsMeters): boolean {
  return segmentBoundsInterval(segment, bounds) !== undefined;
}

export function segmentsWithinDistance(
  first: Segment,
  second: Segment,
  minimumDistance: number,
): boolean {
  // Relative motion turns two simultaneous linear sweeps into point-to-segment distance.
  const relativeStart = {
    x: first.from.x - second.from.x,
    z: first.from.z - second.from.z,
  };
  const relativeEnd = { x: first.to.x - second.to.x, z: first.to.z - second.to.z };
  const vx = relativeEnd.x - relativeStart.x;
  const vz = relativeEnd.z - relativeStart.z;
  const denominator = vx * vx + vz * vz;
  const t =
    denominator === 0
      ? 0
      : Math.max(0, Math.min(1, -(relativeStart.x * vx + relativeStart.z * vz) / denominator));
  const x = relativeStart.x + vx * t;
  const z = relativeStart.z + vz * t;
  return x * x + z * z < minimumDistance * minimumDistance - EPSILON;
}
