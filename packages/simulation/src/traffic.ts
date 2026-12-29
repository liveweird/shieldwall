import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
} from '../../contracts/src/index.js';
import {
  CHARACTER_RADIUS_METERS,
  STATIC_SAFETY_METERS,
  distance,
  pointInside,
  segmentBoundsInterval,
  segmentEntersBounds,
  segmentsWithinDistance,
  staticSweepIsClear,
  type MovementPlanningQueries,
} from './spatial.js';
import type { ShiftingTerrainPassage } from './terrainBottlenecks.js';

const MAXIMUM_GATE_WIDTH_METERS = 4;
const STAGING_CLEARANCE_METERS = 1.5;
const TRANSIT_TOLERANCE = 1e-8;

type Axis = 'x' | 'z';

export interface NarrowGate {
  readonly key: string;
  readonly bounds: ArenaBoundsMeters;
  readonly lateral: Axis;
  readonly lengthwise: Axis;
  readonly lateralMin: number;
  readonly lateralMax: number;
  readonly lengthwiseMin: number;
  readonly lengthwiseMax: number;
  readonly passage?: ShiftingTerrainPassage;
}

function gateRegions(gate: NarrowGate, margin = 0): readonly ArenaBoundsMeters[] {
  const regions = gate.passage?.slices ?? [gate.bounds];
  if (!margin) return regions;
  return regions.map((bounds) => ({
    minX: bounds.minX - margin,
    maxX: bounds.maxX + margin,
    minZ: bounds.minZ - margin,
    maxZ: bounds.maxZ + margin,
  }));
}

export function gateContainsPoint(
  gate: NarrowGate,
  point: GroundPointMeters,
  radius = gate.passage ? CHARACTER_RADIUS_METERS : 0,
): boolean {
  return gateRegions(gate, radius).some((bounds) => pointInside(bounds, point));
}

export interface TrafficGroup {
  readonly groupId: string;
  readonly centroid: GroundPointMeters;
  readonly destination: GroundPointMeters;
  readonly offsets: readonly GroundPointMeters[];
  readonly actualOffsets?: readonly GroundPointMeters[];
  readonly memberIds: readonly string[];
  readonly aligned: boolean;
  readonly route: readonly GroundPointMeters[];
  readonly checkedRoutes?: readonly (readonly GroundPointMeters[])[];
}

export interface TrafficYieldPlan {
  readonly gate: NarrowGate;
  readonly winnerId: string;
  readonly loserId: string;
  readonly stageRoute: GroundPointMeters[];
  readonly stageOffsets?: readonly GroundPointMeters[];
}

/** Claim every opening touched by the temporary formation footprint, atomically. */
export function claimTrafficGates(
  routeGates: ReadonlySet<string>,
  staging: {
    origin: GroundPointMeters;
    waypoints: readonly GroundPointMeters[];
    offsets: readonly GroundPointMeters[];
  },
  gates: readonly NarrowGate[],
  reserved: ReadonlySet<string>,
): ReadonlySet<string> | undefined {
  const { origin, waypoints, offsets } = staging;
  const claims = new Set(routeGates);
  const starts = [origin, ...waypoints];
  for (const gate of gates) {
    const footprintBounds = gateRegions(gate, CHARACTER_RADIUS_METERS);
    if (
      waypoints.some((to, index) =>
        offsets.some((offset) =>
          footprintBounds.some((bounds) =>
            segmentEntersBounds(
              {
                from: { x: starts[index].x + offset.x, z: starts[index].z + offset.z },
                to: { x: to.x + offset.x, z: to.z + offset.z },
              },
              bounds,
            ),
          ),
        ),
      )
    )
      claims.add(gate.key);
  }
  return [...claims].some((key) => reserved.has(key)) ? undefined : claims;
}

