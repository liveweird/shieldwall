import type {
  ArenaObstacle,
  CharacterCondition,
  LivingEntity,
  MeleeEvent,
  PositionMeters,
  Scenario,
  Wound,
  WoundRegion,
} from '../../contracts/src/index.js';
import { characterReadiness } from './characterCondition.js';
import { resolveEquipment } from './equipment.js';
import {
  bodyAimPoint,
  bodyWithinReach,
  clipSegmentToLength,
  fallenBodyContact,
  firstBodyContact,
  handPosition,
  horizontalDistance,
  obstacleContact,
  shieldContact,
  signedFacingDelta,
  type GeometryContact,
  type Segment3,
} from './meleeGeometry.js';
import { meleeProfile } from './meleeProfiles.js';

const EVENT_LIMIT = 64;
const WOUND_LIMIT = 256;
const TURN_PER_WIND_UP_RADIANS = Math.PI / 12;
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

interface PlannedImpact {
  readonly attackerId: string;
  readonly targetId: string;
  readonly event: MeleeEvent;
  readonly wound?: Wound;
}

interface ContactCandidate extends GeometryContact {
  readonly kind: 'obstacle' | 'corpse' | 'shield' | 'body';
  readonly entity?: LivingEntity;
  readonly region?: WoundRegion;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function compareIdentifiers(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** S12 incapacity is explicit and latched; older conditions remain valid and active. */
export function isIncapacitated(condition: CharacterCondition): boolean {
  return condition.incapacitated === true;
}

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

function bleedingRate(condition: CharacterCondition): number {
  let rate = 0;
  for (const wound of condition.wounds) {
    if (wound.kind === 'cut') rate += wound.severity * 0.00009;
    if (wound.kind === 'puncture') rate += wound.severity * 0.000065;
  }
  return rate;
}

function traumaIncapacitating(condition: CharacterCondition): boolean {
  let systemic = 0;
  let head = 0;
  let torso = 0;
  for (const wound of condition.wounds) {
    systemic += wound.severity;
    if (wound.region === 'head') head += wound.severity;
    if (wound.region === 'torso') torso += wound.severity;
  }
  return (
    head >= 0.72 || torso >= 0.9 || systemic >= 1.8 || (condition.bloodLossFraction ?? 0) >= 0.42
  );
}

function uniqueWoundId(
  existing: ReadonlySet<string>,
  seed: number,
  attackerId: string,
  targetId: string,
  tick: number,
  sequence: number,
): string {
  const stem = `melee-${hash32(`${seed}|${attackerId}|${targetId}|${tick}|${sequence}`).toString(36)}`;
  if (!existing.has(stem)) return stem;
  for (let collision = 1; collision < 1_000_000; collision += 1) {
    const candidate = `${stem}-${collision.toString(36)}`;
    if (!existing.has(candidate)) return candidate;
  }
  throw new RangeError('Unable to allocate a unique melee wound identifier.');
}

function shieldCoverage(entity: LivingEntity): number {
  if (!entity.equipment || !entity.condition) return 0;
  const readiness = characterReadiness(entity.equipment, entity.condition);
  const equipment = resolveEquipment(entity.equipment)!;
  return (
    (equipment.shield.diameterMeters / 2) * clamp(0.55 + readiness.shieldControl * 0.45, 0.55, 1)
  );
}

/** Deterministic authoritative S12 melee state machine. Movement and group ownership stay external. */
export class MeleeCombat {
  private readonly pending = new Map<string, PendingAttack>();
  private readonly attackSequences = new Map<string, number>();
  private readonly lastConditionTick = new Map<string, number>();
  private readonly events: MeleeEvent[] = [];

  constructor(private readonly seed: number) {
    if (!Number.isSafeInteger(seed)) throw new RangeError('Melee seed must be a safe integer.');
  }

  initialize(entities: LivingEntity[]): void {
    this.pending.clear();
    this.attackSequences.clear();
    this.lastConditionTick.clear();
    this.events.length = 0;
    for (const entity of entities) {
      this.attackSequences.set(entity.entityId, 0);
      this.lastConditionTick.set(entity.entityId, 0);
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
  ): readonly string[] {
    if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError('Melee tick must be valid.');
    const sorted = [...entities].sort((a, b) => compareIdentifiers(a.entityId, b.entityId));
    const byId = new Map(sorted.map((entity) => [entity.entityId, entity] as const));
    const newlyIncapacitated = new Set<string>();

    this.advanceBleeding(tick, sorted, newlyIncapacitated);

    for (const entity of sorted) {
      if (!entity.meleeState) {
        entity.meleeState = { phase: 'ready', phaseStartedTick: tick };
      }
      if (isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })) {
        if (entity.meleeState.phase !== 'incapacitated') {
          entity.meleeState = { phase: 'incapacitated', phaseStartedTick: tick };
        }
        this.pending.delete(entity.entityId);
        continue;
      }
      const state = entity.meleeState;
      if (state.phase === 'wind-up' && !engagingIds.has(entity.entityId)) {
        this.cancelWindUp(entity, tick);
        continue;
      }
      if (state.phase === 'recovery' && tick >= state.phaseEndsTick) {
        entity.meleeState = { phase: 'ready', phaseStartedTick: tick };
      }
    }

    const impacts = sorted
      .filter((entity) => {
        const state = entity.meleeState;
        return state?.phase === 'wind-up' && tick >= state.phaseEndsTick;
      })
      .map((entity) => this.planImpact(tick, entity, sorted, obstacles))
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
      }
      this.pending.delete(impact.attackerId);
      this.pushEvent(impact.event);
    }

