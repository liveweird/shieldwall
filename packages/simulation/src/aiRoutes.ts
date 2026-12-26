import type {
  ArenaObstacle,
  EnemyContact,
  GroundPointMeters,
  PositionMeters,
} from '../../contracts/src/index.js';
import { nominalArrowLane, staticBlocksArrowLane } from './rangedLane.js';
import { RANGED_PROFILE } from './rangedProfiles.js';
import {
  CHARACTER_RADIUS_METERS,
  STATIC_SAFETY_METERS,
  distance,
  expandForFormation,
  segmentEntersBounds,
  type MovementPlanningQueries,
  type Segment,
} from './spatial.js';
import type { TerrainModel } from './terrain.js';

const APPROACH_CLEARANCE_METERS = 0.2;
const EXPOSURE_SAMPLE_SPACING_METERS = 1.5;
const MAX_EXPOSURE_SAMPLES = 64;
const MAX_RANGED_CONTACTS = 8;
const EXPOSURE_TRAVEL_WEIGHT = 2.5;
const MINIMUM_EXPOSURE_IMPROVEMENT_METERS = 1.5;
const MINIMUM_SCORE_IMPROVEMENT_METERS = 0.5;
const EPSILON = 1e-8;

export interface CoverRouteSelection {
  readonly waypoints: readonly [GroundPointMeters, GroundPointMeters, GroundPointMeters];
  readonly travelMeters: number;
  readonly directTravelMeters: number;
  readonly exposedMeters: number;
  readonly directExposedMeters: number;
  readonly reason: string;
}

export interface CoverRouteInput {
  readonly start: GroundPointMeters;
  readonly destination: GroundPointMeters;
  readonly formationOffsets: readonly GroundPointMeters[];
  readonly obstacles: readonly ArenaObstacle[];
  readonly contacts: readonly EnemyContact[];
  readonly navigation: MovementPlanningQueries;
  readonly terrain?: TerrainModel;
}

interface PlannedApproach {
  readonly side: 'low' | 'high';
  readonly waypoints: readonly [GroundPointMeters, GroundPointMeters, GroundPointMeters];
  readonly travelMeters: number;
  readonly exposedMeters: number;
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function pathTravel(path: readonly GroundPointMeters[]): number {
  let total = 0;
  for (let index = 1; index < path.length; index += 1) {
    total += distance(path[index - 1], path[index]);
  }
  return total;
}

function pointAt(from: GroundPointMeters, to: GroundPointMeters, fraction: number) {
  return {
    x: from.x + (to.x - from.x) * fraction,
    z: from.z + (to.z - from.z) * fraction,
  };
}

function sampledExposure(
  path: readonly GroundPointMeters[],
  contacts: readonly EnemyContact[],
  obstacles: readonly ArenaObstacle[],
  terrain?: TerrainModel,
): number {
  const segments = path.slice(1).map((to, index) => {
    const from = path[index];
    return { from, to, length: distance(from, to) };
  });
  const totalTravel = segments.reduce((sum, segment) => sum + segment.length, 0);
  if (totalTravel <= EPSILON || contacts.length === 0) return 0;
  const sampleCount = Math.min(
    MAX_EXPOSURE_SAMPLES,
    Math.max(1, Math.ceil(totalTravel / EXPOSURE_SAMPLE_SPACING_METERS)),
  );
  let exposed = 0;
  let segmentIndex = 0;
  let segmentStart = 0;
  for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
    const along = ((sampleIndex + 0.5) / sampleCount) * totalTravel;
    while (
      segmentIndex + 1 < segments.length &&
      along > segmentStart + segments[segmentIndex].length
    ) {
      segmentStart += segments[segmentIndex].length;
      segmentIndex += 1;
    }
    const segment = segments[segmentIndex];
    const fraction = segment.length <= EPSILON ? 0 : (along - segmentStart) / segment.length;
    const ground = pointAt(segment.from, segment.to, fraction);
    const target: PositionMeters = {
      ...ground,
      y: terrain?.sample(ground)?.heightMeters ?? 0,
    };
    if (
      contacts.some(
        (contact) =>
          distance(contact.positionMeters, ground) >= RANGED_PROFILE.minimumAimRangeMeters &&
          distance(contact.positionMeters, ground) <= RANGED_PROFILE.maximumAimRangeMeters &&
          !staticBlocksArrowLane(
            nominalArrowLane(contact.positionMeters, target),
            obstacles,
            terrain,
          ),
      )
    ) {
      exposed += totalTravel / sampleCount;
    }
  }
  return exposed;
}

