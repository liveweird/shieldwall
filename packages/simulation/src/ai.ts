import type {
  AiAction,
  AiDecision,
  AiPlan,
  Command,
  CommandOrder,
  CommandOutcome,
  AnimalContact,
  EnemyContact,
  FactionObservation,
  FormationSpec,
  GroundPointMeters,
  LivingEntity,
  ObservedFireEffect,
  ObservedGroup,
  SkirmishSpec,
  VehicleContact,
} from '../../contracts/src/index.js';
import { selectCoverRoute, type CoverRouteSelection } from './aiRoutes.js';
import { planCommandDelivery, type CommandDeliveryGeometry } from './commanderCommunication.js';
import { getWeaponProfile } from './equipment.js';
import { createFormationPlan } from './formation.js';
import { bodyWithinReach, handPosition, signedFacingDelta } from './meleeGeometry.js';
import { meleeProfile } from './meleeProfiles.js';
import { moveDestinationRejection, planFormationRoute } from './movement.js';
import { planObservedMountedRoute } from './observedMountedPlanning.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
  type MovementPlanningQueries,
} from './spatial.js';
import {
  friendlyBlocksArrowLane,
  nominalArrowLane,
  preferredClearArrowTarget,
  staticBlocksArrowLane,
} from './rangedLane.js';
import { RANGED_PROFILE } from './rangedProfiles.js';
import {
  canSeeContact,
  createBattleVisibilityGeometry,
  type DynamicSightConditions,
  type VisibilityGeometry,
} from './perception.js';
import {
  COVER_ROUTING_RULESET_ID,
  COURIER_CPU_RULESET_ID,
  BOW_COMMITMENT_RULESET_ID,
  MOUNTED_FORD_CURRENT_RULESET_ID,
  STRUCTURES_V3_RULESET_ID,
  ARCHER_DISTRIBUTION_RULESET_ID,
  CLASHES_RULESET_ID,
  FRANKISH_ARCHERS_RULESET_ID,
  supportsCombinedSkirmishRuleset,
  supportsMoveDestinationOffsets,
  supportsPerceptionRuleset,
  supportsTerrainTrafficRuleset,
} from './rulesets.js';
import { TerrainModel } from './terrain.js';
import { terrainGatesForRuleset } from './terrainBottlenecks.js';
import { TerrainNavigation } from './terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE } from './terrainProfiles.js';
import { findNarrowGates, type NarrowGate } from './traffic.js';
import { draftHitchIsAligned, HARNESS_DISTANCE_METERS } from './vehiclePlanning.js';
import { observedFireSightConditions } from './fireVision.js';
import { decideFerryContestedOrders, type FerryContestedAiState } from './ferryContestedAi.js';

const GROUP_EVALUATION_INTERVAL = 10;
const COMMANDER_EVALUATION_INTERVAL = 30;
const COMMITMENT_TICKS = 90;
const SWITCH_MARGIN = 0.15;
const SAFETY_RADIUS_METERS = 7;
const BOW_SUPPORT_HOLD_TICKS = 60;
const BOW_SUPPORT_RECOVERY_TICKS = 90;
const RECENT_SIGHT_TICKS = 450;
const ACTIONS: readonly AiAction[] = ['hold', 'advance', 'engage', 'form', 'withdraw', 'rally'];

function uniqueGates(...lists: readonly (readonly NarrowGate[])[]): NarrowGate[] {
  const gates = new Map<string, NarrowGate>();
  for (const list of lists)
    for (const gate of list) if (!gates.has(gate.key)) gates.set(gate.key, gate);
  return [...gates.values()];
}

interface GroupCommitment {
  readonly groupId: string;
  readonly revision: number;
  readonly participants: string;
  readonly action: AiAction;
  readonly score: number;
  readonly committedUntilTick: number;
  readonly targetId?: string;
  readonly lastOrder?: string;
  readonly pendingCommandId?: string;
  readonly investigatedSight?: readonly string[];
  readonly coverRoute?: CoverRouteCommitment;
  readonly specialistOrder?: string;
  readonly specialistFailures?: number;
  readonly bowSupportUntilTick?: number;
  readonly bowSupportReadyTick?: number;
  readonly finishDrawWindow?: FinishDrawWindow;
}

interface ProtectedDraw {
  readonly entityId: string;
  readonly targetId: string;
  readonly drawStartedTick?: number;
  readonly aimStartedTick: number;
  readonly releaseTick: number;
}

interface FinishDrawWindow {
  readonly commandId: string;
  readonly untilTick: number;
  readonly draws: readonly ProtectedDraw[];
  readonly closed?: true;
}

interface CoverRouteCommitment {
  readonly waypoints: readonly [GroundPointMeters, GroundPointMeters, GroundPointMeters];
  readonly legIndex: number;
  readonly startedTick: number;
  readonly lastProgressTick: number;
  readonly lastDistanceMeters: number;
  readonly reason: string;
  readonly commandId?: string;
}

/** Bounded observation-derived memory. It deliberately contains no authoritative entities. */
export interface AiCommanderState {
  readonly battleId?: string;
  readonly factionId?: string;
  readonly lastDecisionTick?: number;
  readonly plan?: AiPlan;
  readonly reserveReleased: boolean;
  readonly groups: readonly GroupCommitment[];
  readonly ferryContested?: FerryContestedAiState;
  readonly communicationStage?: {
    readonly recipientGroupId: string;
    readonly recipientRevision: number;
    readonly groupId: string;
    readonly commandId: string;
  };
}

interface GroupMetrics {
  readonly members: readonly LivingEntity[];
  readonly centroid: GroundPointMeters;
  readonly steadyFraction: number;
  readonly meanMorale: number;
  readonly meanStamina: number;
  readonly damaged: boolean;
  readonly nearestThreatDistance: number;
  readonly pressureRetreat: boolean;
  readonly recovered: boolean;
}

interface Candidate {
  readonly action: AiAction;
  readonly score: number;
  readonly feasible: boolean;
  readonly order?: CommandOrder;
  readonly targetId?: string;
  readonly investigatedSight?: string;
  readonly coverRoute?: CoverRouteCommitment;
  readonly reason?: string;
  readonly specialist?: boolean;
  readonly specialistOrder?: string;
  readonly bowSupport?: boolean;
}

interface Evaluation {
  readonly group: ObservedGroup;
  readonly previous?: GroupCommitment;
  readonly candidate: Candidate;
  readonly candidates: readonly Candidate[];
  readonly reason: string;
  readonly plan: AiPlan;
  readonly invalidated: boolean;
  readonly finishDrawWindow?: FinishDrawWindow;
}

interface KnownMap {
  readonly planning?: MovementPlanningQueries;
  readonly terrain?: TerrainModel;
  readonly sight?: VisibilityGeometry;
  readonly ambientSightRangeMeters?: number;
  readonly dynamicSight?: DynamicSightConditions;
  readonly flames?: readonly ObservedFireEffect[];
}

interface KnownTerrain {
  readonly model: TerrainModel;
  readonly navigation: MovementPlanningQueries;
}

function commandDeliveryGeometry(
  observation: FactionObservation,
  map: KnownMap,
): CommandDeliveryGeometry | undefined {
  const { arenaBoundsMeters, obstacles = [] } = observation;
  const { terrain, sight, planning } = map;
  if (!arenaBoundsMeters || !terrain || !sight || !planning) return undefined;
  return {
    blocksVision: (from, to) => sight.blocksVision(from, to),
    elevationAt: (point) => terrain.sample(point)?.heightMeters ?? Number.NaN,
    canMove: (from, to) =>
      planFormationRoute(from, to, [{ x: 0, z: 0 }], arenaBoundsMeters, obstacles, planning) !==
      undefined,
  };
}

