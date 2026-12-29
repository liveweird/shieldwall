import type {
  CharacterCondition,
  LivingEntity,
  MoraleStatus,
  Scenario,
} from '../../contracts/src/index.js';
import type { VisualFrame } from './perception.js';

export const LEADERSHIP_RADIUS_METERS = 8;
export const SUPPORT_RADIUS_METERS = 2;
export const THREAT_RADIUS_METERS = 6;
export const CASUALTY_SHOCK_RADIUS_METERS = 6;
export const STEADY_TO_SHAKEN_MORALE = 0.45;
export const ROUTING_MORALE = 0.2;
export const ROUTING_RECOVERY_MORALE = 0.4;
export const STEADY_RECOVERY_MORALE = 0.6;
export const ROUT_RECOVERY_SAFE_TICKS = 90;
export const STEADY_RECOVERY_SAFE_TICKS = 150;

const STEADY_COORDINATION_FLOOR = 0.65;
const SHAKEN_COORDINATION_FLOOR = 0.5;
const SHAKEN_COORDINATION_CEILING = 0.8;
const SAFE_RECOVERY_PER_TICK = 0.00025;
const LEADER_RECOVERY_PER_TICK = 0.0003;
const SUPPORT_RECOVERY_PER_TICK = 0.00015;
const RALLY_RECOVERY_PER_TICK = 0.00075;
const VISIBLE_THREAT_DRAIN_PER_TICK = 0.00018;
const ROUTING_ALLY_DRAIN_PER_TICK = 0.00035;
const NEARBY_GROUP_ROUTING_DRAIN_PER_TICK = 0.00015;
const WOUND_SHOCK_PER_SEVERITY = 0.2;
const CASUALTY_SHOCK = 0.08;
const LEADER_CASUALTY_SHOCK = 0.2;
const NEARBY_GROUP_CASUALTY_SHOCK = 0.04;
const FIRE_FEAR_DRAIN_PER_TICK = 0.008;

export interface MoraleGroupInput {
  readonly groupId: string;
  readonly memberIds: readonly string[];
  readonly rallying: boolean;
}

export interface MoraleProjection {
  readonly leaderByGroup: ReadonlyMap<string, string>;
  readonly cohesionByGroup: ReadonlyMap<string, number>;
  readonly influenceByEntity: ReadonlyMap<string, number>;
  readonly supportByEntity: ReadonlyMap<string, number>;
}

type MoraleDistance = (left: LivingEntity, right: LivingEntity) => number;

interface CasualtyInput {
  readonly ids: readonly string[];
  readonly previousGroups: readonly MoraleGroupInput[];
  readonly previousLeaders: ReadonlyMap<string, string>;
}

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function horizontalDistance(left: LivingEntity, right: LivingEntity): number {
  return Math.hypot(
    left.positionMeters.x - right.positionMeters.x,
    left.positionMeters.z - right.positionMeters.z,
  );
}

function pressureDistance(left: LivingEntity, right: LivingEntity): number {
  const dx = left.positionMeters.x - right.positionMeters.x;
  const dz = left.positionMeters.z - right.positionMeters.z;
  if (Math.abs(dx) > THREAT_RADIUS_METERS || Math.abs(dz) > THREAT_RADIUS_METERS)
    return Number.POSITIVE_INFINITY;
  return Math.hypot(dx, dz);
}

function active(entity: LivingEntity): boolean {
  return entity.condition?.incapacitated !== true;
}

function statusOf(entity: LivingEntity): MoraleStatus {
  return entity.moraleState?.status ?? 'steady';
}

function eligibleLeader(entity: LivingEntity): boolean {
  const status = statusOf(entity);
  return (
    active(entity) &&
    (status === 'steady' || status === 'shaken') &&
    clamp(entity.leadershipExpertise ?? 0) > 0
  );
}

function woundBurden(condition: CharacterCondition | undefined): number {
  if (!condition) return 0;
  return clamp(condition.wounds.reduce((sum, wound) => sum + clamp(wound.severity), 0));
}

function leaderConditionFactor(entity: LivingEntity): number {
  if (!active(entity)) return 0;
  const stamina = clamp(entity.condition?.stamina ?? 1);
  const bloodLoss = clamp(entity.condition?.bloodLossFraction ?? 0);
  const staminaFactor = 0.5 + stamina * 0.5;
  const injuryFactor = clamp(1 - woundBurden(entity.condition) * 0.65, 0.35, 1);
  const bloodFactor = clamp(1 - bloodLoss * 0.75, 0.25, 1);
  const moraleFactor = statusOf(entity) === 'shaken' ? 0.8 : 1;
  return staminaFactor * injuryFactor * bloodFactor * moraleFactor;
}