function visibleRangedContacts(contacts: readonly EnemyContact[]): readonly EnemyContact[] {
  return contacts
    .filter(
      (contact) =>
        contact.visibility === 'visible' &&
        contact.meleeState?.phase !== 'incapacitated' &&
        contact.equipment?.ranged !== undefined,
    )
    .sort((left, right) => compareIdentifiers(left.entityId, right.entityId))
    .slice(0, MAX_RANGED_CONTACTS);
}

function relevantObstacle(
  start: GroundPointMeters,
  destination: GroundPointMeters,
  offsets: readonly GroundPointMeters[],
  obstacles: readonly ArenaObstacle[],
): { obstacle: ArenaObstacle; expanded: ReturnType<typeof expandForFormation> } | undefined {
  return obstacles
    .map((obstacle) => ({
      obstacle,
      distanceFromStart: distance(start, {
        x: (obstacle.boundsMeters.minX + obstacle.boundsMeters.maxX) / 2,
        z: (obstacle.boundsMeters.minZ + obstacle.boundsMeters.maxZ) / 2,
      }),
      expanded: expandForFormation(
        obstacle.boundsMeters,
        offsets,
        CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS,
      ),
    }))
    .filter(({ expanded }) => segmentEntersBounds({ from: start, to: destination }, expanded))
    .sort(
      (left, right) =>
        left.distanceFromStart - right.distanceFromStart ||
        compareIdentifiers(left.obstacle.obstacleId, right.obstacle.obstacleId),
    )[0];
}

function approachWaypoints(
  start: GroundPointMeters,
  destination: GroundPointMeters,
  expanded: ReturnType<typeof expandForFormation>,
): readonly {
  side: 'low' | 'high';
  waypoints: readonly [GroundPointMeters, GroundPointMeters, GroundPointMeters];
}[] {
  const alongX = Math.abs(destination.x - start.x) >= Math.abs(destination.z - start.z);
  if (alongX) {
    const nearX = destination.x >= start.x ? expanded.minX : expanded.maxX;
    const farX = destination.x >= start.x ? expanded.maxX : expanded.minX;
    return [
      {
        side: 'low',
        waypoints: [
          { x: nearX, z: expanded.minZ - APPROACH_CLEARANCE_METERS },
          { x: farX, z: expanded.minZ - APPROACH_CLEARANCE_METERS },
          destination,
        ],
      },
      {
        side: 'high',
        waypoints: [
          { x: nearX, z: expanded.maxZ + APPROACH_CLEARANCE_METERS },
          { x: farX, z: expanded.maxZ + APPROACH_CLEARANCE_METERS },
          destination,
        ],
      },
    ];
  }
  const nearZ = destination.z >= start.z ? expanded.minZ : expanded.maxZ;
  const farZ = destination.z >= start.z ? expanded.maxZ : expanded.minZ;
  return [
    {
      side: 'low',
      waypoints: [
        { x: expanded.minX - APPROACH_CLEARANCE_METERS, z: nearZ },
        { x: expanded.minX - APPROACH_CLEARANCE_METERS, z: farZ },
        destination,
      ],
    },
    {
      side: 'high',
      waypoints: [
        { x: expanded.maxX + APPROACH_CLEARANCE_METERS, z: nearZ },
        { x: expanded.maxX + APPROACH_CLEARANCE_METERS, z: farZ },
        destination,
      ],
    },
  ];
}

function segmentStaysOnSide(
  segment: Segment,
  expanded: ReturnType<typeof expandForFormation>,
  alongX: boolean,
  side: 'low' | 'high',
): boolean {
  const primaryFrom = alongX ? segment.from.x : segment.from.z;
  const primaryTo = alongX ? segment.to.x : segment.to.z;
  const lateralFrom = alongX ? segment.from.z : segment.from.x;
  const lateralTo = alongX ? segment.to.z : segment.to.x;
  const primaryMin = alongX ? expanded.minX : expanded.minZ;
  const primaryMax = alongX ? expanded.maxX : expanded.maxZ;
  const delta = primaryTo - primaryFrom;
  let enter = 0;
  let exit = 1;
  if (Math.abs(delta) <= EPSILON) {
    if (primaryFrom < primaryMin || primaryFrom > primaryMax) return true;
  } else {
    const first = (primaryMin - primaryFrom) / delta;
    const second = (primaryMax - primaryFrom) / delta;
    enter = Math.max(0, Math.min(first, second));
    exit = Math.min(1, Math.max(first, second));
    if (enter > exit) return true;
  }
  const lateralAt = (fraction: number) => lateralFrom + (lateralTo - lateralFrom) * fraction;
  const boundary = alongX
    ? side === 'low'
      ? expanded.minZ
      : expanded.maxZ
    : side === 'low'
      ? expanded.minX
      : expanded.maxX;
  return side === 'low'
    ? lateralAt(enter) <= boundary + EPSILON && lateralAt(exit) <= boundary + EPSILON
    : lateralAt(enter) >= boundary - EPSILON && lateralAt(exit) >= boundary - EPSILON;
}

