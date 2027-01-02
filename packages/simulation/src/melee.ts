import type {
  ArenaObstacle,
  LivingEntity,
  MeleeEvent,
  PositionMeters,
  Scenario,
  WoundRegion,
} from '../../contracts/src/index.js';
import { TICK_HZ } from '../../contracts/src/index.js';
import { defenseShape, isDefensePhase, planDefense } from './activeDefense.js';
import { characterReadiness } from './characterCondition.js';
import { CombatDamage, isIncapacitated, type DamageProposal } from './combatDamage.js';
import { resolveEquipment } from './equipment.js';
import type { InfantryChargeImpact } from './infantryCharge.js';
import {
  bodyAimPoint,
  bodyWithinReach,
  animalAimPoint,
  animalBodyWithinReach,
  clipSegmentToLength,
  fallenBodyContact,
  firstAnimalBodyContact,
  firstBodyContact,
  handPosition,
  horizontalDistance,
  obstacleContact,
  shieldContact,
  shieldCoverageRadius,
  signedFacingDelta,
  type GeometryContact,
  type Segment3,
} from './meleeGeometry.js';
import { meleeProfile } from './meleeProfiles.js';
import {
  horseForRider,
  calibratedMountedCharge,
  type HorseCombatHit,
  type MountedCombatContext,
  type MountedHorseCombatant,
} from './mountedCombat.js';
import type { VisualFrame } from './perception.js';
import type { TerrainModel } from './terrain.js';
import { weaponClearanceSegments } from './weaponClearance.js';

const EVENT_LIMIT = 64;
const TURN_PER_WIND_UP_RADIANS = Math.PI / 12;
const MAX_OPENING_DELAY_TICKS = 5;
const MAX_EXTRA_WIND_UP_TICKS = 3;
const REGIONS: readonly WoundRegion[] = [
  'torso',
  'torso',
  'torso',
  'head',
  'left-arm',
  'right-arm',
  'left-leg',
  'right-leg',
];

interface PendingAttack {
  readonly attackerId: string;
  readonly targetId: string;
  readonly aimPoint: PositionMeters;
  readonly sequence: number;
  readonly impactTick: number;
  readonly recoveryEndsTick: number;
}

interface AttackOpening {
  lastEligibleTick: number;
  readonly commitTick: number;
  readonly extraWindUpTicks: number;
}

interface PlannedImpact {
  readonly attackerId: string;
  readonly targetId: string;
  readonly event: MeleeEvent;
  readonly proposal?: DamageProposal;
  readonly horseHit?: HorseCombatHit;
  readonly infantryContact?: ReturnType<InfantryChargeImpact['bodyContact']>;
}

