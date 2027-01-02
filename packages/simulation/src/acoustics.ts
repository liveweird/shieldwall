import type {
  HeardSound,
  LivingEntity,
  MeleeEvent,
  ObservedEnvironment,
  PositionMeters,
  Tick,
} from '../../contracts/src/index.js';
import type { VisibilityGeometry } from './perception.js';

const STEP_BURST_DISTANCE_METERS = 1;
const REFERENCE_SOUND_RANGE_METERS = 18;
const OBSTRUCTED_RANGE_FACTOR = 0.72;
const SIDE_RANGE_FACTOR = 0.92;
const REAR_RANGE_FACTOR = 0.84;
/** Five seconds keeps reports observable at 4x without turning them into durable contacts. */
const HEARD_SOUND_LIFETIME_TICKS = 150;
/** At most one report per class and listener/source pair per second. */
const PAIR_COOLDOWN_TICKS = 30;
const MAX_HEARD_SOUNDS_PER_FACTION = 16;
const EAR_HEIGHT_METERS = 1.62;
const FOOTSTEP_HEIGHT_METERS = 0.12;

export interface FootstepListenerPose {
  readonly positionMeters: PositionMeters;
  readonly facingRadians: number;
}

function horizontalDistance(left: PositionMeters, right: PositionMeters): number {
  return Math.hypot(right.x - left.x, right.z - left.z);
}

function isConscious(entity: LivingEntity): boolean {
  return entity.speciesId === 'human' && entity.condition?.incapacitated !== true;
}

function bearingSector(from: PositionMeters, to: PositionMeters): number {
  const radians = Math.atan2(to.x - from.x, to.z - from.z);
  return (Math.floor((radians + Math.PI / 8 + Math.PI * 2) / (Math.PI / 4)) + 8) % 8;
}

function facingFactor(listener: FootstepListenerPose, source: PositionMeters): number {
  const dx = source.x - listener.positionMeters.x;
  const dz = source.z - listener.positionMeters.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= 1e-12) return 1;
  const alignment =
    (Math.sin(listener.facingRadians) * dx + Math.cos(listener.facingRadians) * dz) / distance;
  if (alignment >= -0.25) return alignment >= 0.25 ? 1 : SIDE_RANGE_FACTOR;
  return REAR_RANGE_FACTOR;
}

/** Exact authoritative audibility test for one reference footstep at an observed ground pose. */
export function canHearReferenceFootstep(
  listener: FootstepListenerPose,
  sourcePositionMeters: PositionMeters,
  environment: ObservedEnvironment,
  geometry: VisibilityGeometry,
): boolean {
  return canHearSound(
    listener,
    sourcePositionMeters,
    environment,
    geometry,
    FOOTSTEP_HEIGHT_METERS,
  );
}

/** Audibility of a clash at the position of its physical contact. */
export function canHearMeleeClash(
  listener: FootstepListenerPose,
  contactPositionMeters: PositionMeters,
  environment: ObservedEnvironment,
  geometry: VisibilityGeometry,
): boolean {
  return canHearSound(listener, contactPositionMeters, environment, geometry);
}

function canHearSound(
  listener: FootstepListenerPose,
  sourcePositionMeters: PositionMeters,
  environment: ObservedEnvironment,
  geometry: VisibilityGeometry,
  footstepHeight?: number,
): boolean {
  const horizontal = horizontalDistance(listener.positionMeters, sourcePositionMeters);
  if (horizontal <= 1e-12) return false;
  const earHeight = listener.positionMeters.y + EAR_HEIGHT_METERS;
  // Keep the original planar footstep range for legacy play and its reference estimate.
  const distance =
    footstepHeight === undefined
      ? Math.hypot(horizontal, sourcePositionMeters.y - earHeight)
      : horizontal;
  const unobstructedRange =
    REFERENCE_SOUND_RANGE_METERS *
    weatherFactor(environment) *
    facingFactor(listener, sourcePositionMeters);
  if (distance > unobstructedRange) return false;
  const blocked = geometry.blocksVision(
    {
      ...listener.positionMeters,
      y: earHeight,
    },
    { ...sourcePositionMeters, y: sourcePositionMeters.y + (footstepHeight ?? 0) },
  );
  return distance <= unobstructedRange * (blocked ? OBSTRUCTED_RANGE_FACTOR : 1);
}

function weatherFactor(environment: ObservedEnvironment): number {
  const rain = Math.min(1, environment.forcing.rainMillimetersPerHour / 32);
  const wind = Math.min(
    1,
    Math.hypot(
      environment.forcing.windMetersPerSecond.x,
      environment.forcing.windMetersPerSecond.z,
    ) / 18,
  );
  return Math.max(0.35, 1 - rain * 0.35 - wind * 0.12);
}

function compareEntities(left: LivingEntity, right: LivingEntity): number {
  return left.entityId < right.entityId ? -1 : left.entityId > right.entityId ? 1 : 0;
}

/** Deterministic, observation-safe memory for coarse sounds heard by each faction. */
export class AcousticSystem {
  private readonly accumulatedDistance = new Map<string, number>();
  private readonly heardByFaction = new Map<string, HeardSound[]>();
  private readonly nextHeardSequenceByFaction = new Map<string, number>();
  private readonly pairLastHeardTick = new Map<string, Tick>();