/** Return the first gate crossed by the group's remaining centroid route. */
export function firstGateAlongRoute(
  group: TrafficGroup,
  gates: readonly NarrowGate[],
): NarrowGate | undefined {
  const points = [group.centroid, ...group.route];
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const denominator = dx * dx + dz * dz;
    const crossed = gates
      .filter((candidate) =>
        gateRegions(candidate).some((bounds) => segmentEntersBounds({ from, to }, bounds)),
      )
      .map((gate) => {
        const center = {
          x: (gate.bounds.minX + gate.bounds.maxX) / 2,
          z: (gate.bounds.minZ + gate.bounds.maxZ) / 2,
        };
        const progress =
          denominator === 0
            ? 0
            : ((center.x - from.x) * dx + (center.z - from.z) * dz) / denominator;
        return { gate, progress };
      })
      .sort((a, b) => a.progress - b.progress || a.gate.key.localeCompare(b.gate.key));
    if (crossed[0]) return crossed[0].gate;
  }
  return undefined;
}

export interface GateRouteEntry {
  readonly gate: NarrowGate;
  readonly direction: -1 | 1;
  readonly entryDistance: number;
}

interface RouteContact {
  readonly start: number;
  end: number;
  readonly entry: number;
  exit: number;
}

/** Find complete passages by the order in which the physical route reaches their mouth faces. */
export function gateEntriesOnRoutes(
  routes: readonly (readonly GroundPointMeters[])[],
  gates: readonly NarrowGate[],
  radius = CHARACTER_RADIUS_METERS,
): GateRouteEntry[] {
  return gates
    .flatMap((gate) => {
      const first = routes
        .flatMap((route) => entriesOnRoute(route, gate, radius))
        .sort((left, right) => left.entryDistance - right.entryDistance)[0];
      return first ? [first] : [];
    })
    .sort(
      (left, right) =>
        left.entryDistance - right.entryDistance || left.gate.key.localeCompare(right.gate.key),
    );
}

function entriesOnRoute(
  route: readonly GroundPointMeters[],
  gate: NarrowGate,
  radius: number,
): GateRouteEntry[] {
  const { lengthwise, lengthwiseMin, lengthwiseMax } = gate;
  // Neighboring lattice rows can shift sideways. Widen only the cross-section for the
  // warrior's body, keeping both entry faces at their physical longitudinal coordinates.
  const widen = (bounds: ArenaBoundsMeters): ArenaBoundsMeters =>
    gate.lateral === 'x'
      ? {
          ...bounds,
          minX: bounds.minX - radius,
          maxX: bounds.maxX + radius,
        }
      : {
          ...bounds,
          minZ: bounds.minZ - radius,
          maxZ: bounds.maxZ + radius,
        };
  const slices = gateRegions(gate).map(widen);
  const broad = widen(gate.bounds);
  const contacts: RouteContact[] = [];
  let progress = 0;
  for (let index = 1; index < route.length; index += 1) {
    const from = route[index - 1];
    const to = route[index];
    const length = distance(from, to);
    if (length <= TRANSIT_TOLERANCE) continue;
    const segment = { from, to };
    if (segmentEntersBounds(segment, broad)) {
      const delta = to[lengthwise] - from[lengthwise];
      const intervals = slices
        .flatMap((bounds) => {
          const interval = segmentBoundsInterval(segment, bounds);
          return interval ? [interval] : [];
        })
        .sort(([left], [right]) => left - right);
      for (const [enter, exit] of intervals) {
        const start = progress + length * enter;
        const end = progress + length * exit;
        const last = contacts.at(-1);
        if (last && start <= last.end + TRANSIT_TOLERANCE) {
          if (end > last.end) {
            last.end = end;
            last.exit = from[lengthwise] + delta * exit;
          }
        } else {
          contacts.push({
            start,
            end,
            entry: from[lengthwise] + delta * enter,
            exit: from[lengthwise] + delta * exit,
          });
        }
      }
    }
    progress += length;
  }
  return contacts.flatMap<GateRouteEntry>(({ start, entry, exit }) => {
    const startedInside =
      start <= TRANSIT_TOLERANCE &&
      entry > lengthwiseMin + TRANSIT_TOLERANCE &&
      entry < lengthwiseMax - TRANSIT_TOLERANCE;
    if (
      exit >= lengthwiseMax - TRANSIT_TOLERANCE &&
      (startedInside || entry <= lengthwiseMin + TRANSIT_TOLERANCE)
    )
      return [{ gate, direction: 1 as const, entryDistance: start }];
    if (
      exit <= lengthwiseMin + TRANSIT_TOLERANCE &&
      (startedInside || entry >= lengthwiseMax - TRANSIT_TOLERANCE)
    )
      return [{ gate, direction: -1 as const, entryDistance: start }];
    return [];
  });
}

