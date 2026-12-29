import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
} from '../../contracts/src/index.js';
import { TICK_HZ } from '../../contracts/src/index.js';
import { GROUP_SPEED_METERS_PER_SECOND, planFormationRoute, stepToward } from './movement.js';
import {
  CHARACTER_RADIUS_METERS,
  distance,
  distanceSquared,
  segmentsWithinDistance,
  staticSweepIsClear,
  type MovementPlanningQueries,
} from './spatial.js';

const MAXIMUM_STEP_METERS = GROUP_SPEED_METERS_PER_SECOND / TICK_HZ;
const PASSAGE_SPACING_METERS = 0.75;
const DENSE_FEEDER_LEAD_METERS = PASSAGE_SPACING_METERS;
const EXIT_LEAD_METERS = 1.8;
const FINAL_APPROACH_LANE_METERS = 0.75;
export const RECOVERY_AFTER_TICKS = 30;
const RECOVERY_RADIUS_METERS = 1;
const MAXIMUM_RECOVERY_BLOCKERS = 8;
const MAXIMUM_RECOVERY_ATTEMPTS = 3;
const BLOCKER_CHANGE_METERS = 0.1;
const POINT_EPSILON_SQUARED = 1e-18;
const DISC_OFFSET: readonly GroundPointMeters[] = [{ x: 0, z: 0 }];

interface AdaptiveMember {
  readonly entityId: string;
  readonly finalSlot: GroundPointMeters;
  readonly feederRoute: readonly GroundPointMeters[];
  exitRoute: readonly GroundPointMeters[];
  phase: 'waiting' | 'feed' | 'spine' | 'exit' | 'arrived';
  waypointIndex: number;
  stalledTicks: number;
  nextRecoveryStall: number;
  recoveryAttempts: number;
  recoveryBlockers?: readonly GroundPointMeters[];
  recoverySide: -1 | 1;
  recoveryWaypoint?: GroundPointMeters;
  recoveryRoute?: GroundPointMeters[];
  acceptedPosition?: GroundPointMeters;
}

interface PassagePlan {
  readonly kind: 'passage';
  readonly spineStart: GroundPointMeters;
  readonly spineRoute: readonly GroundPointMeters[];
  readonly members: AdaptiveMember[];
  readonly memberIds: ReadonlySet<string>;
  readonly retreatRecoveryEnabled: boolean;
}

export type AdaptivePlan =
  { readonly kind: 'rigid'; readonly route: GroundPointMeters[] } | PassagePlan;

/** Use the rearmost participant's remaining spine when assessing upcoming gates. */
export function remainingPassageRoute(plan: PassagePlan): readonly GroundPointMeters[] {
  if (plan.members.some(({ phase }) => phase === 'waiting' || phase === 'feed'))
    return [plan.spineStart, ...plan.spineRoute];
  const first = Math.min(
    plan.spineRoute.length,
    ...plan.members
      .filter(({ phase }) => phase === 'spine')
      .map(({ waypointIndex }) => waypointIndex),
  );
  return plan.spineRoute.slice(first);
}

/** Remaining checked routes for individual bodies rather than a synthetic centroid connector. */
export function remainingPassageMemberRoutes(
  plan: PassagePlan,
  position: (entityId: string) => GroundPointMeters,
): readonly (readonly GroundPointMeters[])[] {
  return plan.members.flatMap((member) => {
    if (member.phase === 'arrived') return [];
    const from = position(member.entityId);
    const recovery =
      member.recoveryRoute ?? (member.recoveryWaypoint ? [member.recoveryWaypoint] : []);
    if (member.phase === 'exit')
      return [[from, ...recovery, ...member.exitRoute.slice(member.waypointIndex)]];
    if (member.phase === 'spine')
      return [
        [from, ...recovery, ...plan.spineRoute.slice(member.waypointIndex), ...member.exitRoute],
      ];
    return [
      [
        from,
        ...recovery,
        ...member.feederRoute.slice(member.waypointIndex),
        ...plan.spineRoute,
        ...member.exitRoute,
      ],
    ];
  });
}

export interface PassageContext {
  readonly positions: ReadonlyMap<string, GroundPointMeters>;
  readonly planningPositions?: ReadonlyMap<string, GroundPointMeters>;
  readonly recoverFinalSlot?: boolean;
  readonly arena: ArenaBoundsMeters;
  readonly obstacles: readonly ArenaObstacle[];
  readonly planning?: MovementPlanningQueries;
  maximumStepMeters?(entityId: string): number;
  proposeStep?(entityId: string, from: GroundPointMeters, to: GroundPointMeters): GroundPointMeters;
  tryMove(entityId: string, to: GroundPointMeters): boolean;
  tryRecovery(): boolean;
}

