import type {
  ArenaObstacle,
  ArenaBoundsMeters,
  FactionObservation,
  GroundPointMeters,
  LivingEntity,
  MoveWaypoint,
  ObservedGroup,
} from '../../packages/contracts/src/index.js';
import { createAdaptivePlan } from '../../packages/simulation/src/adaptiveMovement.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import {
  planBridgeCompanyLeg,
  planBridgeCompanyRoute,
} from '../../packages/simulation/src/bridgeCompanyRoute.js';
import { planFormationRoute } from '../../packages/simulation/src/movement.js';
import { canFollowOrders } from '../../packages/simulation/src/morale.js';
import { isKnightsTowerScenario } from '../../packages/simulation/src/knightsTowerScenario.js';
import { planObservedMountedRoute } from '../../packages/simulation/src/observedMountedPlanning.js';
import {
  CHARACTER_RADIUS_METERS,
  staticSweepIsClear,
} from '../../packages/simulation/src/spatial.js';
import { planStairGroupTransfer } from '../../packages/simulation/src/surfaceGroups.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { terrainGatesForRuleset } from '../../packages/simulation/src/terrainBottlenecks.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import {
  type SupportedPosition,
  WalkableStructureGeometry,
} from '../../packages/simulation/src/walkableStructure.js';
import {
  INFANTRY_TRAVERSAL_PROFILE,
  riddenTraversalProfile,
  type TerrainTraversalProfile,
} from '../../packages/simulation/src/terrainProfiles.js';
import {
  OVERLAP_V2_RULESET_ID,
  RAISED_DECK_WAYPOINTS_RULESET_ID,
  TOWER_COMPANIES_RECOVERY_RULESET_ID,
  supportsRaisedBridgeCompaniesRuleset,
  supportsRaisedBridgeRankRuleset,
  supportsBridgeCompanyWaypointGroup,
  supportsRaisedBridgeRuleset,
  supportsSurfaceWaypointGroup,
  supportsMountedFordRuleset,
  supportsMountedPassageWaypoints,
  supportsTerrainGateRuleset,
  supportsTerrainTrafficRuleset,
  supportsShiftingTerrainGateRuleset,
  supportsWalkablePerimeterRuleset,
} from '../../packages/simulation/src/rulesets.js';
import { findNarrowGates, type NarrowGate } from '../../packages/simulation/src/traffic.js';
import {
  draftRouteTraversalProfile,
  observedParkedVehicleObstacles,
} from '../../packages/simulation/src/vehiclePlanning.js';

export interface RoutePreview {
  readonly kind: 'formation' | 'single-file' | 'unreachable';
  readonly points: RoutePreviewPoint[];
  readonly destination: RoutePreviewPoint;
  readonly destinationSurfaceId?: string;
  readonly terrainCostMeters?: number;
  readonly reason?: 'mixed-mounts' | 'unaligned-formation' | 'in-transit';
  readonly stops?: readonly (MoveWaypoint & RoutePreviewPoint)[];
  readonly waypointEditKeys?: readonly string[];
  readonly waypointKinds?: readonly ('move' | 'attack')[];
  readonly legs?: readonly RoutePreviewLeg[];
  readonly blockedWaypointIndex?: number;
}

interface RoutePreviewLeg {
  readonly kind: 'formation' | 'single-file';
  readonly points: readonly RoutePreviewPoint[];
}

export interface RoutePreviewPoint extends GroundPointMeters {
  readonly y?: number;
  readonly supportId?: string;
}

let lastTerrainKey: string | undefined;
let lastTerrainModel: TerrainModel | undefined;

let lastBridgeRank:
  | {
      battleId: string;
      scenarioId: string;
      geometry: WalkableStructureGeometry;
    }
  | undefined;

function bridgeRankGeometry(
  observation: FactionObservation,
  arena: ArenaBoundsMeters,
): WalkableStructureGeometry | undefined {
  const { battleId, scenarioId, terrain, walkableStructure } = observation;
  if (!terrain || !walkableStructure) return undefined;
  // The terrain and supports are fixed for the duration of a rank battle.
  if (lastBridgeRank?.battleId !== battleId || lastBridgeRank.scenarioId !== scenarioId) {
    lastBridgeRank = {
      battleId,
      scenarioId,
      geometry: new WalkableStructureGeometry(
        walkableStructure,
        arena,
        true,
        undefined,
        new TerrainModel(arena, terrain),
      ),
    };
  }
  return lastBridgeRank.geometry;
}