function groupsByIdentifier(groups: readonly MoraleGroupInput[]): readonly MoraleGroupInput[] {
  return [...groups].sort((left, right) => compareIdentifiers(left.groupId, right.groupId));
}

function sortedEntities(entities: readonly LivingEntity[]): readonly LivingEntity[] {
  return [...entities].sort((left, right) => compareIdentifiers(left.entityId, right.entityId));
}

/** Pure local leadership, support, and cohesion projection for the current tick. */
export function projectMorale(
  entities: readonly LivingEntity[],
  groups: readonly MoraleGroupInput[],
  localDistance: MoraleDistance = horizontalDistance,
): MoraleProjection {
  const sorted = sortedEntities(entities);
  const byId = new Map(sorted.map((entity) => [entity.entityId, entity] as const));
  const leaderByGroup = new Map<string, string>();
  const cohesionByGroup = new Map<string, number>();
  const influenceByEntity = new Map<string, number>(
    sorted.map(({ entityId }) => [entityId, 0] as const),
  );
  const supportByEntity = new Map<string, number>(
    sorted.map(({ entityId }) => [entityId, 0] as const),
  );

  for (const group of groupsByIdentifier(groups)) {
    const members = [...new Set(group.memberIds)]
      .sort(compareIdentifiers)
      .map((memberId) => byId.get(memberId))
      .filter((entity): entity is LivingEntity => entity !== undefined);
    const leader = members.filter(eligibleLeader).sort((left, right) => {
      const expertise =
        clamp(right.leadershipExpertise ?? 0) - clamp(left.leadershipExpertise ?? 0);
      return expertise || compareIdentifiers(left.entityId, right.entityId);
    })[0];
    if (leader) leaderByGroup.set(group.groupId, leader.entityId);

    const coordinated = members.filter((member) => active(member));
    const commandable = members.filter(canFollowOrders);
    const leaderStrength = leader
      ? clamp(leader.leadershipExpertise ?? 0) * leaderConditionFactor(leader)
      : 0;
    let cohesionTotal = 0;
    for (const member of members) {
      let companions = 0;
      if (active(member)) {
        for (const candidate of commandable) {
          if (
            candidate.entityId !== member.entityId &&
            localDistance(member, candidate) <= SUPPORT_RADIUS_METERS
          ) {
            companions += 1;
            if (companions === 2) break;
          }
        }
      }
      const support = companions / 2;
      const influence = leader
        ? clamp(
            leaderStrength * clamp(1 - localDistance(member, leader) / LEADERSHIP_RADIUS_METERS),
          )
        : 0;
      supportByEntity.set(member.entityId, support);
      influenceByEntity.set(member.entityId, influence);
      if (canFollowOrders(member)) cohesionTotal += support * 0.6 + influence * 0.4;
    }
    cohesionByGroup.set(
      group.groupId,
      coordinated.length === 0 ? 0 : clamp(cohesionTotal / coordinated.length),
    );
  }

  return { leaderByGroup, cohesionByGroup, influenceByEntity, supportByEntity };
}

/** Legacy entities remain commandable; explicit rout and recovery phases do not. */
export function canFollowOrders(entity: LivingEntity): boolean {
  if (!active(entity)) return false;
  const status = entity.moraleState?.status;
  return status === undefined || status === 'steady' || status === 'shaken';
}

/** Shaken entities can move with their group but will not initiate engagement. */
export function canEngage(entity: LivingEntity): boolean {
  if (!active(entity)) return false;
  const status = entity.moraleState?.status;
  return status === undefined || status === 'steady';
}

/** Leadership improves formation coordination; shaken members retain a lower floor and ceiling. */
export function formationCoordinationFactor(entity: LivingEntity): number {
  if (!entity.moraleState) return 1;
  const influence = clamp(entity.moraleState.leaderInfluence);
  if (entity.moraleState.status === 'shaken') {
    return (
      SHAKEN_COORDINATION_FLOOR +
      influence * (SHAKEN_COORDINATION_CEILING - SHAKEN_COORDINATION_FLOOR)
    );
  }
  return STEADY_COORDINATION_FLOOR + influence * (1 - STEADY_COORDINATION_FLOOR);
}

