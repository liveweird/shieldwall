import type {
  ArenaObstacle,
  ArcherFocus,
  EnemyContact,
  LivingEntity,
  PositionMeters,
  Tick,
  Wound,
} from '../../contracts/src/index.js';
import { characterReadiness } from './characterCondition.js';
import { disperseVelocity, lowArcVelocity } from './ballistics.js';
import { isIncapacitated } from './combatDamage.js';
import { resolveEquipment } from './equipment.js';
import type { Segment3 } from './meleeGeometry.js';
import type { ArrowLaunch } from './projectiles.js';
import type { VisualFrame } from './perception.js';
import {
  friendlyBlocksArrowLane,
  nominalArrowLane,
  preferredClearArrowTarget,
  rankArrowTargets,
  staticBlocksArrowLane,
} from './rangedLane.js';
import { RANGED_PROFILE } from './rangedProfiles.js';
import type { TerrainModel } from './terrain.js';

const TURN_PER_TICK_RADIANS = Math.PI / 12;
const FULL_TURN = Math.PI * 2;
const COMPARABLE_RANGE_FRACTION = 0.12;
const MAX_COMPARABLE_RANGE_DIFFERENCE_METERS = 4;

interface ShooterState {
  readonly ordinal: number;
  sequence: number;
}

interface KnownArrowLaneWorld {
  readonly terrain?: TerrainModel;
  readonly distributeComparableTargets?: boolean;
  obstaclesForFaction(factionId: string): readonly ArenaObstacle[];
}

function snapshotLanePoses(entities: readonly LivingEntity[]): LivingEntity[] {
  // Both phases can turn shooters and spend stamina. Loadouts and wounds stay fixed.
  return entities.map((entity) => ({
    ...entity,
    positionMeters: { ...entity.positionMeters },
    condition: entity.condition && { ...entity.condition },
    ammunition: entity.ammunition && { ...entity.ammunition },
    weaponState: entity.weaponState && { ...entity.weaponState },
  }));
}