/** Test remaining physical sweeps against the same footprint used for occupancy. */
export function routesTouchGates(
  routes: readonly (readonly GroundPointMeters[])[],
  gates: readonly NarrowGate[],
  radius?: number,
): boolean {
  return gates.some((gate) => {
    const regions = gateRegions(gate, radius ?? (gate.passage ? CHARACTER_RADIUS_METERS : 0));
    return routes.some((route) =>
      route
        .slice(1)
        .some((to, index) =>
          regions.some((bounds) => segmentEntersBounds({ from: route[index], to }, bounds)),
        ),
    );
  });
}

/** Recognize narrow rectangular openings between two static obstacle faces. */
export function findNarrowGates(obstacles: readonly ArenaObstacle[]): NarrowGate[] {
  const gates: NarrowGate[] = [];
  for (let left = 0; left < obstacles.length; left++) {
    for (let right = left + 1; right < obstacles.length; right++) {
      const a = obstacles[left].boundsMeters;
      const b = obstacles[right].boundsMeters;
      for (const lateral of ['x', 'z'] as const) {
        const lengthwise = lateral === 'x' ? 'z' : 'x';
        const lateralMin = lateral === 'x' ? Math.min(a.maxX, b.maxX) : Math.min(a.maxZ, b.maxZ);
        const lateralMax = lateral === 'x' ? Math.max(a.minX, b.minX) : Math.max(a.minZ, b.minZ);
        const width = lateralMax - lateralMin;
        if (
          width <= 2 * (CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS) ||
          width > MAXIMUM_GATE_WIDTH_METERS
        )
          continue;
        const lengthwiseMin = lateral === 'x' ? Math.max(a.minZ, b.minZ) : Math.max(a.minX, b.minX);
        const lengthwiseMax = lateral === 'x' ? Math.min(a.maxZ, b.maxZ) : Math.min(a.maxX, b.maxX);
        if (lengthwiseMax <= lengthwiseMin) continue;
        const bounds =
          lateral === 'x'
            ? { minX: lateralMin, maxX: lateralMax, minZ: lengthwiseMin, maxZ: lengthwiseMax }
            : { minX: lengthwiseMin, maxX: lengthwiseMax, minZ: lateralMin, maxZ: lateralMax };
        const obstacleIds = [obstacles[left].obstacleId, obstacles[right].obstacleId].sort();
        gates.push({
          key: JSON.stringify([obstacleIds, lateral]),
          bounds,
          lateral,
          lengthwise,
          lateralMin,
          lateralMax,
          lengthwiseMin,
          lengthwiseMax,
        });
      }
    }
  }
  return gates;
}

/** A transit must start before or within the opening and end beyond its opposite face. */
export function gateDirection(group: TrafficGroup, gate: NarrowGate): -1 | 0 | 1 {
  const { lengthwise, lengthwiseMin, lengthwiseMax } = gate;
  const from = group.centroid[lengthwise];
  const to = group.destination[lengthwise];
  const points = [group.centroid, ...group.route];
  if (
    !points
      .slice(1)
      .some((point, index) =>
        gateRegions(gate).some((bounds) =>
          segmentEntersBounds({ from: points[index], to: point }, bounds),
        ),
      )
  )
    return 0;
  if (from < lengthwiseMax && to > lengthwiseMax) return 1;
  if (from > lengthwiseMin && to < lengthwiseMin) return -1;
  return 0;
}

function distanceToGate(group: TrafficGroup, gate: NarrowGate): number {
  const position = group.centroid[gate.lengthwise];
  return Math.max(gate.lengthwiseMin - position, position - gate.lengthwiseMax, 0);
}

