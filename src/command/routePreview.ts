import type {
  ArenaObstacle,
  FactionObservation,
  GroundPointMeters,
  LivingEntity,
  ObservedGroup,
} from '../../packages/contracts/src/index.js';
import { mountedFordTraversalProfile } from '../../packages/simulation/src/mountedFordTraversal.js';
import { planFormationRoute } from '../../packages/simulation/src/movement.js';
import { mountedSlot, riderLoadKilograms } from '../../packages/simulation/src/mounts.js';
import { staticSweepIsClear } from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import {
  INFANTRY_TRAVERSAL_PROFILE,
  type TerrainTraversalProfile,
} from '../../packages/simulation/src/terrainProfiles.js';
import {
  MOUNTED_FORD_RULESET_ID,
  supportsTerrainTrafficRuleset,
} from '../../packages/simulation/src/rulesets.js';
import { findNarrowGates } from '../../packages/simulation/src/traffic.js';
import {
  draftRouteTraversalProfile,
  observedParkedVehicleObstacles,
} from '../../packages/simulation/src/vehiclePlanning.js';

export interface RoutePreview {
  readonly kind: 'formation' | 'single-file' | 'unreachable';
  readonly points: GroundPointMeters[];
  readonly destination: GroundPointMeters;
  readonly terrainCostMeters?: number;
  readonly reason?: 'mixed-mounts';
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
  profile = INFANTRY_TRAVERSAL_PROFILE,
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
              profile,
              groundWetnessFraction,
            ).travelCostMeters,
        ),
      )
    );
  }, 0);
  return Number.isFinite(cost) ? { terrainCostMeters: cost } : {};
}

function mountedFordRoutePreview(
  observation: FactionObservation,
  group: ObservedGroup,
  members: readonly LivingEntity[],
  terrain: TerrainModel,
  obstacles: readonly ArenaObstacle[],
  destination: GroundPointMeters,
): RoutePreview | undefined {
  const memberIds = new Set(members.map(({ entityId }) => entityId));
  const mounts = group.memberIds
    .filter((id) => memberIds.has(id))
    .flatMap((id) =>
      (observation.mounts ?? []).filter(
        ({ phase, riderEntityId }) => phase === 'mounted' && riderEntityId === id,
      ),
    );
  if (!mounts.length) return undefined;
  const unreachable: RoutePreview = { kind: 'unreachable', points: [], destination };
  if (mounts.length !== members.length) return { ...unreachable, reason: 'mixed-mounts' };
  const center = {
    x: members.reduce((sum, member) => sum + member.positionMeters.x, 0) / members.length,
    z: members.reduce((sum, member) => sum + member.positionMeters.z, 0) / members.length,
  };
  const facing = Math.atan2(destination.x - center.x, destination.z - center.z);
  const files = Math.min(
    mounts.length,
    group.formation?.filesPerRank ?? Math.ceil(Math.sqrt(mounts.length)),
  );
  const offset = [{ x: 0, z: 0 }];
  const routes = mounts.map(({ horseEntityId, riderEntityId }, index) => {
    const horse = observation.animalContacts?.find(
      ({ entityId, visibility }) => entityId === horseEntityId && visibility === 'visible',
    );
    const rider = members.find(({ entityId }) => entityId === riderEntityId);
    if (!horse?.ownHorseCondition || !rider) return undefined;
    const profile = mountedFordTraversalProfile(
      horse.profileId,
      riderLoadKilograms(rider),
      horse.ownHorseCondition.injuryFraction,
    );
    const navigation = new TerrainNavigation(terrain, obstacles, profile);
    const wetness = navigation.setGroundWetness(
      observation.environment?.groundWetnessFraction ?? 0,
    );
    const start = { x: horse.positionMeters.x, z: horse.positionMeters.z };
    const slot = mountedSlot(destination, facing, index, files, false);
    const waypoints = navigation.route(start, slot, offset);
    if (!waypoints) return undefined;
    const points = completeRoute(start, waypoints);
    return { points, ...terrainCost(terrain, points, offset, wetness, profile) };
  });
  const [first] = routes;
  if (!first || routes.some((route) => route === undefined)) return unreachable;
  return { kind: 'formation', destination, ...first };
}

/** Estimate a friendly group's route from terrain and the faction's planning geometry. */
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

  const centroid = members.reduce(
    (centroid, member) => ({
      x: centroid.x + member.positionMeters.x / members.length,
      z: centroid.z + member.positionMeters.z / members.length,
    }),
    { x: 0, z: 0 },
  );
  const offsets = members.map((member) => ({
    x: member.positionMeters.x - centroid.x,
    z: member.positionMeters.z - centroid.z,
  }));
  const team =
    members.length === 1
      ? observation.harnesses?.find(
          ({ phase, driverEntityId }) =>
            phase === 'harnessed' && driverEntityId === members[0].entityId,
        )
      : undefined;
  const vehicle = observation.vehicleContacts?.find(
    ({ vehicleId }) => vehicleId === team?.vehicleId,
  );
  const horse = observation.animalContacts?.find(
    ({ entityId }) => entityId === team?.horseEntityId,
  );
  const start = horse ? { x: horse.positionMeters.x, z: horse.positionMeters.z } : centroid;
  const profile: TerrainTraversalProfile =
    vehicle && horse
      ? draftRouteTraversalProfile(vehicle.profileId, horse.body.clearanceRadiusMeters)
      : INFANTRY_TRAVERSAL_PROFILE;
  const authoredObstacles = observation.obstacles ?? [];
  const obstacles = [
    ...authoredObstacles,
    ...observedParkedVehicleObstacles(
      observation.vehicleContacts?.filter(({ vehicleId }) => vehicleId !== team?.vehicleId) ?? [],
    ),
  ];
  const terrain = observation.terrain ? new TerrainModel(arena, observation.terrain) : undefined;
  if (observation.rulesetId === MOUNTED_FORD_RULESET_ID && terrain) {
    const mounted = mountedFordRoutePreview(
      observation,
      group,
      members,
      terrain,
      obstacles,
      copiedDestination,
    );
    if (mounted) return mounted;
  }
  const gates = supportsTerrainTrafficRuleset(observation.rulesetId)
    ? findNarrowGates(authoredObstacles)
    : [];
  const planning = terrain ? new TerrainNavigation(terrain, obstacles, profile, gates) : undefined;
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
      ...terrainCost(terrain, points, offsets, groundWetnessFraction, profile),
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
    ...terrainCost(terrain, points, [{ x: 0, z: 0 }], groundWetnessFraction, profile),
  };
}
