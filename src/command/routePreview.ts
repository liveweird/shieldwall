import type {
  FactionObservation,
  GroundPointMeters,
  ObservedGroup,
} from '../../packages/contracts/src/index.js';
import { planFormationRoute } from '../../packages/simulation/src/movement.js';
import { staticSweepIsClear } from '../../packages/simulation/src/spatial.js';

export interface RoutePreview {
  readonly kind: 'formation' | 'single-file' | 'unreachable';
  readonly points: GroundPointMeters[];
  readonly destination: GroundPointMeters;
}

function finitePoint(point: GroundPointMeters): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function selectedMembers(observation: FactionObservation, group: ObservedGroup) {
  const memberIds = new Set(group.movementMemberIds ?? group.memberIds);
  return observation.ownEntities.filter((entity) => memberIds.has(entity.entityId));
}

function completeRoute(
  start: GroundPointMeters,
  waypoints: readonly GroundPointMeters[],
): GroundPointMeters[] {
  const first = waypoints[0];
  return first?.x === start.x && first.z === start.z
    ? waypoints.map((point) => ({ ...point }))
    : [{ ...start }, ...waypoints.map((point) => ({ ...point }))];
}

/**
 * Estimate a selected friendly group's route from faction-visible static geometry only.
 * This is deliberately not the authoritative adaptive route: dynamic occupancy and enemy
 * contacts cannot influence the result.
 */
export function calculateRoutePreview(
  observation: FactionObservation,
  groupId: string,
  destination: GroundPointMeters,
): RoutePreview | null {
  const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  const arena = observation.arenaBoundsMeters;
  if (!group || !arena) return null;

  const members = selectedMembers(observation, group);
  const copiedDestination = { ...destination };
  if (
    !finitePoint(destination) ||
    members.length === 0 ||
    members.length !== (group.movementMemberIds ?? group.memberIds).length
  ) {
    return { kind: 'unreachable', points: [], destination: copiedDestination };
  }

  const start = members.reduce(
    (centroid, member) => ({
      x: centroid.x + member.positionMeters.x / members.length,
      z: centroid.z + member.positionMeters.z / members.length,
    }),
    { x: 0, z: 0 },
  );
  const offsets = members.map((member) => ({
    x: member.positionMeters.x - start.x,
    z: member.positionMeters.z - start.z,
  }));
  const obstacles = observation.obstacles ?? [];

  const destinationFootprintIsClear = offsets.every((offset) => {
    const point = {
      x: destination.x + offset.x,
      z: destination.z + offset.z,
    };
    return staticSweepIsClear({ from: point, to: point }, arena, obstacles);
  });
  if (!destinationFootprintIsClear) {
    return { kind: 'unreachable', points: [], destination: copiedDestination };
  }

  const formationRoute = planFormationRoute(start, destination, offsets, arena, obstacles);
  if (formationRoute !== undefined) {
    return {
      kind: 'formation',
      points: completeRoute(start, formationRoute),
      destination: copiedDestination,
    };
  }

  const singleFileRoute = planFormationRoute(
    start,
    destination,
    [{ x: 0, z: 0 }],
    arena,
    obstacles,
  );
  if (singleFileRoute === undefined) {
    return { kind: 'unreachable', points: [], destination: copiedDestination };
  }
  return {
    kind: 'single-file',
    points: completeRoute(start, singleFileRoute),
    destination: copiedDestination,
  };
}