    const woundsByTarget = new Map<string, PlannedImpact[]>();
    for (const impact of impacts) {
      if (!impact.wound) continue;
      const wounds = woundsByTarget.get(impact.targetId) ?? [];
      wounds.push(impact);
      woundsByTarget.set(impact.targetId, wounds);
    }
    for (const [targetId, targetImpacts] of [...woundsByTarget].sort(([a], [b]) =>
      compareIdentifiers(a, b),
    )) {
      const target = byId.get(targetId);
      if (!target?.condition || isIncapacitated(target.condition)) continue;
      if (target.condition.wounds.length + targetImpacts.length > WOUND_LIMIT) {
        throw new RangeError(`Melee wounds for ${targetId} exceed the authoritative limit.`);
      }
      const ids = new Set(target.condition.wounds.map(({ woundId }) => woundId));
      for (const impact of targetImpacts) {
        const source = impact.wound!;
        const pendingSequence = Number(source.woundId);
        const woundId = uniqueWoundId(
          ids,
          this.seed,
          impact.attackerId,
          targetId,
          tick,
          pendingSequence,
        );
        ids.add(woundId);
        target.condition.wounds.push({ ...source, woundId });
      }
      if (traumaIncapacitating(target.condition)) {
        this.incapacitate(target, tick, newlyIncapacitated);
      }
    }

    const incapacitatedIds = [...newlyIncapacitated].sort();
    const reconciledEngagingIds =
      incapacitatedIds.length && reconcileEngagements
        ? reconcileEngagements(incapacitatedIds)
        : engagingIds;
    const currentEngagingIds = afterImpacts?.(incapacitatedIds) ?? reconciledEngagingIds;
    if (currentEngagingIds !== engagingIds) {
      for (const entity of sorted) {
        if (!currentEngagingIds.has(entity.entityId)) this.cancelWindUp(entity, tick);
      }
    }

