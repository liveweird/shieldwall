import type {
  FactionObservation,
  GroundPointMeters,
  ObservedGroup,
} from '../../packages/contracts/src/index.js';
import { planFormationRoute } from '../../packages/simulation/src/movement.js';
import { staticSweepIsClear } from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { supportsTerrainTrafficRuleset } from '../../packages/simulation/src/rulesets.js';
import { findNarrowGates } from '../../packages/simulation/src/traffic.js';

export interface RoutePreview {
  readonly kind: 'formation' | 'single-file' | 'unreachable';
  readonly points: GroundPointMeters[];
  readonly destination: GroundPointMeters;
  readonly terrainCostMeters?: number;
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

function terrainCost(
  model: TerrainModel | undefined,
  points: readonly GroundPointMeters[],
  offsets: readonly GroundPointMeters[],
  groundWetnessFraction: number,
): Pick<RoutePreview, 'terrainCostMeters'> {
  if (!model) return {};
  const cost = points.slice(1).reduce((total, to, index) => {
    const from = points[index];
    return (
      total +
      Math.max(
        ...offsets.map(
          (offset) =>
            model.inspectSweep(
              {
                from: { x: from.x + offset.x, z: from.z + offset.z },
                to: { x: to.x + offset.x, z: to.z + offset.z },
              },
              INFANTRY_TRAVERSAL_PROFILE,
              groundWetnessFraction,
            ).travelCostMeters,
        ),
      )
    );
  }, 0);
  return Number.isFinite(cost) ? { terrainCostMeters: cost } : {};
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
  const terrain = observation.terrain ? new TerrainModel(arena, observation.terrain) : undefined;
  const gates = supportsTerrainTrafficRuleset(observation.rulesetId)
    ? findNarrowGates(obstacles)
    : [];
  const planning = terrain
    ? new TerrainNavigation(terrain, obstacles, INFANTRY_TRAVERSAL_PROFILE, gates)
    : undefined;
  const groundWetnessFraction =
    planning?.setGroundWetness(observation.environment?.groundWetnessFraction ?? 0) ?? 0;

  const destinationFootprintIsClear = offsets.every((offset) => {
    const point = {
      x: destination.x + offset.x,
      z: destination.z + offset.z,
    };
    return staticSweepIsClear({ from: point, to: point }, arena, obstacles, planning);
  });
  if (!destinationFootprintIsClear) {
    return { kind: 'unreachable', points: [], destination: copiedDestination };
  }

  const formationRoute = planFormationRoute(
    start,
    destination,
    offsets,
    arena,
    obstacles,
    planning,
  );
  if (formationRoute !== undefined) {
    const points = completeRoute(start, formationRoute);
    return {
      kind: 'formation',
      points,
      destination: copiedDestination,
      ...terrainCost(terrain, points, offsets, groundWetnessFraction),
    };
  }

  const singleFileRoute = planFormationRoute(
    start,
    destination,
    [{ x: 0, z: 0 }],
    arena,
    obstacles,
    planning,
  );
  if (singleFileRoute === undefined) {
    return { kind: 'unreachable', points: [], destination: copiedDestination };
  }
  const points = completeRoute(start, singleFileRoute);
  return {
    kind: 'single-file',
    points,
    destination: copiedDestination,
    ...terrainCost(terrain, points, [{ x: 0, z: 0 }], groundWetnessFraction),
  };
}