function compareIdentifiers(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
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

function normalizeAngle(angle: number): number {
  return ((((angle + Math.PI) % FULL_TURN) + FULL_TURN) % FULL_TURN) - Math.PI;
}

function horizontalDistance(from: PositionMeters, to: PositionMeters): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

function isConsciousContact(contact: EnemyContact): boolean {
  return contact.meleeState?.phase !== 'incapacitated';
}

const MINIMUM_BOW_WOUND_CONTROL = 0.4;

type RangedCancellationReason =
  | 'shoot-intent-ended'
  | 'melee-requested'
  | 'bow-not-held'
  | 'morale-not-steady'
  | 'routing'
  | 'incapacitated'
  | 'ammunition-unavailable'
  | 'bow-unavailable'
  | 'bow-control-lost'
  | 'target-no-longer-aimable'
  | 'ordered-target-changed'
  | 'facing-not-aligned'
  | 'condition-unavailable'
  | 'release-stamina'
  | 'release-lane-obstructed'
  | 'no-ballistic-arc';

export type RangedDiagnosticEvent = {
  readonly tick: number;
  readonly entityId: string;
  readonly factionId: string;
} & (
  | { readonly kind: 'draw-started' | 'released' }
  | {
      readonly kind: 'cancelled';
      readonly phase: 'drawing' | 'aiming';
      readonly reason: RangedCancellationReason;
    }
);

/** Pure S16 bow preparation, weapon switching, and deterministic arrow release authority. */
export class RangedCombat {
  private readonly shooters = new Map<string, ShooterState>();
  private readonly targets = new Map<string, string>();

  constructor(
    private readonly seed: number,
    private readonly laneWorld?: KnownArrowLaneWorld,
    private readonly requiresSteadyMorale = true,
    private readonly onDiagnostic?: (event: RangedDiagnosticEvent) => void,
  ) {
    if (!Number.isSafeInteger(seed)) throw new RangeError('Ranged seed must be a safe integer.');
  }

  initialize(entities: LivingEntity[]): void {
    this.shooters.clear();
    this.targets.clear();
    const ranged = entities
      .filter((entity) => entity.equipment?.ranged !== undefined)
      .sort((a, b) => compareIdentifiers(a.entityId, b.entityId));
    for (const [ordinal, entity] of ranged.entries()) {
      this.shooters.set(entity.entityId, { ordinal, sequence: 0 });
      entity.weaponState = { mode: 'melee', changedTick: 0 };
      entity.rangedState = isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })
        ? { phase: 'incapacitated', phaseStartedTick: 0 }
        : { phase: 'ready', phaseStartedTick: 0 };
    }
  }

  prepareEquipment(
    tick: number,
    entities: LivingEntity[],
    shootIds: ReadonlySet<string>,
    meleeRequestedIds: ReadonlySet<string>,
  ): void {
    this.validateTick(tick);
    for (const entity of this.sortedShooters(entities)) {
      this.ensureState(entity, tick);
      if (this.cancelForAgencyLoss(tick, entity)) continue;
      this.completeRecovery(tick, entity);

      if (!shootIds.has(entity.entityId) || meleeRequestedIds.has(entity.entityId)) {
        this.cancelAttack(
          tick,
          entity,
          shootIds.has(entity.entityId) ? 'melee-requested' : 'shoot-intent-ended',
        );
      }

      const switching = entity.weaponState;
      if (switching?.mode === 'switching') {
        if (tick < switching.phaseEndsTick) continue;
        entity.weaponState = { mode: switching.to, changedTick: tick };
      }

      const depleted = (entity.ammunition?.arrowsRemaining ?? 0) === 0;
      const desiredMode =
        meleeRequestedIds.has(entity.entityId) || depleted
          ? 'melee'
          : shootIds.has(entity.entityId)
            ? 'bow'
            : undefined;
      if (!desiredMode || entity.weaponState?.mode === desiredMode) continue;
      if (desiredMode === 'bow' && !this.hasUsableBow(entity)) continue;
      if (!this.canBeginSwitch(entity)) continue;
      const from = entity.weaponState?.mode;
      if (from !== 'melee' && from !== 'bow') continue;
      entity.weaponState = {
        mode: 'switching',
        from,
        to: desiredMode,
        phaseStartedTick: tick,
        phaseEndsTick: tick + RANGED_PROFILE.switchTicks,
      };
    }
  }

  resolveDueReleases(
    tick: number,
    entities: LivingEntity[],
    shootIds: ReadonlySet<string>,
    contacts: ReadonlyMap<string, readonly EnemyContact[]>,
    sight?: VisualFrame,
    dispersionScale = 1,
    orderedTargets?: ReadonlyMap<string, string>,
  ): readonly ArrowLaunch[] {
    this.validateTick(tick);
    const launches: ArrowLaunch[] = [];
    const shooters = this.sortedShooters(entities);
    const releasePoses =
      this.laneWorld &&
      shooters.some(
        ({ rangedState }) => rangedState?.phase === 'aiming' && tick >= rangedState.phaseEndsTick,
      )
        ? snapshotLanePoses(entities)
        : undefined;
    for (const entity of shooters) {
      const state = entity.rangedState;
      if (state?.phase !== 'drawing' && state?.phase !== 'aiming') continue;
      const blocker = this.attackBlocker(entity, shootIds);
      if (blocker) {
        this.cancelAttack(tick, entity, blocker);
        continue;
      }
      const target = this.committedTarget(entity, contacts, sight);
      const orderedTarget = orderedTargets?.get(entity.entityId);
      if (!target || (orderedTarget !== undefined && target.entityId !== orderedTarget)) {
        this.cancelAttack(
          tick,
          entity,
          target ? 'ordered-target-changed' : 'target-no-longer-aimable',
        );
        continue;
      }
      this.turnToward(entity, target.positionMeters);
      if (tick < state.phaseEndsTick) continue;
      if (state.phase === 'drawing') {
        entity.rangedState = {
          phase: 'aiming',
          phaseStartedTick: tick,
          phaseEndsTick: tick + RANGED_PROFILE.aimTicks,
        };
        continue;
      }
      if (!this.isFacingAligned(entity, target.positionMeters)) {
        this.cancelAttack(tick, entity, 'facing-not-aligned');
        continue;
      }
      const launch = this.release(tick, entity, target, releasePoses, dispersionScale);
      if (launch) launches.push(launch);
    }
    return launches.sort((a, b) => compareIdentifiers(a.projectileId, b.projectileId));
  }

  afterImpacts(
    tick: number,
    entities: LivingEntity[],
    shootIds: ReadonlySet<string>,
    arrowArmWoundsByArcher?: ReadonlyMap<
      string,
      { priorControl: number; wounds: ReadonlySet<Wound> }
    >,
  ): void {
    this.validateTick(tick);
    for (const entity of this.sortedShooters(entities)) {
      this.ensureState(entity, tick);
      if (this.cancelForAgencyLoss(tick, entity)) continue;
      const blocker = !shootIds.has(entity.entityId)
        ? 'shoot-intent-ended'
        : this.bowReadinessBlocker(entity);
      if (blocker) {
        this.cancelAttack(tick, entity, blocker);
        continue;
      }
      const arrowArmWounds = arrowArmWoundsByArcher?.get(entity.entityId);
      if (
        !arrowArmWounds ||
        arrowArmWounds.priorControl < MINIMUM_BOW_WOUND_CONTROL ||
        this.bowControl(entity) >= MINIMUM_BOW_WOUND_CONTROL
      ) {
        continue;
      }
      const condition = entity.condition!;
      const controlWithoutArrowWounds = characterReadiness(
        entity.equipment!,
        {
          ...condition,
          wounds: condition.wounds.filter((wound) => !arrowArmWounds.wounds.has(wound)),
        },
        entity.ammunition,
      ).bowControl;
      if (
        controlWithoutArrowWounds !== undefined &&
        controlWithoutArrowWounds >= MINIMUM_BOW_WOUND_CONTROL
      ) {
        this.cancelAttack(tick, entity, 'bow-control-lost');
      }
    }
  }

  acquireAttacks(
    tick: number,
    entities: LivingEntity[],
    shootIds: ReadonlySet<string>,
    contacts: ReadonlyMap<string, readonly EnemyContact[]>,
    sight?: VisualFrame,
    orderedTargets?: ReadonlyMap<string, string>,
  ): void {
    this.validateTick(tick);
    const consciousIds = sight
      ? new Set(
          entities
            .filter((entity) => !entity.condition?.incapacitated)
            .map((entity) => entity.entityId),
        )
      : undefined;
    const shooters = this.sortedShooters(entities);
    const drawPoses =
      this.laneWorld &&
      shooters.some(
        ({ entityId, weaponState, rangedState }) =>
          shootIds.has(entityId) &&
          weaponState?.mode === 'bow' &&
          (!rangedState ||
            rangedState.phase === 'ready' ||
            (rangedState.phase === 'recovery' && tick >= rangedState.phaseEndsTick)),
      )
        ? snapshotLanePoses(entities)
        : undefined;
    const commitments = this.laneWorld?.distributeComparableTargets
      ? this.countCommitments(shooters, shootIds)
      : undefined;
    const flexible: {
      archer: LivingEntity;
      first: EnemyContact;
      second: EnemyContact;
      remaining: Generator<EnemyContact, void, number | undefined>;
      commitments: Map<string, number>;
    }[] = [];
    for (const entity of shooters) {
      this.ensureState(entity, tick);
      if (this.cancelForAgencyLoss(tick, entity)) continue;
      this.completeRecovery(tick, entity);
      const phase = entity.rangedState?.phase;
      if (phase === 'drawing' || phase === 'aiming') {
        const blocker = this.attackBlocker(entity, shootIds);
        if (blocker) this.cancelAttack(tick, entity, blocker);
        continue;
      }
      if (!this.canAcquire(entity, shootIds)) continue;
      const orderedTarget = orderedTargets?.get(entity.entityId);
      const friendlyCommitments = commitments?.get(entity.factionId);
      if (friendlyCommitments && drawPoses) {
        const remaining = this.comparableArrowTargets(
          entity,
          contacts,
          sight,
          consciousIds,
          drawPoses,
          friendlyCommitments,
          orderedTarget,
        );
        const first = remaining.next().value;
        if (!first) continue;
        const second = remaining.next().value;
        if (second)
          flexible.push({
            archer: entity,
            first,
            second,
            remaining,
            commitments: friendlyCommitments,
          });
        else this.beginDraw(tick, entity, first, friendlyCommitments);
        continue;
      }
      const target = this.selectTarget(entity, contacts, sight, consciousIds, orderedTarget);
      if (!target) continue;
      if (drawPoses) {
        const lane = nominalArrowLane(entity.positionMeters, target.positionMeters);
        if (friendlyBlocksArrowLane(lane, entity, drawPoses)) continue;
      }
      this.beginDraw(tick, entity, target);
    }

    // Reserve forced shots before assigning archers who can use an equally good alternative.
    for (const { archer, first, second, remaining, commitments: allied } of flexible) {
      let target =
        (allied.get(first.entityId) ?? 0) <= (allied.get(second.entityId) ?? 0) ? first : second;
      let count = allied.get(target.entityId) ?? 0;
      while (count > 0) {
        const candidate = remaining.next(count).value;
        if (!candidate) break;
        target = candidate;
        count = allied.get(candidate.entityId) ?? 0;
      }
      this.beginDraw(tick, archer, target, allied);
    }
  }

  private beginDraw(
    tick: Tick,
    archer: LivingEntity,
    target: EnemyContact,
    commitments?: Map<string, number>,
  ): void {
    const control = this.bowControl(archer);
    const drawTicks = Math.ceil(RANGED_PROFILE.drawTicks / control);
    archer.condition!.stamina = clamp(
      archer.condition!.stamina - RANGED_PROFILE.drawStaminaCost,
      0,
      1,
    );
    archer.rangedState = {
      phase: 'drawing',
      phaseStartedTick: tick,
      phaseEndsTick: tick + drawTicks,
    };
    this.targets.set(archer.entityId, target.entityId);
    this.onDiagnostic?.({
      kind: 'draw-started',
      tick,
      entityId: archer.entityId,
      factionId: archer.factionId,
    });
    if (commitments) commitments.set(target.entityId, (commitments.get(target.entityId) ?? 0) + 1);
    this.turnToward(archer, target.positionMeters);
  }

  observeFocus(
    ownEntities: readonly LivingEntity[],
    visibleTargets: ReadonlySet<string>,
  ): ArcherFocus[] {
    const focus: ArcherFocus[] = [];
    for (const entity of ownEntities) {
      const targetId = this.activeTargetId(entity);
      if (targetId && visibleTargets.has(targetId))
        focus.push({ archerId: entity.entityId, targetId });
    }
    return focus;
  }

  private activeTargetId(entity: LivingEntity): string | undefined {
    const phase = entity.rangedState?.phase;
    return phase === 'drawing' || phase === 'aiming'
      ? this.targets.get(entity.entityId)
      : undefined;
  }

  private countCommitments(
    shooters: readonly LivingEntity[],
    shootIds: ReadonlySet<string>,
  ): ReadonlyMap<string, Map<string, number>> {
    const counts = new Map<string, Map<string, number>>();
    for (const archer of shooters) {
      let friendly = counts.get(archer.factionId);
      if (!friendly) {
        friendly = new Map();
        counts.set(archer.factionId, friendly);
      }
      const targetId = this.activeTargetId(archer);
      if (targetId && !this.attackBlocker(archer, shootIds))
        friendly.set(targetId, (friendly.get(targetId) ?? 0) + 1);
    }
    return counts;
  }

  private *comparableArrowTargets(
    archer: LivingEntity,
    contacts: ReadonlyMap<string, readonly EnemyContact[]>,
    sight: VisualFrame | undefined,
    consciousIds: ReadonlySet<string> | undefined,
    drawPoses: readonly LivingEntity[],
    commitments: ReadonlyMap<string, number>,
    orderedTarget?: string,
  ): Generator<EnemyContact, void, number | undefined> {
    const available =
      sight?.contactsForFaction(archer.factionId) ?? contacts.get(archer.factionId) ?? [];
    let bestObservedTick: Tick | undefined;
    let comparableRange = 0;
    let commitmentLimit: number | undefined;
    for (const { target, distance } of rankArrowTargets(archer.positionMeters, available)) {
      if (orderedTarget !== undefined && target.entityId !== orderedTarget) continue;
      if (
        bestObservedTick !== undefined &&
        (target.observedTick !== bestObservedTick || distance > comparableRange)
      )
        break;
      if (
        (commitmentLimit !== undefined &&
          (commitments.get(target.entityId) ?? 0) >= commitmentLimit) ||
        (consciousIds && !consciousIds.has(target.entityId)) ||
        (sight && !sight.canSeeEntity(archer.entityId, target.entityId)) ||
        this.laneBlocked(
          nominalArrowLane(archer.positionMeters, target.positionMeters),
          archer,
          drawPoses,
        )
      )
        continue;
      if (bestObservedTick === undefined) {
        bestObservedTick = target.observedTick;
        comparableRange =
          distance +
          Math.min(MAX_COMPARABLE_RANGE_DIFFERENCE_METERS, distance * COMPARABLE_RANGE_FRACTION);
      }
      commitmentLimit = yield target;
    }
  }

  private sortedShooters(entities: readonly LivingEntity[]): LivingEntity[] {
    return entities
      .filter((entity) => this.shooters.has(entity.entityId))
      .sort((a, b) => compareIdentifiers(a.entityId, b.entityId));
  }

  private ensureState(entity: LivingEntity, tick: number): void {
    if (!entity.weaponState) entity.weaponState = { mode: 'melee', changedTick: tick };
    if (!entity.rangedState) entity.rangedState = { phase: 'ready', phaseStartedTick: tick };
  }

  private cancelForAgencyLoss(tick: number, entity: LivingEntity): boolean {
    const incapacitated = isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] });
    const routing = entity.moraleState?.status === 'routing';
    if (!incapacitated && !routing) return false;
    this.targets.delete(entity.entityId);
    if (entity.weaponState?.mode === 'switching') {
      entity.weaponState = { mode: entity.weaponState.from, changedTick: tick };
    }
    if (incapacitated) {
      if (entity.rangedState?.phase !== 'incapacitated') {
        this.recordCancellation(tick, entity, 'incapacitated');
        entity.rangedState = { phase: 'incapacitated', phaseStartedTick: tick };
      }
    } else {
      this.cancelAttack(tick, entity, 'routing');
    }
    return true;
  }

  private completeRecovery(tick: number, entity: LivingEntity): void {
    const state = entity.rangedState;
    if (state?.phase === 'recovery' && tick >= state.phaseEndsTick) {
      entity.rangedState = { phase: 'ready', phaseStartedTick: tick };
    }
  }

  private recordCancellation(
    tick: number,
    entity: LivingEntity,
    reason: RangedCancellationReason,
  ): void {
    const phase = entity.rangedState?.phase;
    if (phase === 'drawing' || phase === 'aiming')
      this.onDiagnostic?.({
        kind: 'cancelled',
        tick,
        entityId: entity.entityId,
        factionId: entity.factionId,
        phase,
        reason,
      });
  }

  private cancelAttack(tick: number, entity: LivingEntity, reason: RangedCancellationReason): void {
    const phase = entity.rangedState?.phase;
    if (phase !== 'drawing' && phase !== 'aiming') return;
    this.recordCancellation(tick, entity, reason);
    this.targets.delete(entity.entityId);
    entity.rangedState = {
      phase: 'recovery',
      phaseStartedTick: tick,
      phaseEndsTick: tick + RANGED_PROFILE.recoveryTicks,
      ...(reason === 'bow-control-lost' ? { drawInterrupted: true } : {}),
    };
  }

  private hasUsableBow(entity: LivingEntity): boolean {
    if (!entity.equipment || !entity.ammunition) return false;
    return (
      entity.ammunition.arrowsRemaining > 0 &&
      resolveEquipment(entity.equipment, entity.ammunition)?.ranged !== undefined
    );
  }

  private isSteady(entity: LivingEntity): boolean {
    return !this.requiresSteadyMorale || entity.moraleState?.status === 'steady';
  }

  private canBeginSwitch(entity: LivingEntity): boolean {
    const meleePhase = entity.meleeState?.phase;
    const rangedPhase = entity.rangedState?.phase;
    return (
      meleePhase !== 'wind-up' &&
      meleePhase !== 'recovery' &&
      meleePhase !== 'shield-defense' &&
      meleePhase !== 'weapon-parry' &&
      rangedPhase === 'ready'
    );
  }

  private bowReadinessBlocker(entity: LivingEntity): RangedCancellationReason | undefined {
    if (!this.isSteady(entity)) return 'morale-not-steady';
    if ((entity.ammunition?.arrowsRemaining ?? 0) <= 0) return 'ammunition-unavailable';
    if (!this.hasUsableBow(entity)) return 'bow-unavailable';
  }

  private attackBlocker(
    entity: LivingEntity,
    shootIds: ReadonlySet<string>,
  ): RangedCancellationReason | undefined {
    if (!shootIds.has(entity.entityId)) return 'shoot-intent-ended';
    if (entity.weaponState?.mode !== 'bow') return 'bow-not-held';
    if (entity.condition && isIncapacitated(entity.condition)) return 'incapacitated';
    return this.bowReadinessBlocker(entity);
  }

  private canAcquire(entity: LivingEntity, shootIds: ReadonlySet<string>): boolean {
    return (
      entity.rangedState?.phase === 'ready' &&
      !this.attackBlocker(entity, shootIds) &&
      entity.condition !== undefined &&
      entity.condition.stamina >= RANGED_PROFILE.drawStaminaCost + RANGED_PROFILE.releaseStaminaCost
    );
  }

  private visibleContacts(
    entity: LivingEntity,
    contacts: ReadonlyMap<string, readonly EnemyContact[]>,
    sight?: VisualFrame,
  ): EnemyContact[] {
    const available =
      sight?.contactsForFaction(entity.factionId) ?? contacts.get(entity.factionId) ?? [];
    return available.filter((candidate) => this.isAimableContact(entity, candidate));
  }

  private isAimableContact(entity: LivingEntity, candidate: EnemyContact): boolean {
    const distance = horizontalDistance(entity.positionMeters, candidate.positionMeters);
    return (
      candidate.visibility === 'visible' &&
      isConsciousContact(candidate) &&
      distance >= RANGED_PROFILE.minimumAimRangeMeters &&
      distance <= RANGED_PROFILE.maximumAimRangeMeters
    );
  }

  private selectTarget(
    entity: LivingEntity,
    contacts: ReadonlyMap<string, readonly EnemyContact[]>,
    sight?: VisualFrame,
    consciousIds?: ReadonlySet<string>,
    orderedTarget?: string,
  ): EnemyContact | undefined {
    const world = this.laneWorld;
    if (world) {
      const available =
        sight?.contactsForFaction(entity.factionId) ?? contacts.get(entity.factionId) ?? [];
      return preferredClearArrowTarget(
        entity.positionMeters,
        available,
        (candidate) =>
          (orderedTarget === undefined || candidate.entityId === orderedTarget) &&
          (!consciousIds || consciousIds.has(candidate.entityId)) &&
          (!sight || sight.canSeeEntity(entity.entityId, candidate.entityId)),
        world.obstaclesForFaction(entity.factionId),
        world.terrain,
      );
    }
    return this.visibleContacts(entity, contacts, sight)
      .filter(
        (candidate) =>
          (orderedTarget === undefined || candidate.entityId === orderedTarget) &&
          (!consciousIds || consciousIds.has(candidate.entityId)),
      )
      .sort((a, b) => {
        const recency = b.observedTick - a.observedTick;
        if (recency !== 0) return recency;
        const distance =
          horizontalDistance(entity.positionMeters, a.positionMeters) -
          horizontalDistance(entity.positionMeters, b.positionMeters);
        return Math.abs(distance) > 1e-9 ? distance : compareIdentifiers(a.entityId, b.entityId);
      })
      .find((candidate) => !sight || sight.canSeeEntity(entity.entityId, candidate.entityId));
  }

  private committedTarget(
    entity: LivingEntity,
    contacts: ReadonlyMap<string, readonly EnemyContact[]>,
    sight?: VisualFrame,
  ): EnemyContact | undefined {
    const targetId = this.targets.get(entity.entityId);
    if (!targetId) return undefined;
    if (sight) {
      const target = sight.contactFor(entity.entityId, targetId);
      return target && this.isAimableContact(entity, target) ? target : undefined;
    }
    return this.visibleContacts(entity, contacts, sight)
      .filter((candidate) => candidate.entityId === targetId)
      .sort((a, b) => b.observedTick - a.observedTick)[0];
  }

  private bowControl(entity: LivingEntity): number {
    return clamp(
      characterReadiness(entity.equipment!, entity.condition!, entity.ammunition).bowControl ??
        0.15,
      0.15,
      1,
    );
  }

  private turnToward(entity: LivingEntity, target: PositionMeters): void {
    const desired = Math.atan2(
      target.x - entity.positionMeters.x,
      target.z - entity.positionMeters.z,
    );
    const delta = normalizeAngle(desired - entity.facingRadians);
    entity.facingRadians =
      (entity.facingRadians +
        clamp(delta, -TURN_PER_TICK_RADIANS, TURN_PER_TICK_RADIANS) +
        FULL_TURN) %
      FULL_TURN;
  }

  private isFacingAligned(entity: LivingEntity, target: PositionMeters): boolean {
    const desired = Math.atan2(
      target.x - entity.positionMeters.x,
      target.z - entity.positionMeters.z,
    );
    return (
      Math.abs(normalizeAngle(desired - entity.facingRadians)) <= TURN_PER_TICK_RADIANS + 1e-12
    );
  }

  private laneBlocked(
    lane: Segment3,
    entity: LivingEntity,
    poses: readonly LivingEntity[],
  ): boolean {
    const world = this.laneWorld!;
    return (
      staticBlocksArrowLane(lane, world.obstaclesForFaction(entity.factionId), world.terrain) ||
      friendlyBlocksArrowLane(lane, entity, poses)
    );
  }

  private release(
    tick: number,
    entity: LivingEntity,
    target: EnemyContact,
    releasePoses: readonly LivingEntity[] | undefined,
    dispersionScale: number,
  ): ArrowLaunch | undefined {
    const equipment = resolveEquipment(entity.equipment!, entity.ammunition);
    const ranged = equipment?.ranged;
    const shooter = this.shooters.get(entity.entityId);
    if (
      !ranged ||
      !shooter ||
      !entity.condition ||
      !entity.ammunition ||
      entity.ammunition.arrowsRemaining <= 0 ||
      entity.condition.stamina < RANGED_PROFILE.releaseStaminaCost
    ) {
      const reason = !entity.condition
        ? 'condition-unavailable'
        : !entity.ammunition || entity.ammunition.arrowsRemaining <= 0
          ? 'ammunition-unavailable'
          : !ranged || !shooter
            ? 'bow-unavailable'
            : 'release-stamina';
      this.cancelAttack(tick, entity, reason);
      return undefined;
    }
    const lane = nominalArrowLane(
      entity.positionMeters,
      target.positionMeters,
      entity.facingRadians,
    );
    if (releasePoses && this.laneBlocked(lane, entity, releasePoses)) {
      this.cancelAttack(tick, entity, 'release-lane-obstructed');
      return undefined;
    }
    const { from: origin, to: aim } = lane;
    const baseVelocity = lowArcVelocity(origin, aim, RANGED_PROFILE.launchSpeedMetersPerSecond);
    if (!baseVelocity) {
      this.cancelAttack(tick, entity, 'no-ballistic-arc');
      return undefined;
    }

    const sequence = shooter.sequence + 1;
    const control = this.bowControl(entity);
    const coneAngle =
      randomUnit(this.seed, entity.entityId, sequence, tick, 'dispersion-angle') * FULL_TURN;
    const coneRadius =
      Math.sqrt(randomUnit(this.seed, entity.entityId, sequence, tick, 'dispersion-radius')) *
      (RANGED_PROFILE.baseDispersionRadians / control) *
      dispersionScale;
    const velocity = disperseVelocity(
      baseVelocity,
      Math.cos(coneAngle) * coneRadius,
      Math.sin(coneAngle) * coneRadius,
    );

    shooter.sequence = sequence;
    entity.ammunition.arrowsRemaining -= 1;
    entity.condition.stamina = clamp(
      entity.condition.stamina - RANGED_PROFILE.releaseStaminaCost,
      0,
      1,
    );
    entity.rangedState = {
      phase: 'recovery',
      phaseStartedTick: tick,
      phaseEndsTick: tick + RANGED_PROFILE.recoveryTicks,
    };
    this.targets.delete(entity.entityId);
    this.onDiagnostic?.({
      kind: 'released',
      tick,
      entityId: entity.entityId,
      factionId: entity.factionId,
    });
    return {
      projectileId: `arrow-${shooter.ordinal}-${sequence}`,
      arrowProfileId: ranged.arrow.profileId,
      releasedTick: tick,
      positionMeters: origin,
      velocityMetersPerSecond: velocity,
      shooterId: entity.entityId,
      factionId: entity.factionId,
      sequence,
    };
  }

  private validateTick(tick: number): void {
    if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError('Ranged tick must be valid.');
  }
}