interface ContactCandidate extends GeometryContact {
  readonly kind:
    'obstacle' | 'corpse' | 'shield' | 'shield-defense' | 'weapon-parry' | 'body' | 'horse';
  readonly entity?: LivingEntity;
  readonly horse?: MountedHorseCombatant;
  readonly region?: WoundRegion;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function compareIdentifiers(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function segmentOverlapsObstacle(segment: Segment3, obstacle: ArenaObstacle): boolean {
  const base = obstacle.baseElevationMeters ?? 0;
  return (
    Math.max(segment.from.x, segment.to.x) >= obstacle.boundsMeters.minX &&
    Math.min(segment.from.x, segment.to.x) <= obstacle.boundsMeters.maxX &&
    Math.max(segment.from.y, segment.to.y) >= base &&
    Math.min(segment.from.y, segment.to.y) <= base + obstacle.heightMeters &&
    Math.max(segment.from.z, segment.to.z) >= obstacle.boundsMeters.minZ &&
    Math.min(segment.from.z, segment.to.z) <= obstacle.boundsMeters.maxZ
  );
}

function segmentNearFriendly(segment: Segment3, entity: LivingEntity, fallen: boolean): boolean {
  const horizontalRadius = fallen ? 0.3 : 0.51;
  const minimumY = entity.positionMeters.y + (fallen ? -0.06 : 0.35);
  const maximumY = entity.positionMeters.y + (fallen ? 0.54 : 1.8);
  return (
    Math.max(segment.from.x, segment.to.x) >= entity.positionMeters.x - horizontalRadius &&
    Math.min(segment.from.x, segment.to.x) <= entity.positionMeters.x + horizontalRadius &&
    Math.max(segment.from.y, segment.to.y) >= minimumY &&
    Math.min(segment.from.y, segment.to.y) <= maximumY &&
    Math.max(segment.from.z, segment.to.z) >= entity.positionMeters.z - horizontalRadius &&
    Math.min(segment.from.z, segment.to.z) <= entity.positionMeters.z + horizontalRadius
  );
}

export { isIncapacitated } from './combatDamage.js';

function hash32(input: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

function randomUnit(seed: number, ...parts: readonly (string | number)[]): number {
  return hash32(`${seed}|${parts.join('|')}`) / 0x1_0000_0000;
}

function rotateToward(entity: LivingEntity, delta: number): void {
  const turn = clamp(delta, -TURN_PER_WIND_UP_RADIANS, TURN_PER_WIND_UP_RADIANS);
  const fullTurn = Math.PI * 2;
  entity.facingRadians = (((entity.facingRadians + turn) % fullTurn) + fullTurn) % fullTurn;
}

/** Deterministic authoritative S12 melee state machine. Movement and group ownership stay external. */
export class MeleeCombat {
  readonly damage: CombatDamage;
  private readonly pending = new Map<string, PendingAttack>();
  private readonly attackSequences = new Map<string, number>();
  private readonly resolvedRecoveries = new WeakSet<NonNullable<LivingEntity['meleeState']>>();
  private readonly attackOpenings = new Map<string, AttackOpening>();
  private readonly events: MeleeEvent[] = [];

  constructor(
    private readonly seed: number,
    private readonly onEvent?: (event: MeleeEvent) => void,
    reserveFireWound = false,
    private readonly weaponClearanceEnabled = false,
    private readonly varyMeleeCadence = false,
    private readonly canAcquireHumanTarget?: (
      attacker: LivingEntity,
      target: LivingEntity,
    ) => boolean,
    private readonly woundPreparationTicks?: (entityId: string, tick: number) => number,
  ) {
    if (!Number.isSafeInteger(seed)) throw new RangeError('Melee seed must be a safe integer.');
    this.damage = new CombatDamage(seed, reserveFireWound);
  }

  initialize(entities: LivingEntity[]): void {
    this.pending.clear();
    this.attackSequences.clear();
    this.attackOpenings.clear();
    this.events.length = 0;
    this.damage.initialize(entities);
    for (const entity of entities) {
      this.attackSequences.set(entity.entityId, 0);
      entity.meleeState = isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })
        ? { phase: 'incapacitated', phaseStartedTick: 0 }
        : { phase: 'ready', phaseStartedTick: 0 };
    }
  }

  advance(
    tick: number,
    entities: LivingEntity[],
    engagingIds: ReadonlySet<string>,
    contactPolicy: Scenario['contactPolicy'],
    obstacles: readonly ArenaObstacle[],
    reconcileEngagements?: (incapacitatedIds: readonly string[]) => ReadonlySet<string>,
    afterImpacts?: (incapacitatedIds: readonly string[]) => ReadonlySet<string>,
    orderedTargets?: ReadonlyMap<string, string>,
    infantryCharges?: InfantryChargeImpact,
    modeTargets?: ReadonlyMap<string, ReadonlySet<string>>,
  ): readonly string[] {
    const newlyIncapacitated = new Set(this.damage.beginTick(tick, entities));
    this.prepareTick(tick, entities, engagingIds, orderedTargets);
    const proposals = this.resolveDueImpacts(
      tick,
      entities,
      obstacles,
      false,
      undefined,
      undefined,
      infantryCharges,
    );
    for (const entityId of this.damage.applyImpacts(tick, entities, proposals)) {
      newlyIncapacitated.add(entityId);
    }
    const incapacitatedIds = [...newlyIncapacitated].sort(compareIdentifiers);
    const reconciledEngagingIds =
      incapacitatedIds.length && reconcileEngagements
        ? reconcileEngagements(incapacitatedIds)
        : engagingIds;
    const currentEngagingIds = afterImpacts?.(incapacitatedIds) ?? reconciledEngagingIds;
    const allowedTargets = orderedTargets ? new Map(modeTargets) : undefined;
    for (const [id, target] of orderedTargets ?? []) allowedTargets!.set(id, new Set([target]));
    this.acquireAttacks(
      tick,
      entities,
      currentEngagingIds,
      contactPolicy,
      undefined,
      undefined,
      allowedTargets ?? modeTargets,
    );

    return incapacitatedIds;
  }

  prepareTick(
    tick: number,
    entities: LivingEntity[],
    engagingIds: ReadonlySet<string>,
    orderedTargets?: ReadonlyMap<string, string>,
  ): void {
    this.validateTick(tick);
    for (const entity of [...entities].sort((a, b) => compareIdentifiers(a.entityId, b.entityId))) {
      if (!entity.meleeState) entity.meleeState = { phase: 'ready', phaseStartedTick: tick };
      if (isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })) {
        if (entity.meleeState.phase !== 'incapacitated') {
          entity.meleeState = { phase: 'incapacitated', phaseStartedTick: tick };
        }
        this.pending.delete(entity.entityId);
        continue;
      }
      const state = entity.meleeState;
      const targetId = orderedTargets?.get(entity.entityId);
      if (
        state.phase === 'wind-up' &&
        (!engagingIds.has(entity.entityId) ||
          (targetId !== undefined && this.pending.get(entity.entityId)?.targetId !== targetId))
      ) {
        this.cancelWindUp(entity, tick);
      } else if (
        (state.phase === 'recovery' || isDefensePhase(state)) &&
        tick >= state.phaseEndsTick
      ) {
        entity.meleeState = { phase: 'ready', phaseStartedTick: tick };
      }
    }
  }

  advanceDefenses(
    tick: number,
    entities: LivingEntity[],
    eligible: ReadonlySet<string>,
    sight: VisualFrame,
    obstacles: readonly ArenaObstacle[],
    terrain?: TerrainModel,
  ): void {
    for (const defender of entities) {
      if (!eligible.has(defender.entityId)) {
        if (isDefensePhase(defender.meleeState))
          defender.meleeState = { phase: 'ready', phaseStartedTick: tick };
        continue;
      }
      if (defender.meleeState?.phase !== 'ready') continue;
      const observedWindUps = sight
        .contactsFor(defender.entityId)
        .flatMap((contact) =>
          contact.meleeState?.phase === 'wind-up'
            ? [{ contact, tick: contact.meleeState.phaseEndsTick }]
            : [],
        )
        .sort(
          (a, b) => a.tick - b.tick || compareIdentifiers(a.contact.entityId, b.contact.entityId),
        );
      for (const { contact } of observedWindUps) {
        const defense = planDefense(tick, defender, contact);
        if (!defense) continue;
        const shape = defenseShape(defender, defense.phase);
        if (
          !shape ||
          this.firstClearanceContact(shape.clearance, defender, entities, obstacles, terrain)
        )
          continue;
        defender.condition!.stamina -= defense.staminaCost;
        defender.meleeState = defense.phase;
        break;
      }
    }
  }

  resolveDueImpacts(
    tick: number,
    entities: LivingEntity[],
    obstacles: readonly ArenaObstacle[],
    committedGeometryOnly = false,
    terrain?: TerrainModel,
    mounted?: MountedCombatContext,
    infantryCharges?: InfantryChargeImpact,
  ): readonly DamageProposal[] {
    this.validateTick(tick);
    const sorted = [...entities].sort((a, b) => compareIdentifiers(a.entityId, b.entityId));
    const byId = new Map(sorted.map((entity) => [entity.entityId, entity] as const));
    const impacts = sorted
      .filter((entity) => {
        const state = entity.meleeState;
        return state?.phase === 'wind-up' && tick >= state.phaseEndsTick;
      })
      .map((entity) =>
        this.planImpact(
          tick,
          entity,
          sorted,
          obstacles,
          committedGeometryOnly,
          terrain,
          mounted,
          infantryCharges,
        ),
      )
      .filter((impact): impact is PlannedImpact => impact !== undefined)
      .sort(
        (a, b) =>
          compareIdentifiers(a.attackerId, b.attackerId) ||
          compareIdentifiers(a.targetId, b.targetId),
      );

    for (const impact of impacts) {
      const attacker = byId.get(impact.attackerId);
      const pending = this.pending.get(impact.attackerId);
      if (attacker && pending) {
        attacker.meleeState = {
          phase: 'recovery',
          phaseStartedTick: tick,
          phaseEndsTick: pending.recoveryEndsTick,
        };
        if (this.varyMeleeCadence) this.resolvedRecoveries.add(attacker.meleeState);
      }
      this.pending.delete(impact.attackerId);
      infantryCharges?.finishImpact(impact.attackerId, tick, impact.infantryContact);
      this.pushEvent(impact.event);
    }
    for (const { horseHit } of impacts) if (horseHit) mounted?.onHorseHit(horseHit);
    return impacts.flatMap(({ proposal }) => (proposal ? [proposal] : []));
  }

  acquireAttacks(
    tick: number,
    entities: LivingEntity[],
    engagingIds: ReadonlySet<string>,
    contactPolicy: Scenario['contactPolicy'],
    sight?: VisualFrame,
    mounted?: MountedCombatContext,
    allowedTargets?: ReadonlyMap<string, ReadonlySet<string>>,
    orderedTargets?: ReadonlyMap<string, string>,
    restrictAnimalAcquisition = false,
  ): void {
    this.validateTick(tick);
    const sorted = [...entities].sort((a, b) => compareIdentifiers(a.entityId, b.entityId));
    for (const entity of sorted) {
      if (isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })) {
        this.pending.delete(entity.entityId);
        continue;
      }
      if (entity.meleeState?.phase !== 'wind-up') this.pending.delete(entity.entityId);
      if (entity.meleeState?.phase === 'wind-up' && !engagingIds.has(entity.entityId)) {
        this.cancelWindUp(entity, tick);
      }
    }
    if (contactPolicy !== 'all-visible-sandbox' && !sight) return;
    for (const entity of sorted) {
      if (
        entity.meleeState?.phase === 'ready' &&
        engagingIds.has(entity.entityId) &&
        !isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })
      ) {
        this.beginAttack(
          tick,
          entity,
          sorted,
          sight,
          mounted,
          allowedTargets?.get(entity.entityId),
          orderedTargets?.get(entity.entityId),
          restrictAnimalAcquisition,
        );
      }
    }
  }

  private validateTick(tick: number): void {
    if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError('Melee tick must be valid.');
  }

  private cancelWindUp(entity: LivingEntity, tick: number, attackInterrupted = false): void {
    const state = entity.meleeState;
    if (state?.phase !== 'wind-up') return;
    const pending = this.pending.get(entity.entityId);
    entity.meleeState = {
      phase: 'recovery',
      phaseStartedTick: tick,
      phaseEndsTick: pending?.recoveryEndsTick ?? state.phaseEndsTick,
      ...(attackInterrupted ? { attackInterrupted: true } : {}),
    };
    this.pending.delete(entity.entityId);
  }

  ownObservedMeleeState(state: LivingEntity['meleeState']): LivingEntity['meleeState'] {
    return state?.phase === 'recovery' && this.resolvedRecoveries.has(state)
      ? { ...state, strikeResolved: true }
      : state;
  }

  recentEvents(): readonly MeleeEvent[] {
    return this.events;
  }

  abandonWeapon(entity: LivingEntity, tick: number): void {
    this.interruptAttack(entity, tick);
  }

  interruptAttack(entity: LivingEntity, tick: number, attackInterrupted = false): void {
    this.cancelWindUp(entity, tick, attackInterrupted);
  }

  private beginAttack(
    tick: number,
    attacker: LivingEntity,
    entities: readonly LivingEntity[],
    sight?: VisualFrame,
    mounted?: MountedCombatContext,
    allowedTargets?: ReadonlySet<string>,
    orderedTarget?: string,
    restrictAnimalAcquisition = false,
  ): void {
    if (!attacker.equipment || attacker.equipment.weaponMissing || !attacker.condition) return;
    const equipment = resolveEquipment(attacker.equipment);
    if (!equipment) return;
    const profile = meleeProfile(equipment.weapon);
    if (attacker.condition.stamina < profile.staminaCost) return;
    const hand = handPosition(attacker, profile.handLateralOffsetMeters);
    const attackerMount = horseForRider(mounted, attacker.entityId);
    const canterLeadMeters =
      !attackerMount?.controlledAttack && attackerMount?.state.gait === 'canter'
        ? (attackerMount.state.speedMetersPerSecond * profile.windUpTicks) / TICK_HZ
        : 0;
    const acquisitionHand = {
      x: hand.x + Math.sin(attacker.facingRadians) * canterLeadMeters,
      y: hand.y,
      z: hand.z + Math.cos(attacker.facingRadians) * canterLeadMeters,
    };
    const shieldBraced = attacker.shieldBraced === true;
    const acquisitionHalfArc = shieldBraced
      ? profile.strikeHalfArcRadians
      : profile.acquisitionHalfArcRadians;
    const humanTarget = entities
      .filter(
        (candidate) =>
          candidate.entityId !== attacker.entityId &&
          candidate.factionId !== attacker.factionId &&
          (allowedTargets === undefined || allowedTargets.has(candidate.entityId)) &&
          !isIncapacitated(candidate.condition ?? { stamina: 1, wounds: [] }) &&
          bodyWithinReach(acquisitionHand, candidate, equipment.weapon.reachMeters) &&
          Math.abs(signedFacingDelta(attacker, candidate.positionMeters)) <= acquisitionHalfArc &&
          (!sight || sight.canSeeEntity(attacker.entityId, candidate.entityId)) &&
          (this.canAcquireHumanTarget?.(attacker, candidate) ?? true),
      )
      .sort((a, b) => {
        const distance =
          horizontalDistance(attacker.positionMeters, a.positionMeters) -
          horizontalDistance(attacker.positionMeters, b.positionMeters);
        return Math.abs(distance) > 1e-9 ? distance : compareIdentifiers(a.entityId, b.entityId);
      })[0];
    const horseTarget = mounted?.horses
      .filter(
        (candidate) =>
          candidate.factionId !== undefined &&
          (orderedTarget === undefined || candidate.state.entityId === orderedTarget) &&
          (!restrictAnimalAcquisition ||
            allowedTargets === undefined ||
            allowedTargets.has(candidate.state.entityId)) &&
          candidate.factionId !== attacker.factionId &&
          candidate.state.activity !== 'incapacitated' &&
          candidate.riderEntityId !== attacker.entityId &&
          animalBodyWithinReach(acquisitionHand, candidate.state, equipment.weapon.reachMeters) &&
          Math.abs(signedFacingDelta(attacker, candidate.state.positionMeters)) <=
            acquisitionHalfArc &&
          (mounted.canSeeHorse?.(attacker.entityId, candidate.state.entityId) ?? true),
      )
      .sort((a, b) => {
        const distance =
          horizontalDistance(attacker.positionMeters, a.state.positionMeters) -
          horizontalDistance(attacker.positionMeters, b.state.positionMeters);
        return Math.abs(distance) > 1e-9
          ? distance
          : compareIdentifiers(a.state.entityId, b.state.entityId);
      })[0];
    const humanDistance = humanTarget
      ? horizontalDistance(attacker.positionMeters, humanTarget.positionMeters)
      : Number.POSITIVE_INFINITY;
    const horseDistance = horseTarget
      ? horizontalDistance(attacker.positionMeters, horseTarget.state.positionMeters)
      : Number.POSITIVE_INFINITY;
    const target =
      horseDistance < humanDistance ||
      (horseDistance === humanDistance &&
        horseTarget &&
        humanTarget &&
        compareIdentifiers(horseTarget.state.entityId, humanTarget.entityId) < 0)
        ? horseTarget
        : humanTarget;
    if (!target) return;

    const targetPosition = 'state' in target ? target.state.positionMeters : target.positionMeters;
    const delta = signedFacingDelta(attacker, targetPosition);
    if (!shieldBraced && !attackerMount && Math.abs(delta) > profile.strikeHalfArcRadians) {
      rotateToward(attacker, delta);
    }
    if (Math.abs(signedFacingDelta(attacker, targetPosition)) > profile.strikeHalfArcRadians) {
      return;
    }

    const sequence = (this.attackSequences.get(attacker.entityId) ?? 0) + 1;
    const extraWindUpTicks =
      this.varyMeleeCadence && !attackerMount
        ? this.openingWindUp(tick, attacker.entityId, sequence)
        : 0;
    if (extraWindUpTicks === undefined) return;
    const region =
      REGIONS[
        Math.floor(
          randomUnit(this.seed, attacker.entityId, tick, sequence, 'region') * REGIONS.length,
        )
      ];
    const baseAim = 'state' in target ? animalAimPoint(target.state) : bodyAimPoint(target, region);
    const readiness = characterReadiness(attacker.equipment, attacker.condition);
    const controlPenalty = 1.55 - readiness.weaponControl;
    const dispersionAngle =
      randomUnit(this.seed, attacker.entityId, tick, sequence, 'dispersion-angle') * Math.PI * 2;
    const dispersionRadius =
      randomUnit(this.seed, attacker.entityId, tick, sequence, 'dispersion-radius') *
      profile.aimDispersionMeters *
      controlPenalty;
    const vertical =
      (randomUnit(this.seed, attacker.entityId, tick, sequence, 'dispersion-y') * 2 - 1) *
      profile.aimDispersionMeters *
      controlPenalty *
      0.45;
    const timingPenalty = Math.ceil((1 - readiness.weaponControl) * 5);
    const woundPreparationTicks = this.woundPreparationTicks?.(attacker.entityId, tick) ?? 0;
    const impactTick =
      tick + profile.windUpTicks + timingPenalty + extraWindUpTicks + woundPreparationTicks;
    const dispersionX = Math.cos(dispersionAngle) * dispersionRadius;
    const dispersionZ = Math.sin(dispersionAngle) * dispersionRadius;
    let aimPoint = {
      x: baseAim.x + dispersionX,
      y: baseAim.y + vertical,
      z: baseAim.z + dispersionZ,
    };
    if (
      mounted?.calibratedCharge &&
      attackerMount?.chargeLoadKilograms !== undefined &&
      attackerMount.state.gait === 'canter' &&
      attackerMount.state.speedMetersPerSecond >= 3 &&
      !('state' in target)
    ) {
      // The canter acquisition envelope can open when only part of the body is
      // reachable. Use the same dispersion on a torso fallback if the rolled
      // aim would fall short at the projected release point.
      const leadMeters = (attackerMount.state.speedMetersPerSecond * (impactTick - tick)) / TICK_HZ;
      const from = {
        x: hand.x + Math.sin(attacker.facingRadians) * leadMeters,
        y: hand.y,
        z: hand.z + Math.cos(attacker.facingRadians) * leadMeters,
      };
      const canReachAim = (to: PositionMeters) =>
        firstBodyContact(clipSegmentToLength({ from, to }, equipment.weapon.reachMeters), target);
      if (!canReachAim(aimPoint)) {
        const torso = bodyAimPoint(target, 'torso');
        aimPoint = {
          x: torso.x + dispersionX,
          y: torso.y + vertical,
          z: torso.z + dispersionZ,
        };
        if (!canReachAim(aimPoint)) return;
      }
    }
    this.attackSequences.set(attacker.entityId, sequence);
    attacker.condition.stamina = clamp(attacker.condition.stamina - profile.staminaCost, 0, 1);
    attacker.meleeState = { phase: 'wind-up', phaseStartedTick: tick, phaseEndsTick: impactTick };
    this.pending.set(attacker.entityId, {
      attackerId: attacker.entityId,
      targetId: 'state' in target ? target.state.entityId : target.entityId,
      sequence,
      impactTick,
      recoveryEndsTick: impactTick + profile.recoveryTicks + timingPenalty,
      aimPoint,
    });
  }

  /** Wait only while an ordinary legal opening is available. If it is lost,
   * the same action delay starts over when the warrior can act again. */
  private openingWindUp(tick: number, attackerId: string, sequence: number): number | undefined {
    let opening = this.attackOpenings.get(attackerId);
    if (!opening || tick > opening.lastEligibleTick + 1) {
      const timing = hash32(`${this.seed}|melee-tempo|${attackerId}|${sequence}`);
      opening = {
        lastEligibleTick: tick,
        commitTick: tick + (timing % (MAX_OPENING_DELAY_TICKS + 1)),
        extraWindUpTicks: (timing >>> 12) % (MAX_EXTRA_WIND_UP_TICKS + 1),
      };
      this.attackOpenings.set(attackerId, opening);
    }
    opening.lastEligibleTick = tick;
    if (tick < opening.commitTick) return undefined;
    this.attackOpenings.delete(attackerId);
    return opening.extraWindUpTicks;
  }

  private planImpact(
    tick: number,
    attacker: LivingEntity,
    entities: readonly LivingEntity[],
    obstacles: readonly ArenaObstacle[],
    committedGeometryOnly: boolean,
    terrain?: TerrainModel,
    mounted?: MountedCombatContext,
    infantryCharges?: InfantryChargeImpact,
  ): PlannedImpact | undefined {
    const pending = this.pending.get(attacker.entityId);
    if (
      !pending ||
      pending.impactTick > tick ||
      !attacker.equipment ||
      attacker.equipment.weaponMissing ||
      !attacker.condition
    ) {
      return undefined;
    }
    const equipment = resolveEquipment(attacker.equipment);
    if (!equipment) return undefined;
    const profile = meleeProfile(equipment.weapon);
    const committedTarget = entities.find(({ entityId }) => entityId === pending.targetId);
    const committedHorse = mounted?.horses.find(({ state }) => state.entityId === pending.targetId);
    const committedPosition =
      committedTarget?.positionMeters ?? committedHorse?.state.positionMeters;
    if (
      !committedPosition ||
      Math.abs(
        signedFacingDelta(attacker, committedGeometryOnly ? pending.aimPoint : committedPosition),
      ) > profile.strikeHalfArcRadians
    ) {
      return {
        attackerId: attacker.entityId,
        targetId: pending.targetId,
        event: { tick, attackerId: attacker.entityId, targetId: pending.targetId, result: 'miss' },
      };
    }
    const segment: Segment3 = clipSegmentToLength(
      { from: handPosition(attacker, profile.handLateralOffsetMeters), to: pending.aimPoint },
      equipment.weapon.reachMeters,
    );
    if (this.weaponClearanceEnabled) {
      const clearance = this.firstClearanceContact(
        weaponClearanceSegments(equipment.weapon.kind, segment),
        attacker,
        entities,
        obstacles,
        terrain,
      );
      if (clearance) {
        return {
          attackerId: attacker.entityId,
          targetId: pending.targetId,
          event: {
            tick,
            attackerId: attacker.entityId,
            targetId: pending.targetId,
            result: 'obstructed',
            contactPositionMeters: clearance.position,
          },
        };
      }
    }
    const candidates: ContactCandidate[] = [];
    const ground = terrain?.firstGroundContact(segment);
    if (ground) candidates.push({ ...ground, kind: 'obstacle' });
    for (const obstacle of obstacles) {
      const contact = obstacleContact(segment, obstacle);
      if (contact) candidates.push({ ...contact, kind: 'obstacle' });
    }
    for (const entity of entities) {
      if (entity.entityId === attacker.entityId) continue;
      if (isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })) {
        const corpse = fallenBodyContact(segment, entity);
        if (corpse) candidates.push({ ...corpse, kind: 'corpse', entity });
        continue;
      }
      const defense = entity.meleeState;
      const plannedShape =
        isDefensePhase(defense) &&
        tick >= defense.contactStartTick &&
        tick <= defense.contactEndTick
          ? defenseShape(entity, defense)
          : undefined;
      const activeShape =
        plannedShape &&
        !this.firstClearanceContact(plannedShape.clearance, entity, entities, obstacles, terrain)
          ? plannedShape
          : undefined;
      const interception = activeShape?.contact(segment);
      if (interception && activeShape)
        candidates.push({ ...interception, kind: activeShape.kind, entity });
      if (activeShape?.kind !== 'shield-defense') {
        const coverage = shieldCoverageRadius(entity);
        const shield = coverage > 0 ? shieldContact(segment, entity, coverage) : undefined;
        if (shield) candidates.push({ ...shield, kind: 'shield', entity });
      }
      const body = firstBodyContact(segment, entity);
      if (body) candidates.push({ ...body, kind: 'body', entity, region: body.region });
    }
    for (const horse of mounted?.horses ?? []) {
      if (horse.riderEntityId === attacker.entityId) continue;
      const body = firstAnimalBodyContact(segment, horse.state);
      if (body) candidates.push({ ...body, kind: 'horse', horse, region: body.region });
    }
    candidates.sort((a, b) => {
      const distance = a.distanceFraction - b.distanceFraction;
      if (Math.abs(distance) > 1e-8) return distance;
      const priority = {
        obstacle: 0,
        corpse: 1,
        shield: 2,
        'shield-defense': 2,
        'weapon-parry': 2,
        body: 3,
        horse: 3,
      } as const;
      return priority[a.kind] - priority[b.kind];
    });
    const first = candidates[0];
    if (!first) {
      return {
        attackerId: attacker.entityId,
        targetId: pending.targetId,
        event: { tick, attackerId: attacker.entityId, targetId: pending.targetId, result: 'miss' },
      };
    }
    if (
      first.kind === 'obstacle' ||
      first.kind === 'corpse' ||
      first.horse?.state.activity === 'incapacitated' ||
      first.entity?.factionId === attacker.factionId ||
      first.horse?.factionId === attacker.factionId
    ) {
      return {
        attackerId: attacker.entityId,
        targetId: pending.targetId,
        event: {
          tick,
          attackerId: attacker.entityId,
          targetId: pending.targetId,
          result: 'obstructed',
          contactPositionMeters: first.position,
        },
      };
    }
    const contactTarget = first.entity;
    if (
      first.kind === 'shield' ||
      first.kind === 'shield-defense' ||
      first.kind === 'weapon-parry'
    ) {
      return {
        attackerId: attacker.entityId,
        targetId: contactTarget!.entityId,
        event: {
          tick,
          attackerId: attacker.entityId,
          targetId: contactTarget!.entityId,
          result:
            first.kind === 'shield-defense'
              ? 'shield-deflect'
              : first.kind === 'weapon-parry'
                ? 'weapon-parry'
                : 'shield-block',
          contactPositionMeters: first.position,
        },
      };
    }
    const control = characterReadiness(attacker.equipment, attacker.condition).weaponControl;
    const mount = horseForRider(mounted, attacker.entityId);
    const alignment = mount ? Math.abs(signedFacingDelta(attacker, first.position)) : 0;
    const mountedCharge =
      mounted?.calibratedCharge && !mount?.controlledAttack
        ? calibratedMountedCharge(mount, alignment, control)
        : undefined;
    const mountedBonus = mounted?.calibratedCharge
      ? (mountedCharge?.severityBonus ?? 0)
      : mount &&
          !mount.controlledAttack &&
          mount.state.gait === 'canter' &&
          mount.state.speedMetersPerSecond >= 3 &&
          alignment <= Math.PI / 10
        ? Math.min(0.22, mount.state.speedMetersPerSecond * 0.035)
        : 0;
    const infantryContact =
      first.kind === 'body' && !mount
        ? infantryCharges?.bodyContact(attacker, first.position)
        : undefined;
    const chargeBonus = mountedBonus + (infantryContact?.severityBonus ?? 0);
    const severity = clamp(
      profile.severityMinimum +
        profile.severityRange *
          randomUnit(this.seed, attacker.entityId, pending.sequence, tick, 'severity') *
          (0.65 + control * 0.35),
      0.1,
      1 - chargeBonus,
    );
    const chargedSeverity = Math.min(1, severity + chargeBonus);
    if (first.kind === 'horse') {
      const horseId = first.horse!.state.entityId;
      return {
        attackerId: attacker.entityId,
        targetId: horseId,
        event: {
          tick,
          attackerId: attacker.entityId,
          targetId: horseId,
          result: 'hit',
          region: first.region,
          contactPositionMeters: first.position,
          ...(mountedCharge ? { mountedCharge } : {}),
        },
        horseHit: {
          sourceKind: 'melee',
          sourceId: attacker.entityId,
          attackerId: attacker.entityId,
          horseEntityId: horseId,
          severity: chargedSeverity,
          contactPositionMeters: first.position,
        },
      };
    }
    return {
      attackerId: attacker.entityId,
      targetId: contactTarget!.entityId,
      infantryContact,
      event: {
        tick,
        attackerId: attacker.entityId,
        targetId: contactTarget!.entityId,
        result: 'hit',
        region: first.region,
        contactPositionMeters: first.position,
        ...(mountedCharge ? { mountedCharge } : {}),
      },
      proposal: {
        sourceKind: 'melee',
        sourceId: attacker.entityId,
        attackerId: attacker.entityId,
        targetId: contactTarget!.entityId,
        sequence: pending.sequence,
        region: first.region!,
        kind: profile.woundKind,
        severity: chargedSeverity,
      },
    };
  }

  private firstClearanceContact(
    segments: readonly Segment3[],
    attacker: LivingEntity,
    entities: readonly LivingEntity[],
    obstacles: readonly ArenaObstacle[],
    terrain?: TerrainModel,
  ): GeometryContact | undefined {
    for (const segment of segments) {
      const contacts: GeometryContact[] = [];
      const ground = terrain?.firstGroundContact(segment);
      if (ground) contacts.push(ground);
      for (const obstacle of obstacles) {
        if (!segmentOverlapsObstacle(segment, obstacle)) continue;
        const contact = obstacleContact(segment, obstacle);
        if (contact) contacts.push(contact);
      }
      for (const entity of entities) {
        if (entity.entityId === attacker.entityId || entity.factionId !== attacker.factionId)
          continue;
        const fallen = isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] });
        if (!segmentNearFriendly(segment, entity, fallen)) continue;
        const contact = fallen
          ? fallenBodyContact(segment, entity)
          : firstBodyContact(segment, entity);
        if (contact) contacts.push(contact);
      }
      contacts.sort((left, right) => left.distanceFraction - right.distanceFraction);
      if (contacts[0]) return contacts[0];
    }
    return undefined;
  }

  private pushEvent(event: MeleeEvent): void {
    this.onEvent?.(event);
    this.events.push(event);
    if (this.events.length > EVENT_LIMIT) this.events.splice(0, this.events.length - EVENT_LIMIT);
  }
}