function inferredStatus(morale: number): MoraleStatus {
  if (morale <= ROUTING_MORALE) return 'routing';
  if (morale <= STEADY_TO_SHAKEN_MORALE) return 'shaken';
  return 'steady';
}

function membershipByEntity(groups: readonly MoraleGroupInput[]): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  for (const group of groupsByIdentifier(groups)) {
    for (const memberId of [...new Set(group.memberIds)].sort(compareIdentifiers)) {
      if (!result.has(memberId)) result.set(memberId, group.groupId);
    }
  }
  return result;
}

/** Deterministic S14 morale lifecycle. It mutates only condition.morale and moraleState. */
export class MoraleSystem {
  private readonly knownWoundIds = new Map<string, Set<string>>();
  private readonly safeTicks = new Map<string, number>();
  private readonly processedCasualtyIds = new Set<string>();
  private lastTick = 0;

  constructor(
    private readonly localDistance: MoraleDistance = horizontalDistance,
    private readonly threatDistance: MoraleDistance = pressureDistance,
  ) {}

  initialize(entities: LivingEntity[], groups: readonly MoraleGroupInput[]): void {
    this.knownWoundIds.clear();
    this.safeTicks.clear();
    this.processedCasualtyIds.clear();
    this.lastTick = 0;

    for (const entity of sortedEntities(entities)) {
      const morale = clamp(entity.condition?.morale ?? 1);
      if (entity.condition) entity.condition.morale = morale;
      entity.moraleState = {
        status: inferredStatus(morale),
        changedTick: 0,
        leaderInfluence: 0,
        support: 0,
      };
      this.knownWoundIds.set(
        entity.entityId,
        new Set(entity.condition?.wounds.map(({ woundId }) => woundId) ?? []),
      );
      this.safeTicks.set(entity.entityId, 0);
      if (!active(entity)) this.processedCasualtyIds.add(entity.entityId);
    }
    const projection = projectMorale(entities, groups, this.localDistance);
    for (const entity of sortedEntities(entities)) {
      entity.moraleState!.leaderInfluence = projection.influenceByEntity.get(entity.entityId) ?? 0;
      entity.moraleState!.support = projection.supportByEntity.get(entity.entityId) ?? 0;
    }
  }