/** Reserve room on the yielding side using a translated formation and a static route. */
function stageRoute(
  loser: TrafficGroup,
  winner: TrafficGroup,
  gate: NarrowGate,
  direction: -1 | 1,
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  friendlyPositions: ReadonlyMap<string, GroundPointMeters>,
  planning?: MovementPlanningQueries,
  enhanced = false,
  gates: readonly NarrowGate[] = [],
): { route: GroundPointMeters[]; offsets: readonly GroundPointMeters[] } | undefined {
  const offsets = enhanced
    ? (loser.actualOffsets ?? (loser.aligned ? loser.offsets : undefined))
    : loser.offsets;
  if (!offsets || (!enhanced && !loser.aligned)) return undefined;
  const { lateral, lengthwise } = gate;
  const minOffset = Math.min(...offsets.map((offset) => offset[lateral]));
  const maxOffset = Math.max(...offsets.map((offset) => offset[lateral]));
  const winnerOffsets = enhanced ? (winner.actualOffsets ?? winner.offsets) : winner.offsets;
  const winnerMin =
    winner.destination[lateral] + Math.min(...winnerOffsets.map((offset) => offset[lateral]));
  const winnerMax =
    winner.destination[lateral] + Math.max(...winnerOffsets.map((offset) => offset[lateral]));
  const nearestLongitudinal =
    direction === 1
      ? Math.min(
          loser.centroid[lengthwise],
          gate.lengthwiseMin -
            Math.max(...offsets.map((offset) => offset[lengthwise])) -
            STAGING_CLEARANCE_METERS,
        )
      : Math.max(
          loser.centroid[lengthwise],
          gate.lengthwiseMax -
            Math.min(...offsets.map((offset) => offset[lengthwise])) +
            STAGING_CLEARANCE_METERS,
        );
  const mouth = gate.passage?.slices.at(direction === 1 ? 0 : -1);
  const mouthMin = mouth ? (lateral === 'x' ? mouth.minX : mouth.minZ) : gate.lateralMin;
  const mouthMax = mouth ? (lateral === 'x' ? mouth.maxX : mouth.maxZ) : gate.lateralMax;
  const lateralCandidates = [
    Math.min(mouthMin, winnerMin) - maxOffset - STAGING_CLEARANCE_METERS,
    Math.max(mouthMax, winnerMax) - minOffset + STAGING_CLEARANCE_METERS,
  ];
  const ownIds = new Set(loser.memberIds);
  const bystanders = [...friendlyPositions]
    .filter(([id]) => !ownIds.has(id))
    .map(([, point]) => point);
  let best: { route: GroundPointMeters[]; length: number } | undefined;
  const retreatDistances = enhanced
    ? [0, STAGING_CLEARANCE_METERS, STAGING_CLEARANCE_METERS * 2]
    : [0];
  const winnerPoints = [winner.centroid, ...winner.route];
  const winnerRoutes =
    winner.checkedRoutes ??
    winnerOffsets.map((offset) =>
      winnerPoints.map((point) => ({ x: point.x + offset.x, z: point.z + offset.z })),
    );
  for (const retreatDistance of retreatDistances) {
    const stagedLongitudinal = nearestLongitudinal - direction * retreatDistance;
    for (const lateralPosition of lateralCandidates) {
      const destination = {
        ...loser.centroid,
        [lateral]: lateralPosition,
        [lengthwise]: stagedLongitudinal,
      };
      const retreat = { ...loser.centroid, [lengthwise]: stagedLongitudinal };
      const route = [retreat, destination];
      if (retreat[lengthwise] === loser.centroid[lengthwise]) route.shift();
      if (
        enhanced &&
        (gates.some(
          (other) =>
            other.key !== gate.key &&
            offsets.some((offset) =>
              gateContainsPoint(other, {
                x: destination.x + offset.x,
                z: destination.z + offset.z,
              }),
            ),
        ) ||
          offsets.some((offset) =>
            winnerRoutes.some((route) =>
              route.slice(1).some((point, index) =>
                segmentsWithinDistance(
                  { from: route[index], to: point },
                  {
                    from: { x: destination.x + offset.x, z: destination.z + offset.z },
                    to: { x: destination.x + offset.x, z: destination.z + offset.z },
                  },
                  CHARACTER_RADIUS_METERS * 2,
                ),
              ),
            ),
          ))
      )
        continue;
      let previous = loser.centroid;
      let length = 0;
      let blocked = false;
      for (const point of route) {
        length += distance(previous, point);
        if (
          offsets.some((offset) => {
            const sweep = {
              from: { x: previous.x + offset.x, z: previous.z + offset.z },
              to: { x: point.x + offset.x, z: point.z + offset.z },
            };
            return (
              !staticSweepIsClear(sweep, arena, obstacles, planning) ||
              bystanders.some((bystander) =>
                segmentsWithinDistance(
                  sweep,
                  { from: bystander, to: bystander },
                  CHARACTER_RADIUS_METERS * 2,
                ),
              )
            );
          })
        ) {
          blocked = true;
          break;
        }
        previous = point;
      }
      if (!blocked && (!best || length < best.length)) best = { route, length };
    }
  }
  return best && { route: best.route, offsets };
}