export interface PassageAdvanceResult {
  readonly status: 'moving' | 'arrived' | 'blocked';
  readonly phase?: 'compressing' | 'traversing' | 'reforming';
  readonly reason?: 'occupied' | 'no-route';
}

interface MemberInput {
  readonly entityId: string;
  readonly position: GroundPointMeters;
  readonly offset: GroundPointMeters;
}

function samePoint(left: GroundPointMeters, right: GroundPointMeters): boolean {
  return distanceSquared(left, right) <= POINT_EPSILON_SQUARED;
}

function exactPoint(left: GroundPointMeters, right: GroundPointMeters): boolean {
  return left.x === right.x && left.z === right.z;
}

function routeLength(from: GroundPointMeters, route: readonly GroundPointMeters[]): number {
  let total = 0;
  let previous = from;
  for (const point of route) {
    total += distance(previous, point);
    previous = point;
  }
  return total;
}

function formationOrigin(member: MemberInput): GroundPointMeters {
  return {
    x: member.position.x - member.offset.x,
    z: member.position.z - member.offset.z,
  };
}

function preferredFormationIsOccupied(members: readonly MemberInput[]): boolean {
  const origin = formationOrigin(members[0]);
  return members.every((member) => samePoint(formationOrigin(member), origin));
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function averageFormationOrigin(members: readonly MemberInput[]): GroundPointMeters {
  let x = 0;
  let z = 0;
  for (const member of members) {
    const origin = formationOrigin(member);
    x += origin.x;
    z += origin.z;
  }
  return { x: x / members.length, z: z / members.length };
}

/** Return the route prefix ending a fixed distance before the original destination. */
function routeBeforeDestination(
  start: GroundPointMeters,
  route: readonly GroundPointMeters[],
  lead: number,
): GroundPointMeters[] {
  const points = [start, ...route];
  let remaining = lead;
  for (let index = points.length - 1; index > 0; index -= 1) {
    const segmentLength = distance(points[index - 1], points[index]);
    if (remaining < segmentLength) {
      const ratio = remaining / segmentLength;
      const endpoint = {
        x: points[index].x + (points[index - 1].x - points[index].x) * ratio,
        z: points[index].z + (points[index - 1].z - points[index].z) * ratio,
      };
      return [...points.slice(1, index), endpoint];
    }
    remaining -= segmentLength;
  }
  return [];
}

/** Split a route after advancing a fixed distance from its start. */
function routeAfterStart(
  start: GroundPointMeters,
  route: readonly GroundPointMeters[],
  lead: number,
): { start: GroundPointMeters; route: GroundPointMeters[] } {
  let previous = start;
  let remaining = lead;
  for (let index = 0; index < route.length; index += 1) {
    const point = route[index];
    const segmentLength = distance(previous, point);
    if (remaining < segmentLength) {
      const ratio = remaining / segmentLength;
      const advanced = {
        x: previous.x + (point.x - previous.x) * ratio,
        z: previous.z + (point.z - previous.z) * ratio,
      };
      return { start: advanced, route: [point, ...route.slice(index + 1)] };
    }
    if (remaining === segmentLength) return { start: point, route: route.slice(index + 1) };
    remaining -= segmentLength;
    previous = point;
  }
  return { start: route.at(-1) ?? start, route: [] };
}

/**
 * Plan either the existing rigid translation or a deterministic single-file passage.
 * Passage state is intentionally mutable and belongs to one active movement order.
 */
export function createAdaptivePlan(
  members: readonly MemberInput[],
  destination: GroundPointMeters,
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  forcePassage = false,
  densePassageEnabled = false,
  planning?: MovementPlanningQueries,
): AdaptivePlan | undefined {
  if (members.length === 0) return undefined;

  const offsets = members.map((member) => member.offset);
  if (!forcePassage && preferredFormationIsOccupied(members)) {
    const rigidRoute = planFormationRoute(
      formationOrigin(members[0]),
      destination,
      offsets,
      arena,
      obstacles,
      planning,
    );
    if (rigidRoute !== undefined) return { kind: 'rigid', route: rigidRoute };
  }

  const finalSlots = members.map((member) => ({
    x: destination.x + member.offset.x,
    z: destination.z + member.offset.z,
  }));
  const directIndependent = members.every((member, index) =>
    staticSweepIsClear(
      { from: member.position, to: finalSlots[index] },
      arena,
      obstacles,
      planning,
    ),
  );
  if (directIndependent) {
    const independentMembers: AdaptiveMember[] = members.map((member, index) => ({
      entityId: member.entityId,
      finalSlot: finalSlots[index],
      feederRoute: [],
      exitRoute: exactPoint(member.position, finalSlots[index]) ? [] : [finalSlots[index]],
      phase: exactPoint(member.position, finalSlots[index]) ? 'arrived' : 'exit',
      waypointIndex: 0,
      stalledTicks: 0,
      nextRecoveryStall: RECOVERY_AFTER_TICKS,
      recoveryAttempts: 0,
      recoverySide: hashSide(member.entityId),
    }));
    return {
      kind: 'passage',
      spineStart: averageFormationOrigin(members),
      spineRoute: [],
      members: independentMembers,
      memberIds: new Set(members.map((member) => member.entityId)),
      retreatRecoveryEnabled: densePassageEnabled,
    };
  }

  const formationStart = averageFormationOrigin(members);
  const initialRoute = planFormationRoute(
    formationStart,
    destination,
    DISC_OFFSET,
    arena,
    obstacles,
    planning,
  );
  if (initialRoute === undefined) return undefined;

  const denseSpine = densePassageEnabled
    ? routeAfterStart(formationStart, initialRoute, DENSE_FEEDER_LEAD_METERS)
    : { start: formationStart, route: initialRoute };
  const spineStart = denseSpine.start;
  const routeToDestination = denseSpine.route;

  const spineRoute = routeBeforeDestination(spineStart, routeToDestination, EXIT_LEAD_METERS);
  const spineExit = spineRoute.at(-1) ?? spineStart;
  const exitDx = destination.x - spineExit.x;
  const exitDz = destination.z - spineExit.z;
  const exitMagnitude = Math.hypot(exitDx, exitDz);
  const finalLaneOffset =
    exitMagnitude <= 1e-9
      ? { x: FINAL_APPROACH_LANE_METERS, z: 0 }
      : {
          x: (-exitDz / exitMagnitude) * FINAL_APPROACH_LANE_METERS,
          z: (exitDx / exitMagnitude) * FINAL_APPROACH_LANE_METERS,
        };
  const exitForward =
    exitMagnitude <= 1e-9
      ? { x: 0, z: 1 }
      : { x: exitDx / exitMagnitude, z: exitDz / exitMagnitude };
  const exitLateral = { x: -exitForward.z, z: exitForward.x };
  const planMember = (member: MemberInput, memberIndex: number, laneSign: 1 | -1) => {
    const feederRoute = planFormationRoute(
      member.position,
      spineStart,
      DISC_OFFSET,
      arena,
      obstacles,
      planning,
    );
    const finalSlot = finalSlots[memberIndex];
    const lateralOffset = member.offset.x * exitLateral.x + member.offset.z * exitLateral.z;
    const exitStaging = {
      x: spineExit.x + exitLateral.x * lateralOffset + finalLaneOffset.x * laneSign,
      z: spineExit.z + exitLateral.z * lateralOffset + finalLaneOffset.z * laneSign,
    };
    const laneEnd = {
      x: finalSlot.x + finalLaneOffset.x * laneSign,
      z: finalSlot.z + finalLaneOffset.z * laneSign,
    };
    const routeToStaging = planFormationRoute(
      spineExit,
      exitStaging,
      DISC_OFFSET,
      arena,
      obstacles,
      planning,
    );
    const routeAlongLane = planFormationRoute(
      exitStaging,
      laneEnd,
      DISC_OFFSET,
      arena,
      obstacles,
      planning,
    );
    const routeToSlot = planFormationRoute(
      laneEnd,
      finalSlot,
      DISC_OFFSET,
      arena,
      obstacles,
      planning,
    );
    if (
      feederRoute === undefined ||
      routeToStaging === undefined ||
      routeAlongLane === undefined ||
      routeToSlot === undefined
    )
      return undefined;
    const exitRoute = [...routeToStaging, ...routeAlongLane, ...routeToSlot];
    return {
      memberIndex,
      feederLength: routeLength(member.position, feederRoute),
      state: {
        entityId: member.entityId,
        finalSlot,
        feederRoute,
        exitRoute,
        phase: 'waiting' as const,
        waypointIndex: 0,
        stalledTicks: 0,
        nextRecoveryStall: RECOVERY_AFTER_TICKS,
        recoveryAttempts: 0,
        recoverySide: hashSide(member.entityId),
      },
    };
  };
  const plannedMembers = members.map((member, index) => {
    const lateralOffset = member.offset.x * exitLateral.x + member.offset.z * exitLateral.z;
    const preferredLane: 1 | -1 =
      densePassageEnabled && lateralOffset !== 0 ? (lateralOffset < 0 ? -1 : 1) : 1;
    const alternateLane: 1 | -1 = preferredLane === 1 ? -1 : 1;
    return planMember(member, index, preferredLane) ?? planMember(member, index, alternateLane);
  });
  if (plannedMembers.some((member) => member === undefined)) return undefined;

  const queue = plannedMembers as Array<NonNullable<(typeof plannedMembers)[number]>>;
  queue.sort(
    (left, right) =>
      left.feederLength - right.feederLength ||
      compareIdentifiers(left.state.entityId, right.state.entityId) ||
      left.memberIndex - right.memberIndex,
  );
  return {
    kind: 'passage',
    spineStart,
    spineRoute,
    members: queue.map(({ state }) => state),
    memberIds: new Set(members.map((member) => member.entityId)),
    retreatRecoveryEnabled: densePassageEnabled,
  };
}

function hashSide(entityId: string): -1 | 1 {
  let hash = 0;
  for (let index = 0; index < entityId.length; index += 1) {
    hash = (hash * 31 + entityId.charCodeAt(index)) | 0;
  }
  return (hash & 1) === 0 ? -1 : 1;
}

function memberPosition(member: AdaptiveMember, context: PassageContext): GroundPointMeters {
  return member.acceptedPosition ?? context.positions.get(member.entityId) ?? member.finalSlot;
}

function routeFor(member: AdaptiveMember, plan: PassagePlan): readonly GroundPointMeters[] {
  if (member.phase === 'feed') return member.feederRoute;
  if (member.phase === 'spine') return plan.spineRoute;
  if (member.phase === 'exit') return member.exitRoute;
  return [];
}

function nextPhase(member: AdaptiveMember): void {
  member.waypointIndex = 0;
  if (member.phase === 'feed') member.phase = 'spine';
  else if (member.phase === 'spine') member.phase = 'exit';
  else if (member.phase === 'exit') member.phase = 'arrived';
}

function targetWaypoint(
  member: AdaptiveMember,
  plan: PassagePlan,
  position: GroundPointMeters,
): GroundPointMeters | undefined {
  while (member.phase !== 'waiting' && member.phase !== 'arrived') {
    const route = routeFor(member, plan);
    while (
      member.waypointIndex < route.length &&
      exactPoint(position, route[member.waypointIndex])
    ) {
      member.waypointIndex += 1;
    }
    if (member.waypointIndex < route.length) return route[member.waypointIndex];
    nextPhase(member);
  }
  return undefined;
}

function canAdmit(index: number, plan: PassagePlan, context: PassageContext): boolean {
  if (index === 0) return true;
  const previous = plan.members[index - 1];
  if (previous.phase === 'arrived') return true;
  if (previous.phase === 'waiting' || previous.phase === 'feed') return false;
  return distance(memberPosition(previous, context), plan.spineStart) >= PASSAGE_SPACING_METERS;
}

function nearbyBlockers(
  member: AdaptiveMember,
  plan: PassagePlan,
  position: GroundPointMeters,
  context: PassageContext,
): GroundPointMeters[] | undefined {
  const blockers = [...(context.planningPositions ?? context.positions)]
    .filter(
      ([entityId, point]) => !plan.memberIds.has(entityId) && distance(point, position) <= 2.5,
    )
    .sort(
      ([leftId, left], [rightId, right]) =>
        distanceSquared(left, position) - distanceSquared(right, position) ||
        compareIdentifiers(leftId, rightId),
    );
  if (blockers.length > MAXIMUM_RECOVERY_BLOCKERS) return undefined;
  return blockers.map(([, point]) => point);
}

function recoveryCandidate(
  member: AdaptiveMember,
  position: GroundPointMeters,
  target: GroundPointMeters,
  context: PassageContext,
  blockers: readonly GroundPointMeters[],
): GroundPointMeters | undefined {
  if (blockers.length === 0) return undefined;
  const dx = target.x - position.x;
  const dz = target.z - position.z;
  const magnitude = Math.hypot(dx, dz);
  if (magnitude <= 1e-9) return undefined;
  const forward = { x: dx / magnitude, z: dz / magnitude };
  const alternateSide: -1 | 1 = member.recoverySide === 1 ? -1 : 1;
  for (const recoverySide of [member.recoverySide, alternateSide]) {
    const side = { x: -forward.z * recoverySide, z: forward.x * recoverySide };
    for (const radius of [RECOVERY_RADIUS_METERS, 1.2, 1.4]) {
      const candidate = {
        x: position.x + side.x * radius,
        z: position.z + side.z * radius,
      };
      const sweep = { from: position, to: candidate };
      if (
        !staticSweepIsClear(sweep, context.arena, context.obstacles, context.planning) ||
        !staticSweepIsClear(
          { from: candidate, to: target },
          context.arena,
          context.obstacles,
          context.planning,
        )
      )
        continue;
      const firstStep = {
        from: position,
        to: passageStep(context, member.entityId, position, candidate),
      };
      if (
        blockers.some((blocker) =>
          segmentsWithinDistance(
            firstStep,
            { from: blocker, to: blocker },
            CHARACTER_RADIUS_METERS * 2,
          ),
        )
      )
        continue;
      member.recoverySide = recoverySide;
      return candidate;
    }
  }
  return undefined;
}

/** When both immediate sidesteps are blocked, back out of the occupied wedge first. */
function retreatRecoveryRoute(
  member: AdaptiveMember,
  position: GroundPointMeters,
  target: GroundPointMeters,
  context: PassageContext,
  blockers: readonly GroundPointMeters[],
): GroundPointMeters[] | undefined {
  if (blockers.length === 0) return undefined;
  const length = distance(position, target);
  if (length <= 1e-9) return undefined;
  const forward = { x: (target.x - position.x) / length, z: (target.z - position.z) / length };
  const clear = (from: GroundPointMeters, to: GroundPointMeters) =>
    staticSweepIsClear({ from, to }, context.arena, context.obstacles, context.planning) &&
    blockers.every(
      (blocker) =>
        !segmentsWithinDistance(
          { from, to },
          { from: blocker, to: blocker },
          CHARACTER_RADIUS_METERS * 2,
        ),
    );
  for (const retreatDistance of [0.6, 1, 1.4]) {
    const retreat = {
      x: position.x - forward.x * retreatDistance,
      z: position.z - forward.z * retreatDistance,
    };
    if (!clear(position, retreat)) continue;
    for (const side of [member.recoverySide, -member.recoverySide]) {
      for (const lateralDistance of [1, 1.4, 1.8]) {
        const lateral = {
          x: retreat.x - forward.z * side * lateralDistance,
          z: retreat.z + forward.x * side * lateralDistance,
        };
        if (!clear(retreat, lateral)) continue;
        const route = planFormationRoute(
          lateral,
          target,
          DISC_OFFSET,
          context.arena,
          context.obstacles,
          context.planning,
        );
        if (
          !route ||
          !route.every((point, index) => clear(index === 0 ? lateral : route[index - 1], point))
        )
          continue;
        return [retreat, lateral, ...route];
      }
    }
  }
  return undefined;
}

function recoveryToFinalSlot(
  member: AdaptiveMember,
  position: GroundPointMeters,
  context: PassageContext,
): GroundPointMeters[] | undefined {
  if (!context.planningPositions) return undefined;
  const target = member.finalSlot;
  const blockers = [...context.planningPositions]
    .filter(
      ([id, point]) =>
        id !== member.entityId &&
        (distance(point, position) <= 2.5 || distance(point, target) <= 2.5),
    )
    .map(([, point]) => point);
  if (blockers.length > MAXIMUM_RECOVERY_BLOCKERS) return undefined;
  const clear = (from: GroundPointMeters, to: GroundPointMeters) =>
    staticSweepIsClear({ from, to }, context.arena, context.obstacles, context.planning) &&
    blockers.every(
      (point) =>
        !segmentsWithinDistance(
          { from, to },
          { from: point, to: point },
          CHARACTER_RADIUS_METERS * 2,
        ),
    );
  if (clear(position, target)) return [target];
  return retreatRecoveryRoute(member, position, target, context, blockers);
}

function blockersChanged(
  previous: readonly GroundPointMeters[] | undefined,
  current: readonly GroundPointMeters[],
): boolean {
  if (previous === undefined || previous.length !== current.length) return true;
  return previous.some((point, index) => distance(point, current[index]) > BLOCKER_CHANGE_METERS);
}

function passagePhase(plan: PassagePlan): PassageAdvanceResult['phase'] {
  if (plan.members.some((member) => member.phase === 'waiting' || member.phase === 'feed'))
    return 'compressing';
  if (plan.members.some((member) => member.phase === 'spine')) return 'traversing';
  return 'reforming';
}

function passageStep(
  context: PassageContext,
  entityId: string,
  from: GroundPointMeters,
  to: GroundPointMeters,
): GroundPointMeters {
  return (
    context.proposeStep?.(entityId, from, to) ??
    stepToward(from, to, context.maximumStepMeters?.(entityId) ?? MAXIMUM_STEP_METERS)
  );
}

/** Advance a passage by at most one authoritative movement proposal per member. */
export function advancePassage(
  plan: Extract<AdaptivePlan, { kind: 'passage' }>,
  context: PassageContext,
): PassageAdvanceResult {
  for (const member of plan.members) member.acceptedPosition = undefined;
  let moved = false;
  let deadlocked = false;

  for (let index = 0; index < plan.members.length; index += 1) {
    const member = plan.members[index];
    if (member.phase === 'waiting') {
      if (!canAdmit(index, plan, context)) continue;
      member.phase = 'feed';
      member.waypointIndex = 0;
    }

    const position = memberPosition(member, context);
    let target = member.recoveryRoute?.[0] ?? member.recoveryWaypoint;
    if (target !== undefined && exactPoint(position, target)) {
      member.recoveryRoute?.shift();
      member.recoveryWaypoint = undefined;
      target = member.recoveryRoute?.[0];
    }
    target ??= targetWaypoint(member, plan, position);
    if (target === undefined) continue;

    if (member.phase !== 'spine' && member.stalledTicks >= member.nextRecoveryStall) {
      const blockers = nearbyBlockers(member, plan, position, context);
      if (blockers !== undefined && blockersChanged(member.recoveryBlockers, blockers)) {
        member.recoveryAttempts = 0;
        member.recoveryBlockers = blockers.map((point) => ({ ...point }));
      }
      if (
        blockers !== undefined &&
        member.recoveryAttempts < MAXIMUM_RECOVERY_ATTEMPTS &&
        context.tryRecovery()
      ) {
        member.nextRecoveryStall = member.stalledTicks + RECOVERY_AFTER_TICKS;
        const exit =
          context.recoverFinalSlot && member.phase === 'exit'
            ? recoveryToFinalSlot(member, position, context)
            : undefined;
        if (exit) {
          member.recoveryAttempts += 1;
          member.exitRoute = exit;
          member.waypointIndex = 0;
          member.recoveryRoute = undefined;
          member.recoveryWaypoint = undefined;
          target = exit[0];
        } else {
          const candidate = recoveryCandidate(member, position, target, context, blockers);
          if (candidate !== undefined) {
            member.recoveryAttempts += 1;
            member.recoveryRoute = undefined;
            member.recoveryWaypoint = candidate;
            target = candidate;
          } else if (plan.retreatRecoveryEnabled) {
            const route = retreatRecoveryRoute(member, position, target, context, blockers);
            if (route) {
              member.recoveryAttempts += 1;
              member.recoveryWaypoint = undefined;
              member.recoveryRoute = route;
              target = route[0];
            }
          }
        }
      }
    }

    const candidate = passageStep(context, member.entityId, position, target);
    const terrainBlocked =
      context.proposeStep && exactPoint(position, candidate) && !exactPoint(position, target);
    if (!terrainBlocked && context.tryMove(member.entityId, candidate)) {
      member.acceptedPosition = candidate;
      moved ||= !exactPoint(position, candidate);
      member.stalledTicks = 0;
      member.nextRecoveryStall = RECOVERY_AFTER_TICKS;
      if (exactPoint(candidate, target)) {
        member.recoveryWaypoint = undefined;
        if (member.recoveryRoute?.length) member.recoveryRoute.shift();
      }
    } else {
      member.stalledTicks += 1;
      deadlocked ||= member.stalledTicks >= RECOVERY_AFTER_TICKS;
    }
  }

  if (plan.members.every((member) => member.phase === 'arrived')) return { status: 'arrived' };
  const phase = passagePhase(plan);
  if (deadlocked && !moved) return { status: 'blocked', phase, reason: 'occupied' };
  return { status: 'moving', phase };
}