  advance(
    tick: number,
    entities: LivingEntity[],
    groups: readonly MoraleGroupInput[],
    contactPolicy: Scenario['contactPolicy'],
    casualties: CasualtyInput,
    sight?: VisualFrame,
    firePressure?: ReadonlyMap<string, number>,
  ): MoraleProjection | undefined {
    if (!Number.isSafeInteger(tick) || tick <= this.lastTick) {
      throw new RangeError('Morale tick must be a strictly increasing safe integer.');
    }
    const elapsedTicks = tick - this.lastTick;
    this.lastTick = tick;
    const sorted = sortedEntities(entities);
    const byId = new Map(sorted.map((entity) => [entity.entityId, entity] as const));
    this.registerNewEntities(sorted, tick);

    const statusBeforeProjection = sorted.map(statusOf);
    const projection = projectMorale(sorted, groups, this.localDistance);
    const currentMembership = membershipByEntity(groups);
    const previousMembership = membershipByEntity(casualties.previousGroups);
    const rallyingGroups = new Set(
      groups.filter(({ rallying }) => rallying).map(({ groupId }) => groupId),
    );
    const previousRoutingIds = new Set(
      sorted
        .filter((entity) => entity.moraleState?.status === 'routing' && active(entity))
        .map(({ entityId }) => entityId),
    );
    const previousRouting = sorted.filter(({ entityId }) => previousRoutingIds.has(entityId));
    const woundShock = this.collectWoundShock(sorted);
    const casualtyShock = this.collectCasualtyShock(
      casualties,
      sorted,
      byId,
      previousMembership,
      sight,
    );

    for (const entity of sorted) {
      const influence = projection.influenceByEntity.get(entity.entityId) ?? 0;
      const support = projection.supportByEntity.get(entity.entityId) ?? 0;
      if (!active(entity)) {
        entity.moraleState = {
          status: entity.moraleState?.status ?? inferredStatus(entity.condition?.morale ?? 1),
          changedTick: entity.moraleState?.changedTick ?? tick,
          leaderInfluence: influence,
          support,
        };
        continue;
      }

      const currentMorale = clamp(entity.condition?.morale ?? 1);
      const threatDrain =
        contactPolicy === 'all-visible-sandbox' || sight
          ? this.visibleThreatDrain(entity, sorted, influence, support, sight)
          : 0;
      const routingDrain = this.routingAllyDrain(
        entity,
        previousRouting,
        currentMembership,
        influence,
        support,
        sight,
      );
      const immediateShock =
        (woundShock.get(entity.entityId) ?? 0) + (casualtyShock.get(entity.entityId) ?? 0);
      const fear = clamp(firePressure?.get(entity.entityId) ?? 0);
      const fireDrain = fear * FIRE_FEAR_DRAIN_PER_TICK * (1 - 0.35 * influence - 0.2 * support);
      const danger = immediateShock > 0 || threatDrain > 0 || routingDrain > 0 || fear > 0;
      const priorState = entity.moraleState ?? {
        status: inferredStatus(currentMorale),
        changedTick: tick,
        leaderInfluence: influence,
        support,
      };
      let safeTicks = danger ? 0 : (this.safeTicks.get(entity.entityId) ?? 0) + elapsedTicks;
      let morale = currentMorale - immediateShock - (threatDrain + routingDrain) * elapsedTicks;
      if (fear > 0) morale -= fireDrain * elapsedTicks;

      if (!danger) {
        const conditionFactor = clamp(
          1 -
            woundBurden(entity.condition) * 0.35 -
            clamp(entity.condition?.bloodLossFraction ?? 0) * 0.4,
          0.35,
          1,
        );
        let recovery =
          SAFE_RECOVERY_PER_TICK +
          influence * LEADER_RECOVERY_PER_TICK +
          support * SUPPORT_RECOVERY_PER_TICK;
        const groupId = currentMembership.get(entity.entityId);
        if (groupId && rallyingGroups.has(groupId) && influence > 0) {
          recovery += influence * RALLY_RECOVERY_PER_TICK;
        }
        morale += recovery * conditionFactor * elapsedTicks;
      }
      morale = clamp(morale);
      if (entity.condition) entity.condition.morale = morale;

      const transition = this.transition(priorState.status, morale, safeTicks, danger);
      if (transition.status === 'recovering' && priorState.status !== 'recovering') safeTicks = 0;
      this.safeTicks.set(entity.entityId, safeTicks);
      entity.moraleState = {
        status: transition.status,
        changedTick: transition.status === priorState.status ? priorState.changedTick : tick,
        leaderInfluence: influence,
        support,
      };
    }

    return sorted.every((entity, index) => statusOf(entity) === statusBeforeProjection[index])
      ? projection
      : undefined;
  }

  private registerNewEntities(entities: readonly LivingEntity[], tick: number): void {
    for (const entity of entities) {
      if (this.knownWoundIds.has(entity.entityId)) continue;
      const morale = clamp(entity.condition?.morale ?? 1);
      if (entity.condition) entity.condition.morale = morale;
      entity.moraleState ??= {
        status: inferredStatus(morale),
        changedTick: tick,
        leaderInfluence: 0,
        support: 0,
      };
      this.knownWoundIds.set(
        entity.entityId,
        new Set(entity.condition?.wounds.map(({ woundId }) => woundId) ?? []),
      );
      this.safeTicks.set(entity.entityId, 0);
      if (!active(entity)) this.processedCasualtyIds.add(entity.entityId);
    }
  }

  private collectWoundShock(entities: readonly LivingEntity[]): ReadonlyMap<string, number> {
    const shock = new Map<string, number>();
    for (const entity of entities) {
      const known = this.knownWoundIds.get(entity.entityId)!;
      let total = 0;
      for (const wound of entity.condition?.wounds ?? []) {
        if (known.has(wound.woundId)) continue;
        known.add(wound.woundId);
        total += clamp(wound.severity) * WOUND_SHOCK_PER_SEVERITY;
      }
      if (total > 0) shock.set(entity.entityId, total);
    }
    return shock;
  }

  private collectCasualtyShock(
    casualties: CasualtyInput,
    recipients: readonly LivingEntity[],
    byId: ReadonlyMap<string, LivingEntity>,
    previousMembership: ReadonlyMap<string, string>,
    sight?: VisualFrame,
  ): ReadonlyMap<string, number> {
    const shock = new Map<string, number>();
    for (const casualtyId of [...new Set(casualties.ids)].sort(compareIdentifiers)) {
      if (this.processedCasualtyIds.has(casualtyId)) continue;
      this.processedCasualtyIds.add(casualtyId);
      const casualty = byId.get(casualtyId);
      const groupId = previousMembership.get(casualtyId);
      if (!casualty || !groupId) continue;
      for (const recipient of recipients) {
        const sameGroup = previousMembership.get(recipient.entityId) === groupId;
        const amount = sameGroup
          ? casualties.previousLeaders.get(groupId) === casualtyId
            ? LEADER_CASUALTY_SHOCK
            : CASUALTY_SHOCK
          : NEARBY_GROUP_CASUALTY_SHOCK;
        if (
          recipient.entityId !== casualtyId &&
          active(recipient) &&
          recipient.factionId === casualty.factionId &&
          (!sight || sight.canSeeEntity(recipient.entityId, casualtyId)) &&
          this.localDistance(recipient, casualty) <= CASUALTY_SHOCK_RADIUS_METERS
        ) {
          shock.set(recipient.entityId, (shock.get(recipient.entityId) ?? 0) + amount);
        }
      }
    }
    return shock;
  }