function previewTerrainModel(
  observation: FactionObservation,
  arena: ArenaBoundsMeters,
): TerrainModel | undefined {
  if (!observation.terrain) return undefined;
  if (!supportsTerrainGateRuleset(observation.rulesetId))
    return new TerrainModel(arena, observation.terrain);
  const key = JSON.stringify([arena, observation.terrain]);
  if (lastTerrainKey !== key) {
    lastTerrainKey = key;
    lastTerrainModel = new TerrainModel(arena, observation.terrain);
  }
  return lastTerrainModel;
}

function uniqueGates(...lists: readonly (readonly NarrowGate[])[]): NarrowGate[] {
  const gates = new Map<string, NarrowGate>();
  for (const list of lists)
    for (const gate of list) if (!gates.has(gate.key)) gates.set(gate.key, gate);
  return [...gates.values()];
}

function finitePoint(point: GroundPointMeters): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function selectedMembers(observation: FactionObservation, group: ObservedGroup) {
  const memberIds = new Set(group.movementMemberIds ?? group.memberIds);
  return observation.ownEntities.filter((entity) => memberIds.has(entity.entityId));
}

function memberCentroid(members: readonly LivingEntity[]): GroundPointMeters {
  return members.reduce(
    (centroid, member) => ({
      x: centroid.x + member.positionMeters.x / members.length,
      z: centroid.z + member.positionMeters.z / members.length,
    }),
    { x: 0, z: 0 },
  );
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
  snowCoverFraction: number,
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
              snowCoverFraction,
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
  const unreachable: RoutePreview = { kind: 'unreachable', points: [], destination };
  const offset = [{ x: 0, z: 0 }];
  const planned = planObservedMountedRoute(
    observation,
    group,
    members,
    terrain,
    obstacles,
    destination,
  );
  if (planned.kind === 'not-mounted') return undefined;
  if (planned.kind === 'unreachable')
    return planned.reason === 'mixed-mounts'
      ? { ...unreachable, reason: 'mixed-mounts' }
      : unreachable;
  const routes = planned.paths.map(({ start, waypoints, groundWetnessFraction, profile }) => {
    const points = completeRoute(start, waypoints);
    return {
      points,
      ...terrainCost(terrain, points, offset, groundWetnessFraction, 0, profile),
    };
  });
  const [first] = routes;
  if (!first) return unreachable;
  return { kind: 'formation', destination, ...first };
}

export const STAIR_RECOVERY_UNAVAILABLE =
  'Wait for the company to finish crossing the stair before moving back.';

export function stairRecoveryUnavailable(
  group: ObservedGroup | undefined,
  destinationSurfaceId: string | undefined,
): string | undefined {
  const recovery = group?.stairRecovery;
  return recovery && recovery.sourceSupportId === destinationSurfaceId && !recovery.available
    ? STAIR_RECOVERY_UNAVAILABLE
    : undefined;
}

export const STAIR_RECOVERY_DESTINATION_UNAVAILABLE =
  'Choose a recovery stop with room for the whole company.';

export function stairRecoveryDestinationUnavailable(
  observation: FactionObservation,
  placements: readonly { group: ObservedGroup; destination: GroundPointMeters }[],
  surfaceId: string,
): string | undefined {
  for (const { group, destination } of placements) {
    if (group.stairRecovery?.sourceSupportId !== surfaceId) continue;
    const unavailable = stairRecoveryUnavailable(group, surfaceId);
    if (unavailable) return unavailable;
    const preview = calculateRoutePreview(observation, group.groupId, destination, surfaceId);
    if (!preview || preview.kind === 'unreachable') return STAIR_RECOVERY_DESTINATION_UNAVAILABLE;
  }
}