/** Find a safe reservation for two same-faction opposing transits. */
export function planTrafficYield(
  first: TrafficGroup,
  second: TrafficGroup,
  gates: readonly NarrowGate[],
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  friendlyPositions: ReadonlyMap<string, GroundPointMeters>,
  planning?: MovementPlanningQueries,
  enhanced = false,
  stagingGates = gates,
  preferFirst = false,
  stageAtEntry?: ReadonlyMap<string, NarrowGate>,
  actualDirections?: ReadonlyMap<string, ReadonlyMap<string, -1 | 1>>,
): TrafficYieldPlan | undefined {
  const directionFor = (group: TrafficGroup, gate: NarrowGate) =>
    actualDirections
      ? (actualDirections.get(group.groupId)?.get(gate.key) ?? 0)
      : gateDirection(group, gate);
  if (
    first.offsets.some((a) =>
      second.offsets.some(
        (b) =>
          distance(
            { x: first.destination.x + a.x, z: first.destination.z + a.z },
            { x: second.destination.x + b.x, z: second.destination.z + b.z },
          ) <
          2 * CHARACTER_RADIUS_METERS,
      ),
    )
  )
    return undefined;
  for (const gate of gates) {
    const firstDirection = directionFor(first, gate);
    const secondDirection = directionFor(second, gate);
    if (!firstDirection || !secondDirection || firstDirection === secondDirection) continue;
    // Give the closer group passage first, with stable group ID as the equal-distance tiebreaker.
    const firstDistance = distanceToGate(first, gate);
    const secondDistance = distanceToGate(second, gate);
    const firstInside = first.memberIds.some((id) =>
      gateContainsPoint(gate, friendlyPositions.get(id)!),
    );
    const secondInside = second.memberIds.some((id) =>
      gateContainsPoint(gate, friendlyPositions.get(id)!),
    );
    const firstWins =
      firstInside !== secondInside
        ? firstInside
        : preferFirst ||
          firstDistance < secondDistance ||
          (firstDistance === secondDistance && first.groupId < second.groupId);
    const priorities = [firstWins] as boolean[];
    if (enhanced && !firstInside && !secondInside) priorities.push(!firstWins);
    for (const priority of priorities) {
      const winner = priority ? first : second;
      const loser = priority ? second : first;
      const stageGate = stageAtEntry?.get(loser.groupId) ?? gate;
      const direction =
        stageGate === gate
          ? priority
            ? secondDirection
            : firstDirection
          : directionFor(loser, stageGate);
      if (!direction) continue;
      const stage = stageRoute(
        loser,
        winner,
        stageGate,
        direction,
        arena,
        obstacles,
        friendlyPositions,
        planning,
        enhanced,
        stagingGates,
      );
      if (stage)
        return {
          gate,
          winnerId: winner.groupId,
          loserId: loser.groupId,
          stageRoute: stage.route,
          ...(enhanced ? { stageOffsets: stage.offsets } : {}),
        };
    }
  }
  return undefined;
}