  constructor(private readonly geometry: VisibilityGeometry) {}

  advance(
    tick: Tick,
    entities: readonly LivingEntity[],
    startPositions: ReadonlyMap<string, PositionMeters>,
    environment: ObservedEnvironment,
  ): void {
    for (const [factionId, sounds] of this.heardByFaction) {
      const retained = sounds.filter(({ expiresTick }) => expiresTick > tick);
      if (retained.length) this.heardByFaction.set(factionId, retained);
      else this.heardByFaction.delete(factionId);
    }

    const emitters: LivingEntity[] = [];
    for (const entity of [...entities].sort(compareEntities)) {
      const start = startPositions.get(entity.entityId);
      if (!start || !isConscious(entity)) {
        this.accumulatedDistance.delete(entity.entityId);
        continue;
      }
      const accumulated =
        (this.accumulatedDistance.get(entity.entityId) ?? 0) +
        horizontalDistance(start, entity.positionMeters);
      if (accumulated + 1e-12 < STEP_BURST_DISTANCE_METERS) {
        this.accumulatedDistance.set(entity.entityId, accumulated);
        continue;
      }
      this.accumulatedDistance.set(entity.entityId, accumulated % STEP_BURST_DISTANCE_METERS);
      emitters.push(entity);
    }
    if (!emitters.length) return;

    const heardKeys = new Set<string>();
    for (const listener of [...entities].sort(compareEntities)) {
      if (!isConscious(listener)) continue;
      for (const emitter of emitters) {
        if (emitter.entityId === listener.entityId) continue;
        if (!canHearReferenceFootstep(listener, emitter.positionMeters, environment, this.geometry))
          continue;
        this.recordSound(
          tick,
          listener,
          'footsteps',
          emitter.entityId,
          emitter.positionMeters,
          heardKeys,
        );
      }
    }
  }

  recordMeleeClashes(
    tick: Tick,
    entities: readonly LivingEntity[],
    events: readonly MeleeEvent[],
    environment: ObservedEnvironment,
  ): void {
    const clashes = events.filter(
      (event): event is MeleeEvent & { contactPositionMeters: PositionMeters } =>
        event.tick === tick &&
        event.contactPositionMeters !== undefined &&
        (event.result === 'shield-block' ||
          event.result === 'shield-deflect' ||
          event.result === 'weapon-parry'),
    );
    if (!clashes.length) return;

    const heardKeys = new Set<string>();
    for (const listener of [...entities].sort(compareEntities)) {
      if (!isConscious(listener)) continue;
      for (const { attackerId, targetId, contactPositionMeters } of clashes) {
        if (listener.entityId === attackerId || listener.entityId === targetId) continue;
        if (!canHearMeleeClash(listener, contactPositionMeters, environment, this.geometry))
          continue;
        const sourceKey = [attackerId, targetId].sort().join('\u0000');
        this.recordSound(
          tick,
          listener,
          'melee-clash',
          sourceKey,
          contactPositionMeters,
          heardKeys,
        );
      }
    }
  }

  private recordSound(
    tick: Tick,
    listener: LivingEntity,
    soundClass: HeardSound['soundClass'],
    sourceKey: string,
    sourcePositionMeters: PositionMeters,
    heardKeys: Set<string>,
  ): void {
    const pairKey = `${soundClass}\u0000${listener.entityId}\u0000${sourceKey}`;
    const lastHeardTick = this.pairLastHeardTick.get(pairKey);
    if (lastHeardTick !== undefined && tick - lastHeardTick < PAIR_COOLDOWN_TICKS) return;
    this.pairLastHeardTick.set(pairKey, tick);
    const sector = bearingSector(listener.positionMeters, sourcePositionMeters);
    const key = `${listener.factionId}\u0000${listener.entityId}\u0000${sector}`;
    if (heardKeys.has(key)) return;
    heardKeys.add(key);
    const nextSequence = this.nextHeardSequenceByFaction.get(listener.factionId) ?? 0;
    const sound: HeardSound = {
      heardId: `${soundClass}-${tick}-${nextSequence}`,
      soundClass,
      observedTick: tick,
      expiresTick: tick + HEARD_SOUND_LIFETIME_TICKS,
      listenerEntityId: listener.entityId,
      listenerPositionMeters: { ...listener.positionMeters },
      bearingSector: sector,
    };
    this.nextHeardSequenceByFaction.set(listener.factionId, nextSequence + 1);
    const existing = this.heardByFaction.get(listener.factionId) ?? [];
    const refreshed = existing.filter(
      (earlier) =>
        earlier.soundClass !== soundClass ||
        earlier.listenerEntityId !== listener.entityId ||
        earlier.bearingSector !== sector,
    );
    refreshed.push(sound);
    if (refreshed.length > MAX_HEARD_SOUNDS_PER_FACTION)
      refreshed.splice(0, refreshed.length - MAX_HEARD_SOUNDS_PER_FACTION);
    this.heardByFaction.set(listener.factionId, refreshed);
  }

  soundsForFaction(factionId: string): readonly HeardSound[] {
    return this.heardByFaction.get(factionId) ?? [];
  }
}