/** Estimate a friendly group's route from terrain and the faction's planning geometry. */
export function calculateRoutePreview(
  observation: FactionObservation,
  groupId: string,
  destination: GroundPointMeters,
  destinationSurfaceId?: string,
): RoutePreview | null {
  const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  const arena = observation.arenaBoundsMeters;
  if (!group || !arena) return null;

  if (
    supportsRaisedBridgeRankRuleset(observation.rulesetId) ||
    supportsBridgeCompanyWaypointGroup(observation.rulesetId, group.memberIds.length) ||
    (observation.rulesetId === RAISED_DECK_WAYPOINTS_RULESET_ID && group.memberIds.length === 1)
  ) {
    if (!destinationSurfaceId) return null;
    const preview = supportedWaypointRoutePreview(observation, arena, group, [
      { ...destination, surfaceId: destinationSurfaceId },
    ]);
    if (!preview) return null;
    return {
      kind: preview.kind,
      points: preview.points,
      destination: preview.destination,
      destinationSurfaceId: preview.destinationSurfaceId,
    };
  }
  const members = selectedMembers(observation, group);
  const copiedDestination = { ...destination };
  if (
    !finitePoint(destination) ||
    members.length === 0 ||
    members.length !== (group.movementMemberIds ?? group.memberIds).length
  ) {
    return { kind: 'unreachable', points: [], destination: copiedDestination };
  }

  const centroid = memberCentroid(members);
  const shifting = supportsShiftingTerrainGateRuleset(observation.rulesetId);
  const observedOffsets = shifting ? group.moveDestinationOffsetsMeters : undefined;
  const destinationOffsets = group.moveDestinationOffsetsMeters;
  const towerOffsets =
    observation.rulesetId === TOWER_COMPANIES_RECOVERY_RULESET_ID &&
    destinationOffsets?.length === group.memberIds.length
      ? members.map(({ entityId }) => destinationOffsets[group.memberIds.indexOf(entityId)])
      : undefined;
  const offsets =
    towerOffsets ??
    observedOffsets ??
    members.map(({ positionMeters }) => ({
      x: positionMeters.x - centroid.x,
      z: positionMeters.z - centroid.z,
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
  const mount =
    members.length === 1
      ? observation.mounts?.find(
          ({ phase, riderEntityId }) =>
            phase === 'mounted' && riderEntityId === members[0].entityId,
        )
      : undefined;
  const horseId = team?.horseEntityId ?? mount?.horseEntityId;
  const horse = observation.animalContacts?.find(
    ({ entityId, visibility }) => entityId === horseId && visibility === 'visible',
  );
  const start = horse ? { x: horse.positionMeters.x, z: horse.positionMeters.z } : centroid;
  const profile: TerrainTraversalProfile =
    vehicle && horse
      ? draftRouteTraversalProfile(vehicle.profileId, horse.body.clearanceRadiusMeters)
      : mount && horse
        ? riddenTraversalProfile(animalProfile(horse.profileId).traversal)
        : INFANTRY_TRAVERSAL_PROFILE;
  const authoredObstacles = observation.obstacles ?? [];

  if (observation.walkableStructure && destinationSurfaceId) {
    const assignments = new Map(
      (observation.ownSurfaceAssignments ?? []).map(({ entityId, supportId }) => [
        entityId,
        supportId,
      ]),
    );
    const supportIds = new Set(
      members.map(({ entityId }) => assignments.get(entityId) ?? 'ground'),
    );
    const [fromSupportId] = supportIds;
    const radius = CHARACTER_RADIUS_METERS;
    const hasPerimeter = supportsWalkablePerimeterRuleset(observation.rulesetId);
    const bridgeCompany = supportsRaisedBridgeCompaniesRuleset(observation.rulesetId);
    const groupsOnSurfaces =
      hasPerimeter || bridgeCompany || observation.rulesetId === OVERLAP_V2_RULESET_ID;
    const bridgeTerrain =
      supportsRaisedBridgeRuleset(observation.rulesetId) && observation.terrain
        ? new TerrainModel(arena, observation.terrain)
        : undefined;
    const geometry = new WalkableStructureGeometry(
      observation.walkableStructure,
      arena,
      groupsOnSurfaces,
      hasPerimeter ? observation.obstacles : undefined,
      bridgeTerrain,
    );
    const destinationPose = geometry.supportPose(destinationSurfaceId, destination, radius);
    if (supportIds.size === 1 && stairRecoveryUnavailable(group, destinationSurfaceId))
      return {
        kind: 'unreachable',
        points: [],
        destination: destinationPose
          ? { ...destinationPose, supportId: destinationSurfaceId }
          : copiedDestination,
        destinationSurfaceId,
      };
    const fromY = members.reduce(
      (total, { positionMeters }) => total + positionMeters.y / members.length,
      0,
    );
    const fromPosition = { ...centroid, y: fromY };
    if (bridgeCompany) {
      const endpoint = destinationPose
        ? { ...destinationPose, supportId: destinationSurfaceId }
        : { ...destination };
      const unreachable: RoutePreview = {
        kind: 'unreachable',
        points: [],
        destination: endpoint,
        destinationSurfaceId,
      };
      if (!destinationPose || geometry.connection(destinationSurfaceId)) return unreachable;

      const formationIds = group.movementMemberIds ?? group.memberIds;
      const routes = members.map(({ entityId, positionMeters }, index) => {
        const offset =
          group.moveDestinationOffsetsMeters?.[formationIds.indexOf(entityId)] ?? offsets[index];
        const supportId = assignments.get(entityId) ?? 'ground';
        const slot = geometry.supportPose(
          destinationSurfaceId,
          { x: destination.x + offset.x, z: destination.z + offset.z },
          radius,
        );
        if (!slot) return undefined;
        const steps = planBridgeCompanyRoute(
          geometry,
          { positionMeters, supportId },
          { positionMeters: slot, supportId: destinationSurfaceId },
          radius,
        );
        return steps?.map((step) => ({ ...step.positionMeters, supportId: step.supportId }));
      });
      if (routes.some((route) => route === undefined)) return unreachable;
      const rampIndex = routes.findIndex(
        (route, index) =>
          geometry.connection(assignments.get(members[index].entityId) ?? 'ground') ||
          route?.some(({ supportId }) => geometry.connection(supportId)),
      );
      const index = Math.max(0, rampIndex);
      const member = members[index];
      return {
        kind: rampIndex >= 0 ? 'single-file' : 'formation',
        points: [
          { ...member.positionMeters, supportId: assignments.get(member.entityId) ?? 'ground' },
          ...routes[index]!,
        ],
        destination: endpoint,
        destinationSurfaceId,
      };
    }
    if (groupsOnSurfaces && members.length > 1) {
      const slots = offsets.map(({ x, z }) =>
        geometry.supportPose(
          destinationSurfaceId,
          { x: destination.x + x, z: destination.z + z },
          radius,
        ),
      );
      const endpoint = destinationPose
        ? { ...destinationPose, supportId: destinationSurfaceId }
        : { ...destination };
      const unreachable: RoutePreview = {
        kind: 'unreachable',
        points: [],
        destination: endpoint,
        destinationSurfaceId,
      };
      if (geometry.connection(destinationSurfaceId)) return unreachable;
      if (supportIds.size > 1) return { ...unreachable, kind: 'single-file', reason: 'in-transit' };
      if (slots.some((slot) => !slot)) return unreachable;
      if (supportIds.size === 1 && fromSupportId === destinationSurfaceId) {
        const scattered = towerOffsets?.some(
          ({ x, z }, index) =>
            Math.hypot(
              centroid.x + x - members[index].positionMeters.x,
              centroid.z + z - members[index].positionMeters.z,
            ) > 1e-8,
        );
        if (scattered || group.stairRecovery?.sourceSupportId === destinationSurfaceId) {
          const routes = members.map(({ positionMeters }, index) =>
            geometry.restingPointRoute(fromSupportId, positionMeters, slots[index]!, radius, []),
          );
          if (routes.some((route) => route === undefined)) return unreachable;
          const movingIndex = members.findIndex(
            ({ positionMeters }, index) =>
              Math.hypot(positionMeters.x - slots[index]!.x, positionMeters.z - slots[index]!.z) >
              1e-8,
          );
          const index = Math.max(0, movingIndex);
          return {
            kind: 'formation',
            points: [
              { ...members[index].positionMeters, supportId: fromSupportId },
              ...routes[index]!.map(({ positionMeters, supportId }) => ({
                ...positionMeters,
                supportId,
              })),
            ],
            destination: endpoint,
            destinationSurfaceId,
          };
        }
        const route = geometry.restingTranslationRoute(
          fromSupportId,
          centroid,
          destination,
          offsets,
          radius,
        );
        return route
          ? {
              kind: 'formation',
              points: [
                { ...fromPosition, supportId: fromSupportId },
                ...route.map(({ positionMeters, supportId }) => ({ ...positionMeters, supportId })),
              ],
              destination: endpoint,
              destinationSurfaceId,
            }
          : unreachable;
      }
      if (!fromSupportId || supportIds.size !== 1) return unreachable;
      const transfer = planStairGroupTransfer(
        geometry,
        fromSupportId,
        destinationSurfaceId,
        members,
        slots.filter((slot) => slot !== undefined),
      );
      if (!transfer) return unreachable;
      const { entryGate, entry, exit, exitGate, connectionId } = transfer;
      const previewTowerGroundRoute = isKnightsTowerScenario(observation.scenarioId);
      const groundApproach =
        previewTowerGroundRoute && fromSupportId === 'ground'
          ? geometry.restingPointRoute('ground', fromPosition, entryGate, radius, [])
          : undefined;
      const groundDeparture =
        previewTowerGroundRoute && destinationSurfaceId === 'ground' && destinationPose
          ? geometry.restingPointRoute('ground', exitGate, destinationPose, radius, [])
          : undefined;
      if (
        previewTowerGroundRoute &&
        ((fromSupportId === 'ground' && !groundApproach) ||
          (destinationSurfaceId === 'ground' && !groundDeparture))
      )
        return unreachable;
      return {
        kind: 'single-file',
        points: [
          { ...fromPosition, supportId: fromSupportId },
          ...(groundApproach?.map(({ positionMeters, supportId }) => ({
            ...positionMeters,
            supportId,
          })) ?? [{ ...entryGate, supportId: fromSupportId }]),
          { ...entry, supportId: connectionId },
          { ...exit, supportId: connectionId },
          { ...exitGate, supportId: destinationSurfaceId },
          ...(groundDeparture?.map(({ positionMeters, supportId }) => ({
            ...positionMeters,
            supportId,
          })) ?? [endpoint]),
        ],
        destination: endpoint,
        destinationSurfaceId,
      };
    }
    const route =
      supportIds.size === 1 && fromSupportId && destinationPose
        ? geometry.route(
            { supportId: fromSupportId, positionMeters: fromPosition },
            { supportId: destinationSurfaceId, positionMeters: destinationPose },
            radius,
          )
        : undefined;
    if (!route || !destinationPose) {
      return {
        kind: 'unreachable',
        points: [],
        destination: { ...destination },
        destinationSurfaceId,
      };
    }
    return {
      kind: 'formation',
      points: [
        { ...fromPosition, supportId: fromSupportId },
        ...route.map(({ positionMeters, supportId }) => ({ ...positionMeters, supportId })),
      ],
      destination: { ...destinationPose, supportId: destinationSurfaceId },
      destinationSurfaceId,
    };
  }
  const obstacles = [
    ...authoredObstacles,
    ...observedParkedVehicleObstacles(
      observation.vehicleContacts?.filter(({ vehicleId }) => vehicleId !== team?.vehicleId) ?? [],
    ),
  ];
  const terrain = previewTerrainModel(observation, arena);
  if (supportsMountedFordRuleset(observation.rulesetId) && terrain) {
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
    ? uniqueGates(
        findNarrowGates(authoredObstacles),
        terrain
          ? terrainGatesForRuleset(terrain, INFANTRY_TRAVERSAL_PROFILE, observation.rulesetId)
          : [],
      )
    : [];
  const planning = terrain ? new TerrainNavigation(terrain, obstacles, profile, gates) : undefined;
  const groundWetnessFraction =
    planning?.setGroundWetness(observation.environment?.groundWetnessFraction ?? 0) ?? 0;
  const snowCoverFraction =
    planning?.setSnowDepth(observation.environment?.snowDepthMillimeters) ?? 0;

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

  if (shifting && observedOffsets?.length === members.length) {
    const orderedIds = group.movementMemberIds ?? group.memberIds;
    const knownPositions = new Map(
      members.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const moveMembers = orderedIds.map((entityId, index) => ({
      entityId,
      position: knownPositions.get(entityId)!,
      offset: observedOffsets[index],
    }));
    if (
      group.formation &&
      moveMembers.some(
        ({ position, offset }) =>
          (position.x - (centroid.x + offset.x)) ** 2 +
            (position.z - (centroid.z + offset.z)) ** 2 >
          1e-18,
      )
    ) {
      return {
        kind: 'unreachable',
        points: [],
        destination: copiedDestination,
        reason: 'unaligned-formation',
      };
    }
    const plan = createAdaptivePlan(
      moveMembers,
      destination,
      arena,
      obstacles,
      false,
      true,
      planning,
    );
    if (!plan) return { kind: 'unreachable', points: [], destination: copiedDestination };
    if (plan.kind === 'rigid') {
      const first = moveMembers[0];
      const origin = { x: first.position.x - first.offset.x, z: first.position.z - first.offset.z };
      const points = completeRoute(origin, plan.route);
      return {
        kind: 'formation',
        points,
        destination: copiedDestination,
        ...terrainCost(terrain, points, offsets, groundWetnessFraction, snowCoverFraction, profile),
      };
    }

    // Show one planned file member's swept route. The marker stays on the group's destination.
    const lead = plan.members[0];
    const spine = plan.spineRoute.length ? [plan.spineStart, ...plan.spineRoute] : [];
    const { x, z } = knownPositions.get(lead.entityId)!;
    const points = completeRoute({ x, z }, [...lead.feederRoute, ...spine, ...lead.exitRoute]);
    return {
      kind: 'single-file',
      points,
      destination: copiedDestination,
      ...terrainCost(
        terrain,
        points,
        [{ x: 0, z: 0 }],
        groundWetnessFraction,
        snowCoverFraction,
        profile,
      ),
    };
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
      ...terrainCost(terrain, points, offsets, groundWetnessFraction, snowCoverFraction, profile),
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
    ...terrainCost(
      terrain,
      points,
      [{ x: 0, z: 0 }],
      groundWetnessFraction,
      snowCoverFraction,
      profile,
    ),
  };
}

function supportedWaypointRoutePreview(
  observation: FactionObservation,
  arena: ArenaBoundsMeters,
  group: ObservedGroup,
  destinations: readonly MoveWaypoint[],
): RoutePreview | null {
  const bridgeRank = supportsRaisedBridgeRankRuleset(observation.rulesetId);
  const company =
    bridgeRank || supportsBridgeCompanyWaypointGroup(observation.rulesetId, group.memberIds.length);
  const structure = observation.walkableStructure;
  const memberIds = group.movementMemberIds ?? group.memberIds;
  if (
    !structure ||
    !(
      (bridgeRank && destinations.length === 1) ||
      supportsSurfaceWaypointGroup(observation.rulesetId, group.memberIds.length)
    ) ||
    memberIds.length !== group.memberIds.length
  )
    return null;
  let origins: SupportedPosition[] = [];
  for (const entityId of memberIds) {
    const member = observation.ownEntities.find((entity) => entity.entityId === entityId);
    const assignment = observation.ownSurfaceAssignments?.find(
      (pose) => pose.entityId === entityId,
    );
    if (!member || !assignment) return null;
    origins.push({ positionMeters: member.positionMeters, supportId: assignment.supportId });
  }
  // The destination offsets have the same ordering as movementMemberIds.
  const offsets = group.moveDestinationOffsetsMeters;
  const stairLanding = observation.rulesetId === RAISED_DECK_WAYPOINTS_RULESET_ID;
  const terrain = bridgeRank || stairLanding ? undefined : previewTerrainModel(observation, arena);
  if (company && ((!bridgeRank && !terrain) || offsets?.length !== memberIds.length)) return null;
  const geometry = bridgeRank
    ? bridgeRankGeometry(observation, arena)
    : new WalkableStructureGeometry(
        structure,
        arena,
        company,
        undefined,
        terrain,
        stairLanding ? 'stair-landing' : undefined,
      );
  if (!geometry) return null;
  const radius = CHARACTER_RADIUS_METERS;
  const projectedStops = destinations.map((waypoint) => {
    const supportId = waypoint.surfaceId;
    const positionMeters =
      supportId && waypoint.facingRadians === undefined && !geometry.connection(supportId)
        ? geometry.supportPose(supportId, { x: waypoint.x, z: waypoint.z }, radius)
        : undefined;
    const stop = positionMeters ? { ...waypoint, ...positionMeters, supportId } : { ...waypoint };
    return { positionMeters, supportId, stop };
  });
  const stops = projectedStops.map(({ stop }) => stop);
  const legs: RoutePreviewLeg[] = [];
  const points: RoutePreviewPoint[] = [];
  for (const [index, { positionMeters, supportId, stop }] of projectedStops.entries()) {
    const to = positionMeters && supportId ? { positionMeters, supportId } : undefined;
    const plan =
      to && company && offsets
        ? planBridgeCompanyLeg(geometry, origins, stop, offsets, to.supportId, radius)
        : undefined;
    const rampMember =
      plan?.routes.findIndex(
        (route, memberIndex) =>
          geometry.connection(origins[memberIndex].supportId) ||
          route.some(({ supportId }) => geometry.connection(supportId)),
      ) ?? -1;
    const representative = Math.max(0, rampMember);
    const from = origins[representative];
    const route = company ? plan?.routes[representative] : to && geometry.route(from, to, radius);
    if (!route || !to) {
      return {
        kind: 'unreachable',
        points,
        destination: stop,
        destinationSurfaceId: supportId,
        legs,
        stops,
        blockedWaypointIndex: index,
      };
    }

    const legPoints = [
      { ...from.positionMeters, supportId: from.supportId },
      ...route.map((step) => ({ ...step.positionMeters, supportId: step.supportId })),
    ];
    legs.push({ kind: rampMember >= 0 ? 'single-file' : 'formation', points: legPoints });
    points.push(...(index === 0 || company ? legPoints : legPoints.slice(1)));
    origins = plan?.destinations ?? [to];
  }

  return {
    kind: legs.some(({ kind }) => kind === 'single-file') ? 'single-file' : 'formation',
    points,
    destination: stops[stops.length - 1],
    destinationSurfaceId: stops[stops.length - 1].surfaceId,
    legs,
    stops,
  };
}

export function mountedWaypointAssociation(observation: FactionObservation, group: ObservedGroup) {
  if (!supportsMountedPassageWaypoints(observation.rulesetId) || group.memberIds.length !== 1)
    return undefined;
  const riderId = group.memberIds[0];
  const rider = observation.ownEntities.find(({ entityId }) => entityId === riderId);
  if (!rider || !canFollowOrders(rider)) return undefined;
  return observation.mounts?.find(
    ({ riderEntityId, phase }) => riderEntityId === riderId && phase === 'mounted',
  );
}

/**
 * Estimate an ordered ground march assuming the group reforms at each stop.
 * The same observed conditions apply to every leg. A single-file leg may depict
 * a member's path, so render legs separately when their displayed endpoints differ.
 */
export function calculateWaypointRoutePreview(
  observation: FactionObservation,
  groupId: string,
  destinations: readonly MoveWaypoint[],
): RoutePreview | null {
  const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  const arena = observation.arenaBoundsMeters;
  if (!group || !destinations.length || !arena) return null;

  const groupMemberIds = new Set(group.memberIds);
  const mountedWaypoint = mountedWaypointAssociation(observation, group);
  if (
    (!mountedWaypoint &&
      observation.mounts?.some(({ riderEntityId }) => groupMemberIds.has(riderEntityId))) ||
    (mountedWaypoint &&
      destinations.some(
        ({ surfaceId, facingRadians }) => surfaceId !== undefined || facingRadians !== undefined,
      )) ||
    observation.harnesses?.some(({ driverEntityId }) => groupMemberIds.has(driverEntityId)) ||
    observation.ferryContacts?.some(({ ownState }) => ownState?.manifest?.groupId === groupId)
  ) {
    return null;
  }

  if (supportsSurfaceWaypointGroup(observation.rulesetId, group.memberIds.length))
    return supportedWaypointRoutePreview(observation, arena, group, destinations);
  if (observation.walkableStructure) return null;

  const members = selectedMembers(observation, group);
  const centroid = memberCentroid(members);
  const memberIds = group.movementMemberIds ?? group.memberIds;
  const observedOffsets = supportsShiftingTerrainGateRuleset(observation.rulesetId)
    ? group.moveDestinationOffsetsMeters
    : undefined;
  const endpointOffsets = new Map(
    members.map(
      ({ entityId, positionMeters }) =>
        [
          entityId,
          observedOffsets?.[memberIds.indexOf(entityId)] ?? {
            x: positionMeters.x - centroid.x,
            z: positionMeters.z - centroid.z,
          },
        ] as const,
    ),
  );
  let frameFacing =
    group.moveFrameFacingRadians ??
    group.formation?.facingRadians ??
    members.find(({ entityId }) => entityId === memberIds[0])?.facingRadians ??
    0;
  const stops = destinations.map((point) => ({ ...point }));
  const legs: RoutePreviewLeg[] = [];
  const points: RoutePreviewPoint[] = [];
  let kind: RoutePreviewLeg['kind'] = 'formation';
  let totalCost: number | undefined = 0;
  let source = observation;

  for (const [index, stop] of stops.entries()) {
    const leg = calculateRoutePreview(source, groupId, { x: stop.x, z: stop.z });
    if (!leg) return null;
    if (leg.kind === 'unreachable') {
      return { ...leg, points, legs, stops, blockedWaypointIndex: index };
    }

    legs.push({ kind: leg.kind, points: leg.points });
    for (const point of leg.points) {
      const previous = points.at(-1);
      if (!previous || Math.hypot(previous.x - point.x, previous.z - point.z) > 1e-9) {
        points.push(point);
      }
    }
    if (leg.kind === 'single-file') kind = 'single-file';
    totalCost =
      totalCost === undefined || leg.terrainCostMeters === undefined
        ? undefined
        : totalCost + leg.terrainCostMeters;

    if (index + 1 < stops.length) {
      let projectedGroups = source.ownGroups;
      if (stop.facingRadians !== undefined) {
        const rotation = stop.facingRadians - frameFacing;
        const sine = Math.sin(rotation);
        const cosine = Math.cos(rotation);
        frameFacing = stop.facingRadians;
        for (const [id, { x, z }] of endpointOffsets) {
          endpointOffsets.set(id, { x: x * cosine + z * sine, z: z * cosine - x * sine });
        }
        projectedGroups = source.ownGroups.map((candidate) =>
          candidate.groupId === groupId
            ? {
                ...candidate,
                ...(candidate.formation
                  ? { formation: { ...candidate.formation, facingRadians: frameFacing } }
                  : {}),
                ...(observedOffsets?.length === memberIds.length
                  ? {
                      moveDestinationOffsetsMeters: memberIds.map((id) => endpointOffsets.get(id)!),
                    }
                  : {}),
              }
            : candidate,
        );
      }
      source = {
        ...source,
        ownGroups: projectedGroups,
        ...(mountedWaypoint && source.animalContacts
          ? {
              animalContacts: source.animalContacts.map((animal) =>
                animal.entityId === mountedWaypoint.horseEntityId
                  ? {
                      ...animal,
                      positionMeters: { ...animal.positionMeters, x: stop.x, z: stop.z },
                    }
                  : animal,
              ),
            }
          : {}),
        ownEntities: members.map((member) => {
          const offset = endpointOffsets.get(member.entityId)!;
          return {
            ...member,
            positionMeters: {
              ...member.positionMeters,
              x: stop.x + offset.x,
              z: stop.z + offset.z,
            },
          };
        }),
      };
    }
  }
  return {
    kind,
    points,
    destination: { x: stops[stops.length - 1].x, z: stops[stops.length - 1].z },
    legs,
    stops,
    ...(totalCost === undefined ? {} : { terrainCostMeters: totalCost }),
  };
}