function planApproach(
  input: CoverRouteInput,
  expanded: ReturnType<typeof expandForFormation>,
  proposal: ReturnType<typeof approachWaypoints>[number],
  contacts: readonly EnemyContact[],
): PlannedApproach | undefined {
  const path: GroundPointMeters[] = [{ ...input.start }];
  let legStart = input.start;
  for (const waypoint of proposal.waypoints) {
    const route = input.navigation.route(legStart, waypoint, input.formationOffsets);
    if (!route) return undefined;
    path.push(...route);
    legStart = waypoint;
  }
  const alongX =
    Math.abs(input.destination.x - input.start.x) >= Math.abs(input.destination.z - input.start.z);
  for (let index = 1; index < path.length; index += 1) {
    if (
      !segmentStaysOnSide(
        { from: path[index - 1], to: path[index] },
        expanded,
        alongX,
        proposal.side,
      )
    ) {
      return undefined;
    }
  }
  return {
    ...proposal,
    travelMeters: pathTravel(path),
    exposedMeters: sampledExposure(path, contacts, input.obstacles, input.terrain),
  };
}

/**
 * Compares the normal known-map route with exactly two obstacle-side approaches.
 * The weights and thresholds are provisional M4 calibration values.
 */
export function selectCoverRoute(input: CoverRouteInput): CoverRouteSelection | undefined {
  if (input.formationOffsets.length === 0) return undefined;
  const contacts = visibleRangedContacts(input.contacts);
  if (contacts.length === 0) return undefined;
  const relevant = relevantObstacle(
    input.start,
    input.destination,
    input.formationOffsets,
    input.obstacles,
  );
  if (!relevant) return undefined;
  const directRoute = input.navigation.route(
    input.start,
    input.destination,
    input.formationOffsets,
  );
  if (!directRoute) return undefined;
  const directPath = [input.start, ...directRoute];
  const directTravelMeters = pathTravel(directPath);
  const directExposedMeters = sampledExposure(directPath, contacts, input.obstacles, input.terrain);
  const approaches = approachWaypoints(input.start, input.destination, relevant.expanded)
    .map((proposal) => planApproach(input, relevant.expanded, proposal, contacts))
    .filter((approach): approach is PlannedApproach => approach !== undefined)
    .sort(
      (left, right) =>
        left.travelMeters +
          left.exposedMeters * EXPOSURE_TRAVEL_WEIGHT -
          (right.travelMeters + right.exposedMeters * EXPOSURE_TRAVEL_WEIGHT) ||
        (left.side === 'low' ? -1 : 1),
    );
  const selected = approaches[0];
  if (!selected) return undefined;
  const directScore = directTravelMeters + directExposedMeters * EXPOSURE_TRAVEL_WEIGHT;
  const selectedScore = selected.travelMeters + selected.exposedMeters * EXPOSURE_TRAVEL_WEIGHT;
  const exposureImprovement = directExposedMeters - selected.exposedMeters;
  if (
    exposureImprovement < MINIMUM_EXPOSURE_IMPROVEMENT_METERS ||
    directScore - selectedScore < MINIMUM_SCORE_IMPROVEMENT_METERS
  ) {
    return undefined;
  }
  const rounded = (value: number) => Math.round(value * 10) / 10;
  return {
    waypoints: selected.waypoints,
    travelMeters: selected.travelMeters,
    directTravelMeters,
    exposedMeters: selected.exposedMeters,
    directExposedMeters,
    reason: `screened by ${relevant.obstacle.obstacleId}: ${rounded(exposureImprovement)} m less observed ranged exposure for ${rounded(selected.travelMeters - directTravelMeters)} m extra travel`,
  };
}
