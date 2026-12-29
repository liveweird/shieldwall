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
  segmentEntersBounds,
  segmentsWithinDistance,
  staticSweepIsClear,
  type MovementPlanningQueries,
} from './spatial.js';
import type { ShiftingTerrainPassage } from './terrainBottlenecks.js';

const MAXIMUM_GATE_WIDTH_METERS = 4;
const STAGING_CLEARANCE_METERS = 1.5;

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

export function gateContainsPoint(gate: NarrowGate, point: GroundPointMeters): boolean {
  return gateRegions(gate, gate.passage ? CHARACTER_RADIUS_METERS : 0).some((bounds) =>
    pointInside(bounds, point),
  );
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
            winnerPoints.slice(1).some((point, index) =>
              winnerOffsets.some((winnerOffset) =>
                segmentsWithinDistance(
                  {
                    from: {
                      x: winnerPoints[index].x + winnerOffset.x,
                      z: winnerPoints[index].z + winnerOffset.z,
                    },
                    to: { x: point.x + winnerOffset.x, z: point.z + winnerOffset.z },
                  },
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
): TrafficYieldPlan | undefined {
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
    const firstDirection = gateDirection(first, gate);
    const secondDirection = gateDirection(second, gate);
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
          : gateDirection(loser, stageGate);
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