export function createAiCommanderState(): AiCommanderState {
  return {
    reserveReleased: false,
    groups: [],
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function cleanScore(value: number): number {
  return Math.round(clamp01(value) * 1_000_000) / 1_000_000;
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareId(left: { entityId: string }, right: { entityId: string }): number {
  return compareIdentifiers(left.entityId, right.entityId);
}

function horizontalDistance(left: GroundPointMeters, right: GroundPointMeters): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}

function quantizedPoint(point: GroundPointMeters): GroundPointMeters {
  const coordinate = (meters: number) => {
    const rounded = Math.round(meters * 100) / 100;
    // Recorded JSON coordinates have a single representation for zero.
    return rounded === 0 ? 0 : rounded;
  };
  return { x: coordinate(point.x), z: coordinate(point.z) };
}

function centroid(entities: readonly LivingEntity[]): GroundPointMeters {
  if (entities.length === 0) return { x: 0, z: 0 };
  return entities.reduce(
    (point, entity) => ({
      x: point.x + entity.positionMeters.x / entities.length,
      z: point.z + entity.positionMeters.z / entities.length,
    }),
    { x: 0, z: 0 },
  );
}

function participants(group: ObservedGroup): readonly string[] {
  return [...(group.movementMemberIds ?? group.memberIds)].sort();
}

function groupMembers(
  observation: FactionObservation,
  group: ObservedGroup,
): readonly LivingEntity[] {
  const selected = new Set(participants(group));
  return observation.ownEntities.filter((entity) => selected.has(entity.entityId)).sort(compareId);
}

function rosterMembers(
  observation: FactionObservation,
  group: ObservedGroup,
): readonly LivingEntity[] {
  const selected = new Set(group.memberIds);
  return observation.ownEntities
    .filter((entity) => selected.has(entity.entityId) && entity.condition?.incapacitated !== true)
    .sort(compareId);
}

function metrics(
  observation: FactionObservation,
  group: ObservedGroup,
  contacts: readonly EnemyContact[],
): GroupMetrics {
  const members = groupMembers(observation, group);
  const roster = rosterMembers(observation, group);
  const center = centroid(members);
  const count = Math.max(1, roster.length);
  let steady = 0;
  let morale = 0;
  let stamina = 0;
  let damaged = false;
  const memberIds = new Set(roster.map(({ entityId }) => entityId));
  for (const member of roster) {
    if (member.moraleState?.status === undefined || member.moraleState.status === 'steady')
      steady += 1;
    morale += member.condition?.morale ?? 1;
    stamina += member.condition?.stamina ?? 1;
    damaged ||= (member.condition?.wounds.length ?? 0) > 0;
  }
  damaged ||=
    observation.meleeEvents?.some(
      (event) => memberIds.has(event.targetId) && event.result === 'hit',
    ) ?? false;
  const nearestThreatDistance = members.reduce(
    (nearest, member) =>
      contacts.reduce(
        (memberNearest, contact) =>
          Math.min(
            memberNearest,
            horizontalDistance(member.positionMeters, contact.positionMeters),
          ),
        nearest,
      ),
    Number.POSITIVE_INFINITY,
  );
  const steadyFraction = steady / count;
  const meanMorale = morale / count;
  const meanStamina = stamina / count;
  return {
    members,
    centroid: center,
    steadyFraction,
    meanMorale,
    meanStamina,
    damaged,
    nearestThreatDistance,
    pressureRetreat:
      nearestThreatDistance < SAFETY_RADIUS_METERS &&
      (steadyFraction < 0.5 || meanMorale < 0.4 || meanStamina < 0.2),
    recovered: steadyFraction >= 0.75 && meanMorale >= 0.65 && meanStamina >= 0.5,
  };
}

function visibleContacts(observation: FactionObservation): readonly EnemyContact[] {
  return observation.enemyContacts
    .filter(
      (contact) =>
        contact.visibility === 'visible' && contact.meleeState?.phase !== 'incapacitated',
    )
    .sort(compareId);
}

function isRecentSighting(contact: EnemyContact, tick: number): boolean {
  return (
    contact.visibility === 'last-seen' &&
    contact.meleeState?.phase !== 'incapacitated' &&
    tick - contact.observedTick <= RECENT_SIGHT_TICKS
  );
}

function nearestContact(
  point: GroundPointMeters,
  contacts: readonly EnemyContact[],
): EnemyContact | undefined {
  return [...contacts].sort((left, right) => {
    const difference =
      horizontalDistance(point, left.positionMeters) -
      horizontalDistance(point, right.positionMeters);
    return Math.abs(difference) > 1e-9
      ? difference
      : compareIdentifiers(left.entityId, right.entityId);
  })[0];
}

function tacticalTarget(
  point: GroundPointMeters,
  members: readonly LivingEntity[],
  contacts: readonly EnemyContact[],
  preferExposed: boolean,
): EnemyContact | undefined {
  if (contacts.length === 0) return undefined;
  const nearest = nearestContact(point, contacts)!;
  const exposed = preferExposed
    ? contacts.filter(
        (contact) => contact.shieldBraced !== true && contact.moraleStatus !== 'routing',
      )
    : [];
  const exposedAnchor = nearestContact(point, exposed);
  const useExposed =
    exposedAnchor !== undefined &&
    horizontalDistance(point, exposedAnchor.positionMeters) <=
      horizontalDistance(point, nearest.positionMeters) + 6;
  const anchor = useExposed ? exposedAnchor : nearest;
  const targets = useExposed ? exposed : contacts;
  const groupSpan = members.reduce(
    (span, member) => Math.max(span, horizontalDistance(point, member.positionMeters) * 2),
    0,
  );
  const clusterRadius = Math.min(12, Math.max(4, groupSpan));
  const local = targets.filter(
    (contact) => horizontalDistance(anchor.positionMeters, contact.positionMeters) <= clusterRadius,
  );
  const center = local.reduce(
    (result, contact) => ({
      x: result.x + contact.positionMeters.x / local.length,
      z: result.z + contact.positionMeters.z / local.length,
    }),
    { x: 0, z: 0 },
  );
  return {
    ...anchor,
    positionMeters: { ...anchor.positionMeters, ...center },
  };
}

function maximumReach(members: readonly LivingEntity[]): number {
  let reach = 0.72;
  for (const member of members) {
    const profile = member.equipment && getWeaponProfile(member.equipment.weaponProfileId);
    if (profile) reach = Math.max(reach, profile.reachMeters);
  }
  return reach;
}

function facingToward(from: GroundPointMeters, to: GroundPointMeters): number {
  const raw = Math.atan2(to.x - from.x, to.z - from.z);
  return raw < 0 ? raw + Math.PI * 2 : raw;
}

function angleDifference(left: number, right: number): number {
  return Math.abs(Math.atan2(Math.sin(left - right), Math.cos(left - right)));
}

function translatedOffsets(metrics: GroupMetrics): GroundPointMeters[] {
  return metrics.members.map((member) => ({
    x: member.positionMeters.x - metrics.centroid.x,
    z: member.positionMeters.z - metrics.centroid.z,
  }));
}

function formationRoute(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  destination: GroundPointMeters,
  map: KnownMap,
): GroundPointMeters[] | undefined {
  if (!observation.arenaBoundsMeters || metrics.members.length === 0) return undefined;
  if (observation.rulesetId === MOUNTED_FORD_CURRENT_RULESET_ID && map.terrain) {
    const mounted = planObservedMountedRoute(
      observation,
      group,
      metrics.members,
      map.terrain,
      observation.obstacles ?? [],
      destination,
    );
    if (mounted.kind !== 'not-mounted')
      return mounted.kind === 'formation' ? [...mounted.paths[0].waypoints] : undefined;
  }
  return planFormationRoute(
    metrics.centroid,
    destination,
    translatedOffsets(metrics),
    observation.arenaBoundsMeters,
    observation.obstacles ?? [],
    map.planning,
  );
}

function routeExists(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  destination: GroundPointMeters,
  map: KnownMap,
): boolean {
  return formationRoute(observation, group, metrics, destination, map) !== undefined;
}

function freshMoveRouteExists(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  destination: GroundPointMeters,
  map: KnownMap,
): boolean {
  // Only the ingress preflight uses desired slots. Route planning uses current positions.
  if (supportsMoveDestinationOffsets(observation.rulesetId)) {
    const bounds = observation.arenaBoundsMeters;
    const offsets = group.moveDestinationOffsetsMeters;
    if (!bounds || !offsets || !map.terrain) return false;
    if (moveDestinationRejection(destination, offsets, bounds, map.terrain)) return false;
  }
  return routeExists(observation, group, metrics, destination, map);
}

function routeEscapesFire(
  start: GroundPointMeters,
  route: readonly GroundPointMeters[],
  flames: readonly ObservedFireEffect[],
  formationRadius: number,
): boolean {
  const end = route.at(-1) ?? start;
  return flames.every((flame) => {
    const center = flame.positionMeters;
    const radius = flame.radiusMeters + formationRadius + 1.2;
    if (horizontalDistance(end, center) <= radius) return false;
    const points = [start, ...route];
    return route.every((to, index) => {
      const from = points[index];
      const downhillToFlame =
        (from.x - center.x) * (to.x - from.x) + (from.z - center.z) * (to.z - from.z);
      if (horizontalDistance(from, center) <= radius && downhillToFlame >= 0) return true;
      return !segmentsWithinDistance({ from, to }, { from: center, to: center }, radius);
    });
  });
}

function fireSafetyChoice(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  map: KnownMap,
): readonly Candidate[] | undefined {
  if (!map.flames?.length || !metrics.members.length) return undefined;
  const start = metrics.centroid;
  const formationRadius = Math.max(
    ...metrics.members.map((member) => horizontalDistance(start, member.positionMeters)),
  );
  const moving =
    group.activeOrder.kind === 'move' && group.movement?.status !== 'arrived'
      ? group.activeOrder
      : undefined;
  const threat = map.flames.find((flame) => {
    const center = flame.positionMeters;
    const radius = flame.radiusMeters + formationRadius + 1.8;
    return (
      horizontalDistance(start, center) <= radius ||
      (moving !== undefined &&
        segmentsWithinDistance(
          { from: start, to: moving.destinationMeters },
          { from: center, to: center },
          radius,
        ))
    );
  });
  if (!threat) return undefined;
  const hold: Candidate = { action: 'hold', order: { kind: 'hold' }, feasible: true, score: 0.6 };
  const safe = (target: GroundPointMeters) => {
    const route = formationRoute(observation, group, metrics, target, map);
    return route !== undefined && routeEscapesFire(start, route, map.flames!, formationRadius);
  };
  if (moving && safe(moving.destinationMeters))
    return [hold, { action: 'withdraw', order: moving, feasible: true, score: 1 }];
  const away =
    horizontalDistance(start, threat.positionMeters) < 0.01
      ? (metrics.members[0].facingRadians + Math.PI) % (2 * Math.PI)
      : facingToward(threat.positionMeters, start);
  for (const distance of [8, 11, 5]) {
    for (const offset of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
      const bearing = away + offset;
      const destinationMeters = quantizedPoint({
        x: start.x + Math.sin(bearing) * distance,
        z: start.z + Math.cos(bearing) * distance,
      });
      if (safe(destinationMeters))
        return [
          hold,
          {
            action: 'withdraw',
            order: { kind: 'move', destinationMeters },
            feasible: true,
            score: 1,
          },
        ];
    }
  }
  return [hold, { action: 'withdraw', feasible: false, score: 0 }];
}

interface AdvanceChoice {
  readonly order: CommandOrder;
  readonly coverRoute?: CoverRouteCommitment;
  readonly reason?: string;
}

function advanceOrder(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  target: EnemyContact,
  map: KnownMap,
  contacts: readonly EnemyContact[] = [],
  allowCoverRoute = true,
): AdvanceChoice | undefined {
  const distance = horizontalDistance(metrics.centroid, target.positionMeters);
  if (distance <= 1e-9) return undefined;
  const standOff = Math.max(0.5, maximumReach(metrics.members) * 0.55);
  const scale = Math.max(0, (distance - standOff) / distance);
  const destination = quantizedPoint({
    x: metrics.centroid.x + (target.positionMeters.x - metrics.centroid.x) * scale,
    z: metrics.centroid.z + (target.positionMeters.z - metrics.centroid.z) * scale,
  });
  if (
    observation.rulesetId === COVER_ROUTING_RULESET_ID &&
    allowCoverRoute &&
    map.planning &&
    observation.arenaBoundsMeters
  ) {
    const selection = selectCoverRoute({
      start: metrics.centroid,
      destination,
      formationOffsets: translatedOffsets(metrics),
      obstacles: observation.obstacles ?? [],
      contacts,
      navigation: map.planning,
      terrain: map.terrain,
    });
    const first = selection?.waypoints[0];
    const endpointOffsets = group.moveDestinationOffsetsMeters;
    if (
      selection &&
      first &&
      endpointOffsets &&
      map.terrain &&
      !moveDestinationRejection(first, endpointOffsets, observation.arenaBoundsMeters, map.terrain)
    ) {
      return {
        order: { kind: 'move', destinationMeters: quantizedPoint(first) },
        coverRoute: coverCommitment(selection, observation.tick, metrics.centroid),
        reason: selection.reason,
      };
    }
  }
  return freshMoveRouteExists(observation, group, metrics, destination, map)
    ? { order: { kind: 'move', destinationMeters: destination } }
    : undefined;
}

function coverCommitment(
  selection: CoverRouteSelection,
  tick: number,
  start: GroundPointMeters,
): CoverRouteCommitment {
  return {
    waypoints: selection.waypoints.map(quantizedPoint) as [
      GroundPointMeters,
      GroundPointMeters,
      GroundPointMeters,
    ],
    legIndex: 0,
    startedTick: tick,
    lastProgressTick: tick,
    lastDistanceMeters: horizontalDistance(start, selection.waypoints[0]),
    reason: selection.reason,
  };
}

function reconnaissanceOrder(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  previous: GroupCommitment | undefined,
  map: KnownMap,
): { order: CommandOrder; investigatedSight?: string } | undefined {
  const bounds = observation.arenaBoundsMeters;
  if (!bounds || !metrics.members.length) return undefined;
  // Keep the existing reconnaissance route until arrival, blockage or a visible target.
  if (
    previous?.action === 'advance' &&
    !previous.targetId &&
    group.activeOrder.kind === 'move' &&
    group.movement?.status === 'moving'
  ) {
    return { order: group.activeOrder };
  }
  const memories = observation.enemyContacts.filter(
    (contact) =>
      isRecentSighting(contact, observation.tick) &&
      !previous?.investigatedSight?.includes(`${contact.entityId}:${contact.observedTick}`),
  );
  const remembered = nearestContact(metrics.centroid, memories);
  if (remembered && horizontalDistance(metrics.centroid, remembered.positionMeters) > 2) {
    const advance = advanceOrder(observation, group, metrics, remembered, map);
    if (advance) {
      return {
        order: advance.order,
        investigatedSight: `${remembered.entityId}:${remembered.observedTick}`,
      };
    }
  }

  const bearing = metrics.members[0].facingRadians;
  for (const distance of [12, 8, 4]) {
    for (const offset of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const direction = bearing + offset;
      const destination = quantizedPoint({
        x: metrics.centroid.x + Math.sin(direction) * distance,
        z: metrics.centroid.z + Math.cos(direction) * distance,
      });
      if (
        destination.x <= bounds.minX ||
        destination.x >= bounds.maxX ||
        destination.z <= bounds.minZ ||
        destination.z >= bounds.maxZ ||
        (group.activeOrder.kind === 'move' &&
          horizontalDistance(destination, group.activeOrder.destinationMeters) < 1)
      )
        continue;
      if (freshMoveRouteExists(observation, group, metrics, destination, map)) {
        return { order: { kind: 'move', destinationMeters: destination } };
      }
    }
  }
  return undefined;
}

function withdrawalOrder(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  contacts: readonly EnemyContact[],
  map: KnownMap,
): CommandOrder | undefined {
  const threat = nearestContact(metrics.centroid, contacts);
  if (!threat || !observation.arenaBoundsMeters) return undefined;
  const dx = metrics.centroid.x - threat.positionMeters.x;
  const dz = metrics.centroid.z - threat.positionMeters.z;
  const length = Math.max(1e-9, Math.hypot(dx, dz));
  for (const retreatDistance of [8, 6, 4, 2]) {
    const destination = quantizedPoint({
      x: metrics.centroid.x + (dx / length) * retreatDistance,
      z: metrics.centroid.z + (dz / length) * retreatDistance,
    });
    if (
      horizontalDistance(destination, threat.positionMeters) >
        horizontalDistance(metrics.centroid, threat.positionMeters) &&
      routeExists(observation, group, metrics, destination, map)
    ) {
      return { kind: 'move', destinationMeters: destination, style: 'withdraw' };
    }
  }
  return undefined;
}

function formationFor(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  target: EnemyContact,
  planning?: MovementPlanningQueries,
): FormationSpec | undefined {
  if (metrics.members.length < 2) return undefined;
  const facingRadians = facingToward(metrics.centroid, target.positionMeters);
  const filesPerRank = Math.min(group.formation?.filesPerRank ?? 4, metrics.members.length);
  const spearCount = metrics.members.filter(
    (member) =>
      member.equipment && getWeaponProfile(member.equipment.weaponProfileId)?.kind === 'spear',
  ).length;
  const shieldwall =
    group.formation?.stance === 'shieldwall' ||
    (metrics.members.length >= 3 && spearCount >= Math.ceil(metrics.members.length / 2));
  const desired: FormationSpec = {
    filesPerRank,
    facingRadians,
    ...(shieldwall ? { stance: 'shieldwall' } : {}),
  };
  const current = group.formation;
  const meaningful =
    !current ||
    current.filesPerRank !== desired.filesPerRank ||
    current.stance !== desired.stance ||
    angleDifference(current.facingRadians, desired.facingRadians) > 0.15;
  if (!meaningful || !observation.arenaBoundsMeters) return undefined;
  const feasible = createFormationPlan(
    metrics.members.map((member) => ({
      entityId: member.entityId,
      position: member.positionMeters,
    })),
    metrics.centroid,
    desired,
    observation.arenaBoundsMeters,
    observation.obstacles ?? [],
    planning,
  );
  return feasible ? desired : undefined;
}

function inMeleeReach(member: LivingEntity, contact: EnemyContact): boolean {
  const weapon = member.equipment && getWeaponProfile(member.equipment.weaponProfileId);
  if (!weapon || (member.moraleState && member.moraleState.status !== 'steady')) return false;
  const profile = meleeProfile(weapon);
  const halfArc = member.shieldBraced
    ? profile.strikeHalfArcRadians
    : profile.acquisitionHalfArcRadians;
  return (
    Math.abs(signedFacingDelta(member, contact.positionMeters)) <= halfArc &&
    bodyWithinReach(
      handPosition(member, profile.handLateralOffsetMeters),
      {
        positionMeters: contact.positionMeters,
        facingRadians: contact.facingRadians ?? 0,
      },
      weapon.reachMeters,
    )
  );
}

/** A conservative observed lane check. Actual dispersion and moving-body interception remain authoritative. */
function rangedOpportunity(
  observation: FactionObservation,
  groupMetrics: GroupMetrics,
  visible: readonly EnemyContact[],
  map: KnownMap,
): EnemyContact | undefined {
  if (observation.projectiles === undefined || groupMetrics.nearestThreatDistance < 4)
    return undefined;
  const archers = groupMetrics.members.filter(
    (member) =>
      member.equipment?.ranged &&
      (member.ammunition?.arrowsRemaining ?? 0) > 0 &&
      (member.moraleState?.status === undefined || member.moraleState.status === 'steady'),
  );
  const geometry = map.sight;
  const distribute = observation.rulesetId === ARCHER_DISTRIBUTION_RULESET_ID;
  const individualLanes =
    distribute ||
    observation.rulesetId === STRUCTURES_V3_RULESET_ID ||
    observation.rulesetId === FRANKISH_ARCHERS_RULESET_ID;
  let opportunity: EnemyContact | undefined;
  for (const archer of archers) {
    if (individualLanes) {
      const friendlyLaneIsClear = (contact: EnemyContact) =>
        !friendlyBlocksArrowLane(
          nominalArrowLane(archer.positionMeters, contact.positionMeters),
          archer,
          observation.ownEntities,
        );
      const preferred = preferredClearArrowTarget(
        archer.positionMeters,
        visible,
        (contact) =>
          (!geometry ||
            canSeeContact(
              archer,
              contact,
              geometry,
              map.ambientSightRangeMeters,
              map.dynamicSight,
            )) &&
          (!distribute || friendlyLaneIsClear(contact)),
        observation.obstacles ?? [],
        map.terrain,
      );
      if (preferred && (distribute || friendlyLaneIsClear(preferred))) return preferred;
      continue;
    }
    const target = nearestContact(
      archer.positionMeters,
      geometry
        ? visible.filter((contact) =>
            canSeeContact(archer, contact, geometry, map.ambientSightRangeMeters, map.dynamicSight),
          )
        : visible,
    );
    if (
      !target ||
      horizontalDistance(archer.positionMeters, target.positionMeters) >
        RANGED_PROFILE.maximumAimRangeMeters
    )
      continue;
    const segment = nominalArrowLane(archer.positionMeters, target.positionMeters);
    const obstructed = staticBlocksArrowLane(segment, observation.obstacles ?? [], map.terrain);
    const friendlyInLane = friendlyBlocksArrowLane(segment, archer, observation.ownEntities);
    if (obstructed || friendlyInLane) return undefined;
    opportunity ??= target;
  }
  return opportunity;
}

function drawState(
  entity: LivingEntity,
):
  | Extract<NonNullable<LivingEntity['rangedState']>, { phase: 'drawing' | 'aiming' | 'recovery' }>
  | undefined {
  const state = entity.rangedState;
  return state?.phase === 'drawing' || state?.phase === 'aiming' ? state : undefined;
}

function isProtectedDraw(entity: LivingEntity, draw: ProtectedDraw): boolean {
  const state = drawState(entity);
  return (
    (state?.phase === 'drawing' &&
      state.phaseStartedTick === draw.drawStartedTick &&
      state.phaseEndsTick === draw.aimStartedTick) ||
    (state?.phase === 'aiming' && state.phaseStartedTick === draw.aimStartedTick)
  );
}

function canFinishObservedDraw(
  observation: FactionObservation,
  entity: LivingEntity,
  target: EnemyContact | undefined,
  map: KnownMap,
): boolean {
  if (
    !target ||
    !map.sight ||
    !entity.condition ||
    entity.condition.incapacitated === true ||
    entity.condition.stamina < RANGED_PROFILE.releaseStaminaCost ||
    entity.moraleState?.status !== 'steady' ||
    entity.weaponState?.mode !== 'bow' ||
    !entity.equipment?.ranged ||
    (entity.ammunition?.arrowsRemaining ?? 0) <= 0 ||
    !canSeeContact(entity, target, map.sight, map.ambientSightRangeMeters, map.dynamicSight)
  )
    return false;
  const range = horizontalDistance(entity.positionMeters, target.positionMeters);
  if (range < RANGED_PROFILE.minimumAimRangeMeters || range > RANGED_PROFILE.maximumAimRangeMeters)
    return false;
  const lane = nominalArrowLane(entity.positionMeters, target.positionMeters);
  return (
    !staticBlocksArrowLane(lane, observation.obstacles ?? [], map.terrain) &&
    !friendlyBlocksArrowLane(lane, entity, observation.ownEntities)
  );
}

function finishDrawWindow(
  observation: FactionObservation,
  group: ObservedGroup,
  previous: GroupCommitment | undefined,
  value: GroupMetrics,
  visible: readonly EnemyContact[],
  map: KnownMap,
): FinishDrawWindow | undefined {
  const commandId = group.movement?.commandId;
  if (
    group.activeOrder.kind !== 'shoot' ||
    !commandId ||
    previous?.action !== 'shoot' ||
    previous.pendingCommandId !== commandId ||
    value.nearestThreatDistance < SAFETY_RADIUS_METERS ||
    value.steadyFraction !== 1 ||
    value.meanMorale < 0.65 ||
    value.meanStamina < 0.2 ||
    value.meanStamina >= 0.5
  )
    return undefined;
  const oldWindow = previous.finishDrawWindow;
  if (
    oldWindow?.commandId === commandId &&
    (oldWindow.closed || observation.tick >= oldWindow.untilTick)
  )
    return undefined;
  const originalDraws = oldWindow?.commandId === commandId ? oldWindow.draws : undefined;
  const continuing: ProtectedDraw[] = [];
  for (const entity of value.members) {
    const state = drawState(entity);
    if (!state) continue;
    const original = originalDraws?.find(
      (draw) => draw.entityId === entity.entityId && isProtectedDraw(entity, draw),
    );
    const focus = observation.archerFocus?.find(({ archerId }) => archerId === entity.entityId);
    const target = visible.find(({ entityId }) => entityId === focus?.targetId);
    if (
      !target ||
      (original && original.targetId !== target.entityId) ||
      !canFinishObservedDraw(observation, entity, target, map)
    )
      return undefined;
    if (originalDraws && !original) continue;
    if (original) {
      continuing.push(original);
      continue;
    }
    const aimStartedTick = state.phase === 'drawing' ? state.phaseEndsTick : state.phaseStartedTick;
    continuing.push({
      entityId: entity.entityId,
      targetId: target.entityId,
      ...(state.phase === 'drawing' ? { drawStartedTick: state.phaseStartedTick } : {}),
      aimStartedTick,
      releaseTick: aimStartedTick + RANGED_PROFILE.aimTicks,
    });
  }
  if (!continuing.length) return undefined;
  if (originalDraws) return oldWindow;
  const lastRelease = Math.max(...continuing.map(({ releaseTick }) => releaseTick));
  const delay =
    Math.ceil((lastRelease - observation.tick) / GROUP_EVALUATION_INTERVAL) *
    GROUP_EVALUATION_INTERVAL;
  if (delay <= 0 || delay > 80) return undefined;
  return { commandId, untilTick: observation.tick + delay, draws: continuing };
}

/** An observed archer screen can buy a short pause for a nearby melee line. */
function bowSupportAvailable(
  observation: FactionObservation,
  group: ObservedGroup,
  value: GroupMetrics,
  groups: readonly ObservedGroup[],
  metricByGroup: ReadonlyMap<string, GroupMetrics>,
  visible: readonly EnemyContact[],
  map: KnownMap,
): boolean {
  if (
    observation.projectiles === undefined ||
    !value.recovered ||
    value.nearestThreatDistance < 9 ||
    value.nearestThreatDistance > 26 ||
    value.members.length < 2 ||
    value.members.filter((member) => member.equipment?.ranged).length >= value.members.length / 2
  )
    return false;
  const nearbyThreats = visible.filter(
    (contact) => horizontalDistance(value.centroid, contact.positionMeters) <= 26,
  );
  return groups.some((support) => {
    if (support.groupId === group.groupId || support.activeOrder.kind !== 'shoot') return false;
    const archers = metricByGroup.get(support.groupId);
    if (
      !archers ||
      !archers.recovered ||
      archers.nearestThreatDistance < SAFETY_RADIUS_METERS ||
      fireSafetyChoice(observation, support, archers, map) !== undefined ||
      horizontalDistance(value.centroid, archers.centroid) > 20 ||
      archers.members.filter((member) => member.equipment?.ranged).length < 2
    )
      return false;
    return rangedOpportunity(observation, archers, nearbyThreats, map) !== undefined;
  });
}

const SPECIALIST_FAILURE_LIMIT = 2;
const SPECIALIST_STAGING_DISTANCE_METERS = 14;
const DOG_RELEASE_DISTANCE_METERS = 40;

function visibleAnimalContacts(observation: FactionObservation): readonly AnimalContact[] {
  return (observation.animalContacts ?? [])
    .filter(({ visibility }) => visibility === 'visible')
    .sort((left, right) => compareIdentifiers(left.entityId, right.entityId));
}

function ownVisibleVehicles(observation: FactionObservation): readonly VehicleContact[] {
  return (observation.vehicleContacts ?? [])
    .filter(
      ({ factionId, status, visibility }) =>
        factionId === observation.factionId && status !== 'destroyed' && visibility === 'visible',
    )
    .sort((left, right) => compareIdentifiers(left.vehicleId, right.vehicleId));
}

function nearestWithin<T>(
  origin: GroundPointMeters,
  values: readonly T[],
  point: (value: T) => GroundPointMeters,
  id: (value: T) => string,
  maximumDistanceMeters: number,
): T | undefined {
  return [...values]
    .map((value) => ({
      value,
      distance: horizontalDistance(origin, point(value)),
      id: id(value),
    }))
    .filter(({ distance }) => distance <= maximumDistanceMeters)
    .sort(
      (left, right) => left.distance - right.distance || compareIdentifiers(left.id, right.id),
    )[0]?.value;
}

function specialistFailureCount(
  previous: GroupCommitment | undefined,
  failed: ReadonlySet<string>,
): number {
  return (
    (previous?.specialistFailures ?? 0) +
    (previous?.specialistOrder && previous.pendingCommandId && failed.has(previous.pendingCommandId)
      ? 1
      : 0)
  );
}

interface SpecialistClaims {
  readonly animals: Set<string>;
  readonly vehicles: Set<string>;
}

function specialistCandidate(
  observation: FactionObservation,
  group: ObservedGroup,
  members: readonly LivingEntity[],
  visibleEnemies: readonly EnemyContact[],
  previous: GroupCommitment | undefined,
  failed: ReadonlySet<string>,
  claims: SpecialistClaims,
): Candidate | undefined {
  if (!supportsCombinedSkirmishRuleset(observation.rulesetId)) return undefined;
  const memberIds = new Set(group.memberIds);
  const associationFailures = specialistFailureCount(previous, failed);
  const availableOrder = (order: CommandOrder): boolean =>
    previous?.specialistOrder !== orderKey(order) || associationFailures < SPECIALIST_FAILURE_LIMIT;

  const attachedMember = members
    .map((member) => ({
      member,
      attached:
        (observation.mounts ?? []).some(
          ({ riderEntityId, phase }) => riderEntityId === member.entityId && phase === 'mounted',
        ) ||
        (observation.harnesses ?? []).some(
          ({ driverEntityId, phase }) =>
            driverEntityId === member.entityId && phase === 'harnessed',
        ),
    }))
    .find(({ attached }) => attached)?.member;
  if (attachedMember && group.activeOrder.kind === 'hold' && observation.arenaBoundsMeters) {
    const center = {
      x: (observation.arenaBoundsMeters.minX + observation.arenaBoundsMeters.maxX) / 2,
      z: (observation.arenaBoundsMeters.minZ + observation.arenaBoundsMeters.maxZ) / 2,
    };
    const distance = horizontalDistance(attachedMember.positionMeters, center);
    const fraction = Math.min(1, SPECIALIST_STAGING_DISTANCE_METERS / Math.max(distance, 1e-9));
    const order: CommandOrder = {
      kind: 'move',
      destinationMeters: {
        x:
          attachedMember.positionMeters.x + (center.x - attachedMember.positionMeters.x) * fraction,
        z:
          attachedMember.positionMeters.z + (center.z - attachedMember.positionMeters.z) * fraction,
      },
    };
    if (availableOrder(order))
      return {
        action: 'advance',
        feasible: true,
        score: 1,
        order,
        specialist: true,
        specialistOrder: orderKey(order),
        reason: 'move an attached specialist team into its battlefield lane',
      };
  }

  const dog = (observation.warDogs ?? [])
    .filter(({ handlerEntityId, canCommand }) => memberIds.has(handlerEntityId) && canCommand)
    .sort((left, right) => compareIdentifiers(left.dogEntityId, right.dogEntityId))[0];
  if (dog) {
    const unsafe = dog.fearFraction >= 0.5 || dog.injuryFraction >= 0.5;
    const dogPosition = (observation.animalContacts ?? []).find(
      ({ entityId, visibility }) => entityId === dog.dogEntityId && visibility === 'visible',
    )?.positionMeters;
    const closeVisibleThreat =
      dogPosition !== undefined &&
      visibleEnemies.some(
        ({ positionMeters }) =>
          horizontalDistance(dogPosition, positionMeters) <= DOG_RELEASE_DISTANCE_METERS,
      );
    const action =
      dog.mode === 'released' && (unsafe || visibleEnemies.length === 0)
        ? 'recall'
        : (dog.mode === 'following' || dog.mode === 'holding') && closeVisibleThreat
          ? 'release'
          : undefined;
    if (action) {
      const order: CommandOrder = {
        kind: 'war-dog',
        handlerEntityId: dog.handlerEntityId,
        dogEntityId: dog.dogEntityId,
        action,
      };
      if (availableOrder(order))
        return {
          action: action === 'release' ? 'engage' : 'withdraw',
          feasible: true,
          score: 1,
          order,
          specialist: true,
          specialistOrder: orderKey(order),
          reason:
            action === 'release'
              ? 'release trained dog against a visible threat'
              : 'recall trained dog after lost contact or unsafe condition',
        };
      return {
        action: 'hold',
        feasible: true,
        score: 1,
        specialist: true,
        specialistOrder: orderKey(order),
        reason: 'stop retrying a repeatedly rejected dog command',
      };
    }
  }

  const rider = members
    .filter(
      ({ capabilities }) =>
        capabilities.includes('mount-horse') && !capabilities.includes('drive-vehicle'),
    )
    .sort(compareId)
    .find(
      ({ entityId }) =>
        !(observation.mounts ?? []).some((mount) => mount.riderEntityId === entityId) &&
        !(observation.harnesses ?? []).some((harness) => harness.driverEntityId === entityId),
    );
  if (rider) {
    const horse = nearestWithin(
      rider.positionMeters,
      visibleAnimalContacts(observation).filter(
        ({ entityId, profileId }) => profileId === 'horse-v1' && !claims.animals.has(entityId),
      ),
      ({ positionMeters }) => positionMeters,
      ({ entityId }) => entityId,
      2.4,
    );
    if (horse) {
      const order: CommandOrder = {
        kind: 'mount',
        riderEntityId: rider.entityId,
        horseEntityId: horse.entityId,
      };
      if (availableOrder(order)) {
        claims.animals.add(horse.entityId);
        return {
          action: 'advance',
          feasible: true,
          score: 1,
          order,
          specialist: true,
          specialistOrder: orderKey(order),
          reason: 'board the nearest visible unclaimed horse',
        };
      }
      return {
        action: 'hold',
        feasible: true,
        score: 1,
        specialist: true,
        specialistOrder: orderKey(order),
        reason: 'stop retrying a repeatedly rejected mount claim',
      };
    }
  }

  const driver = members
    .filter(({ capabilities }) => capabilities.includes('drive-vehicle'))
    .sort(compareId)
    .find(
      ({ entityId }) =>
        !(observation.harnesses ?? []).some((harness) => harness.driverEntityId === entityId) &&
        !(observation.mounts ?? []).some((mount) => mount.riderEntityId === entityId),
    );
  if (!driver) return undefined;
  const pair = visibleAnimalContacts(observation)
    .filter(
      ({ entityId, profileId, positionMeters }) =>
        profileId === 'horse-v1' &&
        !claims.animals.has(entityId) &&
        horizontalDistance(driver.positionMeters, positionMeters) <= HARNESS_DISTANCE_METERS,
    )
    .flatMap((horse) =>
      ownVisibleVehicles(observation)
        .filter(
          (vehicle) =>
            !claims.vehicles.has(vehicle.vehicleId) &&
            horizontalDistance(driver.positionMeters, vehicle.positionMeters) <=
              HARNESS_DISTANCE_METERS &&
            draftHitchIsAligned(horse, vehicle, vehicle.body.hitchOffsetMeters),
        )
        .map((vehicle) => ({
          horse,
          vehicle,
          distance:
            horizontalDistance(driver.positionMeters, horse.positionMeters) +
            horizontalDistance(driver.positionMeters, vehicle.positionMeters),
        })),
    )
    .sort(
      (left, right) =>
        left.distance - right.distance ||
        compareIdentifiers(left.horse.entityId, right.horse.entityId) ||
        compareIdentifiers(left.vehicle.vehicleId, right.vehicle.vehicleId),
    )[0];
  if (!pair) return undefined;
  const { horse, vehicle } = pair;
  const order: CommandOrder = {
    kind: 'harness',
    driverEntityId: driver.entityId,
    horseEntityId: horse.entityId,
    vehicleId: vehicle.vehicleId,
  };
  if (!availableOrder(order))
    return {
      action: 'hold',
      feasible: true,
      score: 1,
      specialist: true,
      specialistOrder: orderKey(order),
      reason: 'stop retrying a repeatedly rejected harness claim',
    };
  claims.animals.add(horse.entityId);
  claims.vehicles.add(vehicle.vehicleId);
  return {
    action: 'advance',
    feasible: true,
    score: 1,
    order,
    specialist: true,
    specialistOrder: orderKey(order),
    reason: 'harness the nearest visible unclaimed draft team',
  };
}

function candidateSet(
  observation: FactionObservation,
  group: ObservedGroup,
  groupMetrics: GroupMetrics,
  target: EnemyContact | undefined,
  isReserve: boolean,
  reserveReleased: boolean,
  plan: AiPlan,
  visible: readonly EnemyContact[],
  map: KnownMap,
  previous?: GroupCommitment,
  allowCoverRoute = true,
): readonly Candidate[] {
  const reach = maximumReach(groupMetrics.members);
  const targetDistance = target
    ? groupMetrics.members.reduce(
        (nearest, member) =>
          Math.min(nearest, horizontalDistance(member.positionMeters, target.positionMeters)),
        Number.POSITIVE_INFINITY,
      )
    : Number.POSITIVE_INFINITY;
  const rally =
    !groupMetrics.recovered && groupMetrics.nearestThreatDistance >= SAFETY_RADIUS_METERS;
  const canAct = (!isReserve || reserveReleased) && plan === 'advance' && !rally;
  const geometry = map.sight;
  const eligibleSteady = groupMetrics.members.filter((member) =>
    visible.some(
      (contact) =>
        inMeleeReach(member, contact) &&
        (!geometry ||
          canSeeContact(member, contact, geometry, map.ambientSightRangeMeters, map.dynamicSight)),
    ),
  ).length;
  const stopped = group.movement?.status !== 'moving';
  const engage =
    canAct &&
    target !== undefined &&
    (eligibleSteady >= Math.max(1, Math.ceil(groupMetrics.members.length * 0.35)) ||
      (eligibleSteady > 0 && stopped));
  const advance =
    target && canAct && !engage
      ? advanceOrder(observation, group, groupMetrics, target, map, visible, allowCoverRoute)
      : undefined;
  const withdrawal =
    groupMetrics.pressureRetreat || plan === 'withdraw'
      ? withdrawalOrder(observation, group, groupMetrics, visible, map)
      : undefined;
  const formation = target
    ? groupMetrics.members.some(({ capabilities }) =>
        capabilities.some((capability) =>
          ['mount-horse', 'drive-vehicle', 'handle-war-dog'].includes(capability),
        ),
      )
      ? undefined
      : formationFor(observation, group, groupMetrics, target, map.planning)
    : undefined;
  const facingCorrection =
    target !== undefined &&
    groupMetrics.members.filter(
      (member) =>
        angleDifference(
          member.facingRadians,
          facingToward(member.positionMeters, target.positionMeters),
        ) > 0.15,
    ).length >= Math.max(1, Math.ceil(groupMetrics.members.length / 2));
  const shotTarget =
    plan === 'advance' && !rally
      ? rangedOpportunity(observation, groupMetrics, visible, map)
      : undefined;
  const reconnaissance =
    map.sight && canAct && !target
      ? reconnaissanceOrder(observation, group, groupMetrics, previous, map)
      : undefined;
  const scores: Record<AiAction, Candidate> = {
    hold: {
      action: 'hold',
      feasible: true,
      score: cleanScore(isReserve && !reserveReleased ? 0.82 : target ? 0.2 : 0.62),
      order: { kind: 'hold' },
    },
    advance: {
      action: 'advance',
      feasible:
        canAct &&
        ((target !== undefined && advance !== undefined && !engage) ||
          reconnaissance !== undefined),
      score: cleanScore(0.7 + Math.min(0.12, groupMetrics.meanStamina * 0.12)),
      order: advance?.order ?? reconnaissance?.order,
      targetId: target?.entityId,
      investigatedSight: reconnaissance?.investigatedSight,
      coverRoute: advance?.coverRoute,
      reason: advance?.reason,
    },
    engage: {
      action: 'engage',
      feasible: engage,
      score: cleanScore(0.94 - (1 - groupMetrics.meanStamina) * 0.15),
      order: { kind: 'engage' },
      targetId: target?.entityId,
    },
    form: {
      action: 'form',
      feasible: canAct && formation !== undefined && !engage,
      score: cleanScore(
        facingCorrection && targetDistance <= reach + CHARACTER_RADIUS_METERS + 1
          ? 0.9
          : 0.68 + (group.cohesion ?? 0.5) * 0.06,
      ),
      order: formation ? { kind: 'form', formation } : undefined,
      targetId: target?.entityId,
    },
    withdraw: {
      action: 'withdraw',
      feasible: (groupMetrics.pressureRetreat || plan === 'withdraw') && withdrawal !== undefined,
      score: groupMetrics.pressureRetreat || plan === 'withdraw' ? 1 : 0.1,
      order: withdrawal,
      targetId: target?.entityId,
    },
    rally: {
      action: 'rally',
      feasible: rally,
      score: 0.96,
      order: { kind: 'rally' },
    },
    shoot: {
      action: 'shoot',
      feasible: shotTarget !== undefined,
      score: shotTarget ? 0.91 : 0,
      order: { kind: 'shoot' },
      targetId: shotTarget?.entityId,
    },
  };
  return [
    ...ACTIONS.map((action) => scores[action]),
    ...(observation.projectiles !== undefined ? [scores.shoot] : []),
  ];
}

function chooseCandidate(candidates: readonly Candidate[]): Candidate {
  return candidates.reduce((best, candidate) =>
    candidate.feasible && candidate.score > best.score ? candidate : best,
  );
}

function orderKey(order: CommandOrder | undefined): string | undefined {
  if (order === undefined) return undefined;
  if (order.kind === 'move') {
    return JSON.stringify({
      ...order,
      destinationMeters: quantizedPoint(order.destinationMeters),
    });
  }
  if (order.kind === 'form') {
    return JSON.stringify({
      ...order,
      formation: {
        ...order.formation,
        facingRadians: Math.round(order.formation.facingRadians * 10_000) / 10_000,
      },
    });
  }
  return JSON.stringify(order);
}

function matchingOrder(group: ObservedGroup, order: CommandOrder): boolean {
  if (
    group.activeOrder.kind === 'move' &&
    order.kind === 'move' &&
    group.activeOrder.style === order.style
  ) {
    const tolerance = group.movement?.status === 'arrived' ? 0.15 : 0.75;
    return (
      horizontalDistance(group.activeOrder.destinationMeters, order.destinationMeters) <= tolerance
    );
  }
  return orderKey(group.activeOrder) === orderKey(order);
}

function failedCommands(feedback: readonly CommandOutcome[]): ReadonlySet<string> {
  return new Set(
    feedback
      .filter((outcome) => outcome.status === 'rejected' || outcome.status === 'cancelled')
      .map(({ commandId }) => commandId),
  );
}

function invalidationReason(
  group: ObservedGroup,
  previous: GroupCommitment | undefined,
  visible: readonly EnemyContact[],
  failed: ReadonlySet<string>,
): string | undefined {
  if (!previous) return 'new group';
  if (previous.pendingCommandId && failed.has(previous.pendingCommandId)) return 'command failed';
  if (previous.revision !== group.revision) return 'group changed revision';
  if (previous.participants !== participants(group).join('\u0000'))
    return 'group changed participation';
  if (previous.targetId && !visible.some(({ entityId }) => entityId === previous.targetId))
    return 'lost target';
  if (group.movement?.status === 'arrived' && previous.action === 'advance')
    return 'arrival observed';
  return undefined;
}

const COVER_ROUTE_STUCK_TICKS = 120;
const COVER_ROUTE_PROGRESS_METERS = 0.25;

function coverCombatOverride(
  observation: FactionObservation,
  metrics: GroupMetrics,
  visible: readonly EnemyContact[],
  map: KnownMap,
): boolean {
  const melee = metrics.members.some((member) =>
    visible.some(
      (contact) =>
        inMeleeReach(member, contact) &&
        (!map.sight ||
          canSeeContact(member, contact, map.sight, map.ambientSightRangeMeters, map.dynamicSight)),
    ),
  );
  return melee || rangedOpportunity(observation, metrics, visible, map) !== undefined;
}

function continueCoverRoute(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
  previous: GroupCommitment | undefined,
  visible: readonly EnemyContact[],
  failed: ReadonlySet<string>,
  map: KnownMap,
  plan: AiPlan,
): { candidate?: Candidate; cancellation?: string } | undefined {
  const route = previous?.coverRoute;
  if (observation.rulesetId !== COVER_ROUTING_RULESET_ID || !route) return undefined;
  if (plan !== 'advance') return { cancellation: 'screened route commander changed plan' };
  if (previous.pendingCommandId && failed.has(previous.pendingCommandId)) {
    return { cancellation: 'screened route command failed' };
  }
  if (previous.revision !== group.revision) {
    return { cancellation: 'screened route group changed revision' };
  }
  if (previous.participants !== participants(group).join('\u0000')) {
    return { cancellation: 'screened route roster changed' };
  }
  if (metrics.pressureRetreat) return { cancellation: 'screened route safety override' };
  if (coverCombatOverride(observation, metrics, visible, map)) {
    return { cancellation: 'screened route combat opportunity' };
  }
  const movement = group.movement;
  if (
    route.commandId &&
    movement?.commandId === route.commandId &&
    movement.status === 'blocked' &&
    movement.reason === 'no-route'
  ) {
    return { cancellation: 'screened route blocked with no route' };
  }
  if (route.commandId && movement?.commandId === route.commandId && movement.status === 'arrived') {
    const nextLeg = route.legIndex + 1;
    if (nextLeg >= route.waypoints.length) {
      return { cancellation: 'screened route complete' };
    }
    const destinationMeters = route.waypoints[nextLeg];
    const endpointOffsets = group.moveDestinationOffsetsMeters;
    if (
      !endpointOffsets ||
      !observation.arenaBoundsMeters ||
      !map.terrain ||
      moveDestinationRejection(
        destinationMeters,
        endpointOffsets,
        observation.arenaBoundsMeters,
        map.terrain,
      ) ||
      !formationRoute(observation, group, metrics, destinationMeters, map)
    ) {
      return { cancellation: 'screened route next leg has no route' };
    }
    return {
      candidate: {
        action: 'advance',
        score: previous.score,
        feasible: true,
        order: { kind: 'move', destinationMeters },
        targetId: previous.targetId,
        reason: route.reason,
        coverRoute: {
          ...route,
          legIndex: nextLeg,
          lastProgressTick: observation.tick,
          lastDistanceMeters: horizontalDistance(metrics.centroid, destinationMeters),
          commandId: undefined,
        },
      },
    };
  }
  if (
    route.commandId &&
    movement?.commandId &&
    movement.commandId !== route.commandId &&
    observation.tick - route.startedTick > GROUP_EVALUATION_INTERVAL
  ) {
    return { cancellation: 'screened route command was replaced' };
  }
  const destinationMeters = route.waypoints[route.legIndex];
  const remaining = horizontalDistance(metrics.centroid, destinationMeters);
  const progressed = remaining + COVER_ROUTE_PROGRESS_METERS < route.lastDistanceMeters;
  const lastProgressTick = progressed ? observation.tick : route.lastProgressTick;
  if (observation.tick - lastProgressTick > COVER_ROUTE_STUCK_TICKS) {
    return { cancellation: 'screened route stopped making progress' };
  }
  return {
    candidate: {
      action: 'advance',
      score: previous.score,
      feasible: true,
      order: { kind: 'move', destinationMeters },
      targetId: previous.targetId,
      reason: route.reason,
      coverRoute: {
        ...route,
        lastProgressTick,
        lastDistanceMeters: progressed ? remaining : route.lastDistanceMeters,
      },
    },
  };
}

function commanderPlan(
  observation: FactionObservation,
  previous: AiCommanderState,
  severePressure: boolean,
  needsRally: boolean,
  allSafe: boolean,
): AiPlan {
  const scheduled =
    observation.tick === 1 || (observation.tick - 1) % COMMANDER_EVALUATION_INTERVAL === 0;
  if (severePressure) return 'withdraw';
  if (!scheduled && previous.plan) return previous.plan;
  const visible = visibleContacts(observation);
  if (needsRally && allSafe) return 'rally';
  if (visible.length > 0 || supportsPerceptionRuleset(observation.rulesetId)) return 'advance';
  return 'hold';
}

function decisionReason(
  action: AiAction,
  invalidation: string | undefined,
  isReserve: boolean,
  reserveReleased: boolean,
): string {
  const prefix = invalidation ? `${invalidation}. ` : '';
  if (action === 'withdraw') return `${prefix}pressure and condition require a safer anchor`;
  if (action === 'rally') return `${prefix}recover morale and stamina in safety`;
  if (action === 'engage') return `${prefix}visible target is in plausible weapon reach`;
  if (action === 'advance') return `${prefix}close on visible target to weapon reach`;
  if (action === 'form') return `${prefix}meaningful formation or facing correction`;
  if (action === 'shoot')
    return `${prefix}visible target within bow range and a clear friendly lane`;
  if (isReserve && !reserveReleased) return `${prefix}preserve reserve until contact or damage`;
  return `${prefix}no higher-utility feasible action`;
}

function listeningPostTurn(
  observation: FactionObservation,
  group: ObservedGroup,
  metrics: GroupMetrics,
): Candidate | undefined {
  const [listener] = metrics.members;
  const holding = group.activeOrder.kind === 'hold' && group.movement?.status === 'holding';
  const settled = group.activeOrder.kind === 'form' && group.movement?.status === 'arrived';
  if (
    group.memberIds.length !== 1 ||
    metrics.members.length !== 1 ||
    (!holding && !settled) ||
    metrics.damaged ||
    listener.condition?.incapacitated !== false ||
    listener.meleeState?.phase !== 'ready' ||
    (listener.rangedState !== undefined && listener.rangedState.phase !== 'ready') ||
    listener.weaponState?.mode === 'switching' ||
    !listener.capabilities.includes('group-movement')
  )
    return undefined;
  const report = observation.heardSounds
    ?.filter(
      (sound) =>
        sound.soundClass === 'melee-clash' &&
        sound.listenerEntityId === listener.entityId &&
        horizontalDistance(listener.positionMeters, sound.listenerPositionMeters) <= 0.15 &&
        sound.observedTick <= observation.tick &&
        observation.tick - sound.observedTick < GROUP_EVALUATION_INTERVAL &&
        observation.tick < sound.expiresTick,
    )
    .sort(
      (left, right) =>
        right.observedTick - left.observedTick || compareIdentifiers(left.heardId, right.heardId),
    )[0];
  if (!report) return undefined;
  const facingRadians = (report.bearingSector * Math.PI) / 4;
  if (angleDifference(listener.facingRadians, facingRadians) <= 0.15) return undefined;
  return {
    action: 'form',
    feasible: true,
    score: 0.83,
    order: { kind: 'form', formation: { filesPerRank: 1, facingRadians } },
    reason: 'turn in place toward a recently heard melee clash',
  };
}

export function decideAi(
  observation: FactionObservation,
  previous: AiCommanderState,
  feedback: readonly CommandOutcome[],
  knownTerrain?: KnownTerrain,
  commanderReserveGroups: readonly string[] = [],
  aiDoctrine?: SkirmishSpec['aiDoctrine'],
): {
  state: AiCommanderState;
  commands: readonly Command[];
  decisions: readonly AiDecision[];
} {
  let prior = previous;
  if (
    (prior.battleId !== undefined && prior.battleId !== observation.battleId) ||
    (prior.factionId !== undefined && prior.factionId !== observation.factionId)
  ) {
    prior = createAiCommanderState();
  }
  if (observation.battleOutcome && observation.battleOutcome.status !== 'ongoing') {
    return { state: prior, commands: [], decisions: [] };
  }
  if (prior.lastDecisionTick === observation.tick) {
    return { state: prior, commands: [], decisions: [] };
  }
  const communication = observation.rulesetId === COURIER_CPU_RULESET_ID;
  if (communication && feedback.some(({ status }) => status === 'accepted')) {
    return { state: { ...prior, lastDecisionTick: observation.tick }, commands: [], decisions: [] };
  }

  const obstacles = observation.obstacles ?? [];
  const terrain =
    observation.terrain && observation.arenaBoundsMeters
      ? (knownTerrain?.model ??
        new TerrainModel(observation.arenaBoundsMeters, observation.terrain))
      : undefined;
  const fallbackNavigation =
    terrain && !knownTerrain
      ? new TerrainNavigation(
          terrain,
          obstacles,
          INFANTRY_TRAVERSAL_PROFILE,
          supportsTerrainTrafficRuleset(observation.rulesetId)
            ? uniqueGates(
                findNarrowGates(obstacles),
                terrainGatesForRuleset(terrain, INFANTRY_TRAVERSAL_PROFILE, observation.rulesetId),
              )
            : [],
        )
      : undefined;
  if (observation.environment)
    fallbackNavigation?.setGroundWetness(observation.environment.groundWetnessFraction);
  fallbackNavigation?.setSnowDepth(observation.environment?.snowDepthMillimeters);
  const sight = supportsPerceptionRuleset(observation.rulesetId)
    ? createBattleVisibilityGeometry(obstacles, terrain)
    : undefined;
  const map: KnownMap = {
    terrain,
    planning: terrain ? (knownTerrain?.navigation ?? fallbackNavigation) : undefined,
    sight,
    ambientSightRangeMeters: observation.environment?.ambientSightRangeMeters,
    ...(observation.fireEffects && observation.environment && sight
      ? {
          dynamicSight: observedFireSightConditions(
            observation.fireEffects,
            observation.environment,
            sight,
          ),
          flames: observation.fireEffects.filter(({ kind }) => kind === 'flame'),
        }
      : {}),
  };
  const ferry = decideFerryContestedOrders(observation, prior.ferryContested, feedback, terrain);
  const communicationGeometry = communication
    ? commandDeliveryGeometry(observation, map)
    : undefined;
  const serviceGroups = communication
    ? new Set([
        observation.commander?.groupId,
        observation.courier?.groupId,
        ...commanderReserveGroups,
      ])
    : undefined;
  const groups = observation.ownGroups
    .filter((group) => !ferry.claimed.includes(group.groupId) && !serviceGroups?.has(group.groupId))
    .sort((left, right) => compareIdentifiers(left.groupId, right.groupId));
  const previousByGroup = new Map(prior.groups.map((group) => [group.groupId, group]));
  const visible = visibleContacts(observation);
  const failed = failedCommands(feedback);
  const specialistClaims: SpecialistClaims = {
    animals: new Set([
      ...(observation.mounts ?? []).map(({ horseEntityId }) => horseEntityId),
      ...(observation.harnesses ?? []).map(({ horseEntityId }) => horseEntityId),
    ]),
    vehicles: new Set((observation.harnesses ?? []).map(({ vehicleId }) => vehicleId)),
  };
  const frontline = [...groups].sort(
    (left, right) =>
      participants(right).length - participants(left).length ||
      compareIdentifiers(left.groupId, right.groupId),
  )[0];
  const metricByGroup = new Map(
    groups.map((group) => [group.groupId, metrics(observation, group, visible)]),
  );
  const contactOrDamage = groups.some((group) => {
    const value = metricByGroup.get(group.groupId)!;
    return value.damaged || value.nearestThreatDistance < SAFETY_RADIUS_METERS;
  });
  const pressuredGroups = groups.filter(
    (group) => metricByGroup.get(group.groupId)!.pressureRetreat,
  ).length;
  const severePressure =
    pressuredGroups > 0 && (groups.length === 1 || pressuredGroups > groups.length / 2);
  const localPressure = pressuredGroups > 0;
  const reserveReleased = prior.reserveReleased || contactOrDamage || localPressure;
  const needsRally = groups.some((group) => !metricByGroup.get(group.groupId)!.recovered);
  const allSafe = groups.every(
    (group) => metricByGroup.get(group.groupId)!.nearestThreatDistance >= SAFETY_RADIUS_METERS,
  );
  const plan = commanderPlan(observation, prior, severePressure, needsRally, allSafe);
  const planChanged = plan !== prior.plan;
  const scheduled =
    observation.tick === 1 || (observation.tick - 1) % GROUP_EVALUATION_INTERVAL === 0;
  const listeningPostWithoutSight =
    aiDoctrine === 'listening-post' &&
    observation.rulesetId === CLASHES_RULESET_ID &&
    visible.length === 0 &&
    !observation.enemyContacts.some((contact) => isRecentSighting(contact, observation.tick));

  const evaluations: Evaluation[] = [];
  for (const group of groups) {
    const old = previousByGroup.get(group.groupId);
    const value = metricByGroup.get(group.groupId)!;
    const fireChoice = fireSafetyChoice(observation, group, value, map);
    if (fireChoice) {
      evaluations.push({
        group,
        previous: old,
        candidate: chooseCandidate(fireChoice),
        candidates: fireChoice,
        reason: 'nearby observed fire',
        plan: 'withdraw',
        invalidated: old?.action !== 'withdraw',
      });
      continue;
    }
    const specialist = specialistCandidate(
      observation,
      group,
      value.members,
      visible,
      old,
      failed,
      specialistClaims,
    );
    if (specialist) {
      evaluations.push({
        group,
        previous: old,
        candidate: specialist,
        candidates: [specialist],
        reason: specialist.reason!,
        plan,
        invalidated:
          old?.specialistOrder !== orderKey(specialist.order) ||
          (old?.pendingCommandId !== undefined && failed.has(old.pendingCommandId)),
      });
      continue;
    }
    const safetyOverride = value.pressureRetreat;
    if (
      listeningPostWithoutSight &&
      plan === 'advance' &&
      value.recovered &&
      !safetyOverride &&
      group.movement?.status !== 'moving' &&
      (group.activeOrder.kind === 'hold' ||
        group.activeOrder.kind === 'form' ||
        group.activeOrder.kind === 'engage' ||
        group.activeOrder.kind === 'shoot')
    ) {
      // Preserve current assignments in cover. A bearing can turn an idle listener, never move it.
      const pending = feedback.some(
        (outcome) => outcome.commandId === old?.pendingCommandId && outcome.status === 'accepted',
      );
      const committedTurn =
        old?.action === 'form' &&
        observation.tick < old.committedUntilTick &&
        !invalidationReason(group, old, visible, failed);
      const turn =
        scheduled && !pending && !committedTurn
          ? listeningPostTurn(observation, group, value)
          : undefined;
      if (turn) {
        evaluations.push({
          group,
          previous: old,
          candidate: turn,
          candidates: [turn],
          reason: turn.reason!,
          plan,
          invalidated: invalidationReason(group, old, visible, failed) !== undefined,
        });
      }
      continue;
    }
    const cover = continueCoverRoute(observation, group, value, old, visible, failed, map, plan);
    if (cover?.candidate) {
      evaluations.push({
        group,
        previous: old,
        candidate: cover.candidate,
        candidates: [cover.candidate],
        reason: cover.candidate.reason ?? 'following screened route',
        plan,
        invalidated: false,
      });
      continue;
    }
    const initialInvalidation =
      cover?.cancellation ?? invalidationReason(group, old, visible, failed);
    const supportWindowOpen =
      old?.bowSupportUntilTick !== undefined &&
      old.action === 'hold' &&
      observation.tick < old.bowSupportUntilTick;
    const bowSupport =
      aiDoctrine === 'bow-support' &&
      observation.rulesetId === FRANKISH_ARCHERS_RULESET_ID &&
      plan === 'advance' &&
      (supportWindowOpen || observation.tick >= (old?.bowSupportReadyTick ?? 0)) &&
      bowSupportAvailable(observation, group, value, groups, metricByGroup, visible, map);
    const supportEnded =
      old?.bowSupportUntilTick !== undefined && old.action === 'hold' && !bowSupport;
    if (!scheduled && !initialInvalidation && !safetyOverride && !planChanged && !supportEnded)
      continue;
    const isReserve = frontline !== undefined && group.groupId !== frontline.groupId;
    const target = tacticalTarget(
      value.centroid,
      value.members,
      visible,
      isReserve && reserveReleased,
    );
    const sharedCandidates = candidateSet(
      observation,
      group,
      value,
      target,
      isReserve,
      reserveReleased,
      plan,
      visible,
      map,
      old,
      cover?.cancellation !== 'screened route blocked with no route' &&
        cover?.cancellation !== 'screened route stopped making progress',
    );
    const candidates = bowSupport
      ? sharedCandidates.map((candidate) =>
          candidate.action === 'hold'
            ? {
                ...candidate,
                score: 0.98,
                reason: 'hold the line while nearby archers have a clear shot',
                bowSupport: true,
              }
            : candidate,
        )
      : sharedCandidates;
    let selected = chooseCandidate(candidates);
    const engageIneffective =
      old?.action === 'engage' &&
      !candidates.some(({ action, feasible }) => action === 'engage' && feasible);
    const invalidation =
      initialInvalidation ?? (engageIneffective ? 'engage has no eligible target' : undefined);
    const activeMove = group.activeOrder.kind === 'move' ? group.activeOrder : undefined;
    const hardMovementInvalidation =
      cover?.cancellation !== undefined ||
      invalidation === 'command failed' ||
      invalidation === 'lost target' ||
      invalidation === 'group changed participation';
    const retainMovement =
      old &&
      activeMove &&
      group.movement?.status === 'moving' &&
      observation.tick < old.committedUntilTick &&
      !hardMovementInvalidation &&
      !(
        old.action === 'advance' &&
        (safetyOverride ||
          selected.action === 'engage' ||
          selected.action === 'shoot' ||
          selected.bowSupport)
      ) &&
      ((old.action === 'advance' && activeMove.style !== 'withdraw') ||
        (old.action === 'withdraw' && activeMove.style === 'withdraw'));
    const committed =
      !retainMovement &&
      old &&
      !invalidation &&
      !safetyOverride &&
      !(old.bowSupportUntilTick !== undefined && old.action === 'hold' && !bowSupport) &&
      !(isReserve && reserveReleased && old.action === 'hold') &&
      observation.tick < old.committedUntilTick &&
      selected.action !== old.action &&
      selected.score < old.score + SWITCH_MARGIN;
    if (committed) {
      selected = candidates.find(({ action }) => action === old.action) ?? selected;
      if (!selected.feasible) selected = chooseCandidate(candidates);
    }
    if (retainMovement) {
      selected = {
        action: old.action,
        score: old.score,
        feasible: true,
        order: activeMove,
        targetId: old.targetId,
      };
    }
    const finishingDraw =
      observation.rulesetId === BOW_COMMITMENT_RULESET_ID &&
      selected.action === 'rally' &&
      !invalidation &&
      !safetyOverride &&
      plan !== 'withdraw'
        ? finishDrawWindow(observation, group, old, value, visible, map)
        : undefined;
    if (finishingDraw) {
      selected = {
        action: 'shoot',
        score: 0.98,
        feasible: true,
        order: group.activeOrder,
        targetId: old?.targetId,
        reason: 'finish the current clear draw before a routine rally',
      };
    }
    evaluations.push({
      group,
      previous: old,
      candidate: selected,
      candidates:
        retainMovement || finishingDraw
          ? candidates.map((candidate) =>
              candidate.action === selected.action ? selected : candidate,
            )
          : candidates,
      reason: retainMovement
        ? 'committed movement remains in progress'
        : selected.reason
          ? selected.reason
          : map.sight && selected.action === 'advance' && selected.targetId === undefined
            ? 'reconnoitre known terrain or a recent sighting'
            : decisionReason(selected.action, invalidation, isReserve, reserveReleased),
      plan,
      invalidated: invalidation !== undefined,
      ...(finishingDraw ? { finishDrawWindow: finishingDraw } : {}),
    });
  }

  const commands: Command[] = ferry.commands;
  const decisions: AiDecision[] = [];
  const nextGroups = new Map<string, GroupCommitment>();
  for (const group of groups) {
    const old = previousByGroup.get(group.groupId);
    if (old) nextGroups.set(group.groupId, old);
  }
  const stage = prior.communicationStage;
  const isStagedRecipient = (group: ObservedGroup) =>
    stage?.recipientGroupId === group.groupId && stage.recipientRevision === group.revision;
  let nextStage: AiCommanderState['communicationStage'];
  if (communication)
    evaluations.sort(
      (left, right) =>
        Number(isStagedRecipient(right.group)) - Number(isStagedRecipient(left.group)) ||
        right.candidate.score - left.candidate.score,
    );
  for (const evaluation of evaluations) {
    const { candidate, group, previous: old } = evaluation;
    const key = orderKey(candidate.order);
    const associationFailures = specialistFailureCount(old, failed);
    const failedPrevious = old?.pendingCommandId !== undefined && failed.has(old.pendingCommandId);
    const previousOutcome = feedback.find((outcome) => outcome.commandId === old?.pendingCommandId);
    const invalidatedCoverRoute = evaluation.invalidated && old?.coverRoute !== undefined;
    const shouldCommand =
      candidate.order !== undefined &&
      (!matchingOrder(group, candidate.order) || invalidatedCoverRoute) &&
      (key !== old?.lastOrder ||
        failedPrevious ||
        evaluation.invalidated ||
        previousOutcome?.status === 'executed');
    const commandId = shouldCommand ? `ai-${observation.tick}-${commands.length}` : undefined;
    let delivery: Command['delivery'];
    if (communication) {
      if (!commandId || !communicationGeometry) continue;
      const step = planCommandDelivery(
        observation,
        group,
        communicationGeometry,
        isStagedRecipient(group) ? stage : undefined,
      );
      if (step.kind === 'wait') continue;
      if (step.kind === 'staging') {
        nextStage = isStagedRecipient(group) ? stage : undefined;
        break;
      }
      if (step.kind === 'local') {
        const action = step.order.kind === 'form' ? 'form' : 'advance';
        commands.push({
          schemaVersion: 1,
          commandId,
          issuerFactionId: observation.factionId,
          groupId: step.group.groupId,
          groupRevision: step.group.revision,
          order: step.order,
          battleId: observation.battleId,
        });
        decisions.push({
          tick: observation.tick,
          factionId: observation.factionId,
          groupId: step.group.groupId,
          groupRevision: step.group.revision,
          plan: evaluation.plan,
          action,
          score: candidate.score,
          reason:
            action === 'form'
              ? 'face the recipient before speaking'
              : 'reposition for order delivery',
          committedUntilTick: observation.tick,
          candidates: [{ action, score: candidate.score, feasible: true }],
          commandId,
        });
        nextStage = {
          recipientGroupId: group.groupId,
          recipientRevision: group.revision,
          groupId: step.group.groupId,
          commandId,
        };
        break;
      }
      if (step.kind === 'courier') delivery = 'courier';
    }
    if (candidate.order && commandId) {
      commands.push({
        schemaVersion: 1,
        commandId,
        issuerFactionId: observation.factionId,
        groupId: group.groupId,
        groupRevision: group.revision,
        order: candidate.order,
        battleId: observation.battleId,
        ...(delivery ? { delivery } : {}),
      });
    }
    const committedUntilTick = evaluation.finishDrawWindow
      ? old!.committedUntilTick
      : old &&
          old.action === candidate.action &&
          !evaluation.invalidated &&
          observation.tick < old.committedUntilTick
        ? old.committedUntilTick
        : observation.tick + COMMITMENT_TICKS;
    decisions.push({
      tick: observation.tick,
      factionId: observation.factionId,
      groupId: group.groupId,
      groupRevision: group.revision,
      plan: evaluation.plan,
      action: candidate.action,
      score: candidate.score,
      reason: evaluation.reason,
      committedUntilTick: evaluation.finishDrawWindow?.untilTick ?? committedUntilTick,
      candidates: evaluation.candidates.map(({ action, score, feasible }) => ({
        action,
        score,
        feasible,
      })),
      ...(commandId ? { commandId } : {}),
    });
    nextGroups.set(group.groupId, {
      groupId: group.groupId,
      revision: group.revision,
      participants: participants(group).join('\u0000'),
      action: candidate.action,
      score: evaluation.finishDrawWindow ? old!.score : candidate.score,
      committedUntilTick,
      ...(evaluation.finishDrawWindow
        ? { finishDrawWindow: evaluation.finishDrawWindow }
        : old?.finishDrawWindow?.commandId === group.movement?.commandId && old?.finishDrawWindow
          ? { finishDrawWindow: { ...old.finishDrawWindow, closed: true } }
          : {}),
      ...(candidate.targetId ? { targetId: candidate.targetId } : {}),
      ...(candidate.bowSupport
        ? {
            bowSupportUntilTick:
              old?.bowSupportUntilTick && old.action === 'hold'
                ? old.bowSupportUntilTick
                : observation.tick + BOW_SUPPORT_HOLD_TICKS,
          }
        : {}),
      ...(candidate.bowSupport && !old?.bowSupportUntilTick
        ? {
            bowSupportReadyTick:
              observation.tick + BOW_SUPPORT_HOLD_TICKS + BOW_SUPPORT_RECOVERY_TICKS,
          }
        : old?.bowSupportReadyTick
          ? { bowSupportReadyTick: old.bowSupportReadyTick }
          : {}),
      ...(candidate.specialist && candidate.specialistOrder
        ? {
            specialistOrder: candidate.specialistOrder,
            specialistFailures:
              candidate.specialistOrder === old?.specialistOrder ? associationFailures : 0,
          }
        : {}),
      ...(candidate.coverRoute && (commandId || candidate.coverRoute.commandId)
        ? {
            coverRoute: {
              ...candidate.coverRoute,
              commandId: commandId ?? candidate.coverRoute.commandId,
            },
          }
        : {}),
      ...(candidate.investigatedSight || old?.investigatedSight
        ? {
            investigatedSight: [
              ...new Set([
                ...(old?.investigatedSight ?? []),
                ...(candidate.investigatedSight ? [candidate.investigatedSight] : []),
              ]),
            ].slice(-200),
          }
        : {}),
      ...(key ? { lastOrder: key } : old?.lastOrder ? { lastOrder: old.lastOrder } : {}),
      ...(commandId
        ? { pendingCommandId: commandId }
        : old?.pendingCommandId && !failed.has(old.pendingCommandId)
          ? { pendingCommandId: old.pendingCommandId }
          : {}),
    });
    if (communication) break;
  }

  return {
    state: {
      battleId: observation.battleId,
      factionId: observation.factionId,
      lastDecisionTick: observation.tick,
      plan,
      reserveReleased,
      groups: [...nextGroups.values()].sort((left, right) =>
        compareIdentifiers(left.groupId, right.groupId),
      ),
      ...(ferry.state ? { ferryContested: ferry.state } : {}),
      ...(nextStage ? { communicationStage: nextStage } : {}),
    },
    commands,
    decisions,
  };
}
