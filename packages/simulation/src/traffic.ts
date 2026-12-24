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
}

export interface TrafficGroup {
  readonly groupId: string;
  readonly centroid: GroundPointMeters;
  readonly destination: GroundPointMeters;
  readonly offsets: readonly GroundPointMeters[];
  readonly memberIds: readonly string[];
  readonly aligned: boolean;
  readonly route: readonly GroundPointMeters[];
}

export interface TrafficYieldPlan {
  readonly gate: NarrowGate;
  readonly winnerId: string;
  readonly loserId: string;
  readonly stageRoute: GroundPointMeters[];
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
      .some((point, index) => segmentEntersBounds({ from: points[index], to: point }, gate.bounds))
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
): GroundPointMeters[] | undefined {
  if (!loser.aligned) return undefined;
  const { lateral, lengthwise } = gate;
  const minOffset = Math.min(...loser.offsets.map((offset) => offset[lateral]));
  const maxOffset = Math.max(...loser.offsets.map((offset) => offset[lateral]));
  const winnerMin =
    winner.destination[lateral] + Math.min(...winner.offsets.map((offset) => offset[lateral]));
  const winnerMax =
    winner.destination[lateral] + Math.max(...winner.offsets.map((offset) => offset[lateral]));
  const stagedLongitudinal =
    direction === 1
      ? Math.min(
          loser.centroid[lengthwise],
          gate.lengthwiseMin -
            Math.max(...loser.offsets.map((offset) => offset[lengthwise])) -
            STAGING_CLEARANCE_METERS,
        )
      : Math.max(
          loser.centroid[lengthwise],
          gate.lengthwiseMax -
            Math.min(...loser.offsets.map((offset) => offset[lengthwise])) +
            STAGING_CLEARANCE_METERS,
        );
  const lateralCandidates = [
    Math.min(gate.lateralMin, winnerMin) - maxOffset - STAGING_CLEARANCE_METERS,
    Math.max(gate.lateralMax, winnerMax) - minOffset + STAGING_CLEARANCE_METERS,
  ];
  const ownIds = new Set(loser.memberIds);
  const bystanders = [...friendlyPositions]
    .filter(([id]) => !ownIds.has(id))
    .map(([, point]) => point);
  let best: { route: GroundPointMeters[]; length: number } | undefined;
  for (const lateralPosition of lateralCandidates) {
    const destination = {
      ...loser.centroid,
      [lateral]: lateralPosition,
      [lengthwise]: stagedLongitudinal,
    };
    const retreat = { ...loser.centroid, [lengthwise]: stagedLongitudinal };
    const route = [retreat, destination];
    if (retreat[lengthwise] === loser.centroid[lengthwise]) route.shift();
    let previous = loser.centroid;
    let length = 0;
    let blocked = false;
    for (const point of route) {
      length += distance(previous, point);
      if (
        loser.offsets.some((offset) => {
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
  return best?.route;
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
      pointInside(gate.bounds, friendlyPositions.get(id)!),
    );
    const secondInside = second.memberIds.some((id) =>
      pointInside(gate.bounds, friendlyPositions.get(id)!),
    );
    const firstWins =
      firstInside !== secondInside
        ? firstInside
        : firstDistance < secondDistance ||
          (firstDistance === secondDistance && first.groupId < second.groupId);
    const winner = firstWins ? first : second;
    const loser = firstWins ? second : first;
    const direction = firstWins ? secondDirection : firstDirection;
    const route = stageRoute(
      loser,
      winner,
      gate,
      direction,
      arena,
      obstacles,
      friendlyPositions,
      planning,
    );
    if (route) return { gate, winnerId: winner.groupId, loserId: loser.groupId, stageRoute: route };
  }
  return undefined;
}