    if (contactPolicy === 'all-visible-sandbox') {
      for (const entity of sorted) {
        if (
          entity.meleeState?.phase === 'ready' &&
          currentEngagingIds.has(entity.entityId) &&
          !isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })
        ) {
          this.beginAttack(tick, entity, sorted);
        }
      }
    }

    return incapacitatedIds;
  }

  private cancelWindUp(entity: LivingEntity, tick: number): void {
    const state = entity.meleeState;
    if (state?.phase !== 'wind-up') return;
    const pending = this.pending.get(entity.entityId);
    entity.meleeState = {
      phase: 'recovery',
      phaseStartedTick: tick,
      phaseEndsTick: pending?.recoveryEndsTick ?? state.phaseEndsTick,
    };
    this.pending.delete(entity.entityId);
  }

  recentEvents(): readonly MeleeEvent[] {
    return this.events;
  }

  private advanceBleeding(
    tick: number,
    entities: readonly LivingEntity[],
    newlyIncapacitated: Set<string>,
  ): void {
    for (const entity of entities) {
      const condition = entity.condition;
      if (!condition || isIncapacitated(condition)) continue;
      const previousTick = this.lastConditionTick.get(entity.entityId) ?? tick;
      if (tick <= previousTick) continue;
      condition.bloodLossFraction = clamp(
        (condition.bloodLossFraction ?? 0) + bleedingRate(condition) * (tick - previousTick),
        0,
        1,
      );
      this.lastConditionTick.set(entity.entityId, tick);
      if (traumaIncapacitating(condition)) this.incapacitate(entity, tick, newlyIncapacitated);
    }
  }

  private incapacitate(entity: LivingEntity, tick: number, newly: Set<string>): void {
    if (!entity.condition || entity.condition.incapacitated) return;
    entity.condition.incapacitated = true;
    entity.meleeState = { phase: 'incapacitated', phaseStartedTick: tick };
    this.pending.delete(entity.entityId);
    newly.add(entity.entityId);
  }

  private beginAttack(
    tick: number,
    attacker: LivingEntity,
    entities: readonly LivingEntity[],
  ): void {
    if (!attacker.equipment || !attacker.condition) return;
    const equipment = resolveEquipment(attacker.equipment);
    if (!equipment) return;
    const profile = meleeProfile(equipment.weapon);
    if (attacker.condition.stamina < profile.staminaCost) return;
    const hand = handPosition(attacker, profile.handLateralOffsetMeters);
    const shieldBraced = attacker.shieldBraced === true;
    const acquisitionHalfArc = shieldBraced
      ? profile.strikeHalfArcRadians
      : profile.acquisitionHalfArcRadians;
    const target = entities
      .filter(
        (candidate) =>
          candidate.entityId !== attacker.entityId &&
          candidate.factionId !== attacker.factionId &&
          !isIncapacitated(candidate.condition ?? { stamina: 1, wounds: [] }) &&
          bodyWithinReach(hand, candidate, equipment.weapon.reachMeters) &&
          Math.abs(signedFacingDelta(attacker, candidate.positionMeters)) <= acquisitionHalfArc,
      )
      .sort((a, b) => {
        const distance =
          horizontalDistance(attacker.positionMeters, a.positionMeters) -
          horizontalDistance(attacker.positionMeters, b.positionMeters);
        return Math.abs(distance) > 1e-9 ? distance : compareIdentifiers(a.entityId, b.entityId);
      })[0];
    if (!target) return;

    const delta = signedFacingDelta(attacker, target.positionMeters);
    if (!shieldBraced && Math.abs(delta) > profile.strikeHalfArcRadians) {
      rotateToward(attacker, delta);
    }
    if (
      Math.abs(signedFacingDelta(attacker, target.positionMeters)) > profile.strikeHalfArcRadians
    ) {
      return;
    }

    const sequence = (this.attackSequences.get(attacker.entityId) ?? 0) + 1;
    this.attackSequences.set(attacker.entityId, sequence);
    const region =
      REGIONS[
        Math.floor(
          randomUnit(this.seed, attacker.entityId, tick, sequence, 'region') * REGIONS.length,
        )
      ];
    const baseAim = bodyAimPoint(target, region);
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
    const impactTick = tick + profile.windUpTicks + timingPenalty;
    attacker.condition.stamina = clamp(attacker.condition.stamina - profile.staminaCost, 0, 1);
    attacker.meleeState = { phase: 'wind-up', phaseStartedTick: tick, phaseEndsTick: impactTick };
    this.pending.set(attacker.entityId, {
      attackerId: attacker.entityId,
      targetId: target.entityId,
      sequence,
      impactTick,
      recoveryEndsTick: impactTick + profile.recoveryTicks + timingPenalty,
      aimPoint: {
        x: baseAim.x + Math.cos(dispersionAngle) * dispersionRadius,
        y: baseAim.y + vertical,
        z: baseAim.z + Math.sin(dispersionAngle) * dispersionRadius,
      },
    });
  }

  private planImpact(
    tick: number,
    attacker: LivingEntity,
    entities: readonly LivingEntity[],
    obstacles: readonly ArenaObstacle[],
  ): PlannedImpact | undefined {
    const pending = this.pending.get(attacker.entityId);
    if (!pending || pending.impactTick > tick || !attacker.equipment || !attacker.condition) {
      return undefined;
    }
    const equipment = resolveEquipment(attacker.equipment);
    if (!equipment) return undefined;
    const profile = meleeProfile(equipment.weapon);
    const committedTarget = entities.find(({ entityId }) => entityId === pending.targetId);
    if (
      !committedTarget ||
      Math.abs(signedFacingDelta(attacker, committedTarget.positionMeters)) >
        profile.strikeHalfArcRadians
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
    const candidates: ContactCandidate[] = [];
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
      const coverage = shieldCoverage(entity);
      const shield = coverage > 0 ? shieldContact(segment, entity, coverage) : undefined;
      if (shield) candidates.push({ ...shield, kind: 'shield', entity });
      const body = firstBodyContact(segment, entity);
      if (body) candidates.push({ ...body, kind: 'body', entity, region: body.region });
    }
    candidates.sort((a, b) => {
      const distance = a.distanceFraction - b.distanceFraction;
      if (Math.abs(distance) > 1e-8) return distance;
      const priority = { obstacle: 0, corpse: 1, shield: 2, body: 3 } as const;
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
      first.entity?.factionId === attacker.factionId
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
    const contactTarget = first.entity!;
    if (first.kind === 'shield') {
      return {
        attackerId: attacker.entityId,
        targetId: contactTarget.entityId,
        event: {
          tick,
          attackerId: attacker.entityId,
          targetId: contactTarget.entityId,
          result: 'shield-block',
          contactPositionMeters: first.position,
        },
      };
    }
    const control = characterReadiness(attacker.equipment, attacker.condition).weaponControl;
    const severity = clamp(
      profile.severityMinimum +
        profile.severityRange *
          randomUnit(this.seed, attacker.entityId, pending.sequence, tick, 'severity') *
          (0.65 + control * 0.35),
      0.1,
      1,
    );
    return {
      attackerId: attacker.entityId,
      targetId: contactTarget.entityId,
      event: {
        tick,
        attackerId: attacker.entityId,
        targetId: contactTarget.entityId,
        result: 'hit',
        region: first.region,
        contactPositionMeters: first.position,
      },
      wound: {
        woundId: String(pending.sequence),
        region: first.region!,
        kind: profile.woundKind,
        severity,
      },
    };
  }

  private pushEvent(event: MeleeEvent): void {
    this.events.push(event);
    if (this.events.length > EVENT_LIMIT) this.events.splice(0, this.events.length - EVENT_LIMIT);
  }
}