  private visibleThreatDrain(
    entity: LivingEntity,
    entities: readonly LivingEntity[],
    influence: number,
    support: number,
    sight?: VisualFrame,
  ): number {
    let exposure = 0;
    for (const enemy of entities) {
      if (enemy.factionId === entity.factionId || !active(enemy)) continue;
      const distance = this.threatDistance(entity, enemy);
      if (distance < THREAT_RADIUS_METERS) {
        if (sight && !sight.canSeeEntity(entity.entityId, enemy.entityId)) continue;
        exposure += 1 - distance / THREAT_RADIUS_METERS;
        if (exposure >= 3) break;
      }
    }
    if (exposure === 0) return 0;
    const fatigue = 1 - clamp(entity.condition?.stamina ?? 1);
    const vulnerability =
      1 +
      fatigue * 0.65 +
      woundBurden(entity.condition) * 0.4 +
      clamp(entity.condition?.bloodLossFraction ?? 0) * 0.8;
    const reassurance = clamp(1 - influence * 0.35 - support * 0.25, 0.35, 1);
    return VISIBLE_THREAT_DRAIN_PER_TICK * clamp(exposure, 0, 3) * vulnerability * reassurance;
  }

  private routingAllyDrain(
    entity: LivingEntity,
    routingAllies: readonly LivingEntity[],
    membership: ReadonlyMap<string, string>,
    influence: number,
    support: number,
    sight?: VisualFrame,
  ): number {
    const status = statusOf(entity);
    if (status !== 'steady' && status !== 'shaken') return 0;
    const groupId = membership.get(entity.entityId);
    let pressure = 0;
    const maximumPressure = ROUTING_ALLY_DRAIN_PER_TICK * 3;
    for (const ally of routingAllies) {
      if (ally.entityId === entity.entityId || ally.factionId !== entity.factionId) continue;
      const distance = this.threatDistance(entity, ally);
      if (distance < THREAT_RADIUS_METERS) {
        if (sight && !sight.canSeeEntity(entity.entityId, ally.entityId)) continue;
        const rate =
          groupId !== undefined && membership.get(ally.entityId) === groupId
            ? ROUTING_ALLY_DRAIN_PER_TICK
            : NEARBY_GROUP_ROUTING_DRAIN_PER_TICK;
        pressure += rate * (1 - distance / THREAT_RADIUS_METERS);
        if (pressure >= maximumPressure) break;
      }
    }
    const reassurance = clamp(1 - influence * 0.4 - support * 0.2, 0.4, 1);
    return clamp(pressure, 0, maximumPressure) * reassurance;
  }

  private transition(
    status: MoraleStatus,
    morale: number,
    safeTicks: number,
    danger: boolean,
  ): { readonly status: MoraleStatus } {
    if (status === 'recovering' && danger) return { status: 'routing' };
    if (morale <= ROUTING_MORALE) return { status: 'routing' };
    if (status === 'steady') {
      return { status: morale <= STEADY_TO_SHAKEN_MORALE ? 'shaken' : 'steady' };
    }
    if (status === 'shaken') {
      return {
        status:
          morale >= STEADY_RECOVERY_MORALE && safeTicks >= ROUT_RECOVERY_SAFE_TICKS
            ? 'steady'
            : 'shaken',
      };
    }
    if (status === 'routing') {
      return {
        status:
          morale >= ROUTING_RECOVERY_MORALE && safeTicks >= ROUT_RECOVERY_SAFE_TICKS
            ? 'recovering'
            : 'routing',
      };
    }
    return {
      status:
        morale >= STEADY_RECOVERY_MORALE && safeTicks >= STEADY_RECOVERY_SAFE_TICKS
          ? 'steady'
          : 'recovering',
    };
  }
}
