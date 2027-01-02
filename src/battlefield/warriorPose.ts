import type {
  MeleeState,
  MeleeWeaponProfile,
  PositionMeters,
  RangedState,
  WeaponState,
} from '../../packages/contracts/src/index.js';
import { TICK_HZ } from '../../packages/contracts/src/index.js';
import { defenseBearingOffset } from '../../packages/simulation/src/activeDefense.js';

export type WarriorClip =
  | 'Idle'
  | 'March'
  | 'Melee'
  | 'Thrust'
  | 'Bow'
  | 'Guard'
  | 'GuardMarch'
  | 'GuardMelee'
  | 'GuardThrust'
  | 'Hit'
  | 'Block'
  | 'Fall';

export interface WarriorPose {
  clip: WarriorClip;
  progress: number;
  fallPitchRadians: number;
  heightMeters: number;
  defenseYawRadians?: number;
}

export interface WarriorPoseInput {
  tick: number;
  positionMeters: PositionMeters;
  facingRadians?: number;
  meleeState?: MeleeState;
  weaponState?: WeaponState;
  weaponKind?: MeleeWeaponProfile['kind'];
  rangedState?: RangedState;
  shieldBraced?: boolean;
  incapacitated?: boolean;
  settled?: boolean;
  reaction?: { tick: number; kind: 'hit' | 'block' };
  preserveMeleeMotion?: boolean;
  observedStrikeTick?: number;
  observedArrowReleaseTick?: number;
  mounted?: boolean;
  ridingHorse?: boolean;
  mountedBobMeters?: number;
}

export interface WarriorPoseState {
  pose: WarriorPose;
  lastTick?: number;
  lastPositionMeters?: PositionMeters;
  accumulatedDistanceMeters: number;
  fallStartedTick?: number;
  meleeContactSampleTick?: number;
}

const STILL_DISTANCE_METERS = 0.008;
const MARCH_STRIDE_METERS = 1;
const GUARDED_STRIDE_METERS = 0.58;
const REACTION_TICKS = 8;
const FALL_TICKS = 16;
const FALL_LANDING_HEIGHT_METERS = 0.2;
const IDLE_CYCLE_TICKS = 2.4 * TICK_HZ;

const idlePose = (): WarriorPose => ({
  clip: 'Idle',
  progress: 0,
  fallPitchRadians: 0,
  heightMeters: 0,
});

export function initialWarriorPoseState(): WarriorPoseState {
  return {
    pose: idlePose(),
    accumulatedDistanceMeters: 0,
  };
}

export function poseTransitionTick(state: WarriorPoseState, input: WarriorPoseInput): number {
  if (state.pose.clip === 'Hit' || state.pose.clip === 'Block')
    return input.reaction?.tick ?? input.tick;
  if (state.pose.clip === 'Fall') return state.fallStartedTick ?? input.tick;
  return input.tick;
}

export function showingMeleeContact(previous: WarriorPoseState, input: WarriorPoseInput): boolean {
  const recovery = input.meleeState;
  if (recovery?.phase !== 'recovery' || recovery.attackInterrupted) return false;
  const strikeTick = recovery.strikeResolved ? recovery.phaseStartedTick : input.observedStrikeTick;
  return (
    strikeTick === recovery.phaseStartedTick &&
    strikeTick <= input.tick &&
    ((previous.lastTick ?? -1) < strikeTick ||
      (recovery.strikeResolved === true && previous.meleeContactSampleTick === input.tick))
  );
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function intervalProgress(tick: number, startedTick: number, endsTick: number): number {
  return clamp01((tick - startedTick) / Math.max(1, endsTick - startedTick));
}

function smoothstep(progress: number): number {
  const clamped = clamp01(progress);
  return clamped * clamped * (3 - 2 * clamped);
}

function horizontalDistance(from: PositionMeters, to: PositionMeters): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

function pose(clip: WarriorClip, progress: number): WarriorPose {
  return {
    clip,
    progress: clamp01(progress),
    fallPitchRadians: 0,
    heightMeters: 0,
  };
}

function meleePose(state: Extract<MeleeState, { phase: 'wind-up' | 'recovery' }>, tick: number) {
  const progress = intervalProgress(tick, state.phaseStartedTick, state.phaseEndsTick);
  return state.phase === 'wind-up' ? progress * 0.65 : 0.65 + progress * (1 - 0.65);
}

function bowPose(
  state: Extract<RangedState, { phase: 'drawing' | 'aiming' | 'recovery' }>,
  tick: number,
) {
  const progress = intervalProgress(tick, state.phaseStartedTick, state.phaseEndsTick);
  if (state.phase === 'drawing') return progress * 0.45;
  if (state.phase === 'aiming') return 0.45 + progress * (0.72 - 0.45);
  return 0.72 + progress * (1 - 0.72);
}

/** Reduces one authoritative observation to a render-only pose without using wall time. */
export function updateWarriorPose(
  previous: WarriorPoseState,
  input: WarriorPoseInput,
): WarriorPoseState {
  if (
    previous.lastTick === input.tick &&
    !(input.settled && previous.pose.clip === 'Fall' && previous.pose.progress < 1)
  )
    return previous;

  const positionMeters = { ...input.positionMeters };
  if (previous.lastTick !== undefined && input.tick < previous.lastTick) {
    return {
      pose: input.shieldBraced ? pose('Guard', 0) : idlePose(),
      lastTick: input.tick,
      lastPositionMeters: positionMeters,
      accumulatedDistanceMeters: previous.accumulatedDistanceMeters,
    };
  }

  const distanceMeters = previous.lastPositionMeters
    ? horizontalDistance(previous.lastPositionMeters, positionMeters)
    : 0;
  const moved = distanceMeters >= STILL_DISTANCE_METERS;
  const accumulatedDistanceMeters =
    previous.accumulatedDistanceMeters + (moved ? distanceMeters : 0);
  const incapacitated =
    input.incapacitated === true ||
    input.meleeState?.phase === 'incapacitated' ||
    input.rangedState?.phase === 'incapacitated';
  const observedFallTick =
    input.meleeState?.phase === 'incapacitated'
      ? input.meleeState.phaseStartedTick
      : input.rangedState?.phase === 'incapacitated'
        ? input.rangedState.phaseStartedTick
        : input.tick;
  const fallStartedTick = incapacitated
    ? (previous.fallStartedTick ?? observedFallTick)
    : undefined;

  const showingContact = showingMeleeContact(previous, input);
  let nextPose: WarriorPose;
  if (fallStartedTick !== undefined) {
    const progress = input.settled ? 1 : clamp01((input.tick - fallStartedTick) / FALL_TICKS);
    const settled = smoothstep(progress);
    nextPose = {
      clip: 'Fall',
      progress,
      fallPitchRadians: (-Math.PI / 2) * settled,
      heightMeters: FALL_LANDING_HEIGHT_METERS * settled,
    };
  } else {
    const state = input.meleeState;
    const defense =
      state?.phase === 'shield-defense' || state?.phase === 'weapon-parry' ? state : undefined;
    const melee =
      state?.phase === 'wind-up' || (state?.phase === 'recovery' && !state.attackInterrupted)
        ? state
        : undefined;
    const ranged =
      input.weaponState?.mode === 'bow' &&
      (input.rangedState?.phase === 'drawing' ||
        input.rangedState?.phase === 'aiming' ||
        (input.rangedState?.phase === 'recovery' && !input.rangedState.drawInterrupted))
        ? input.rangedState
        : undefined;
    const reactionAge = input.reaction ? input.tick - input.reaction.tick : -1;
    const recentReaction = reactionAge >= 0 && reactionAge <= REACTION_TICKS;

    const showingArrowRelease =
      ranged?.phase === 'recovery' &&
      input.observedArrowReleaseTick === ranged.phaseStartedTick &&
      input.reaction?.tick === ranged.phaseStartedTick &&
      (previous.lastTick ?? -1) < ranged.phaseStartedTick &&
      ranged.phaseStartedTick <= input.tick;
    const preserveAttackPose =
      (input.preserveMeleeMotion && melee?.phase === 'wind-up') ||
      showingContact ||
      showingArrowRelease;
    if (
      recentReaction &&
      !preserveAttackPose &&
      (input.reaction?.kind === 'hit' ||
        (!defense && !melee && !ranged && input.reaction?.kind === 'block'))
    ) {
      nextPose = pose(
        input.reaction.kind === 'hit' ? 'Hit' : 'Block',
        reactionAge / REACTION_TICKS,
      );
    } else if (ranged) {
      nextPose = pose('Bow', bowPose(ranged, input.tick));
    } else if (defense) {
      const holding =
        input.tick >= defense.contactStartTick && input.tick <= defense.contactEndTick;
      const readyProgress = clamp01(
        (input.tick - defense.phaseStartedTick) /
          Math.max(1, defense.contactStartTick - defense.phaseStartedTick),
      );
      const recoveryProgress = clamp01(
        (input.tick - defense.contactEndTick) /
          Math.max(1, defense.phaseEndsTick - defense.contactEndTick),
      );
      const progress = holding
        ? 0.48
        : recoveryProgress > 0
          ? 0.48 + 0.52 * recoveryProgress
          : readyProgress * 0.48;
      const bearingWeight = holding
        ? 1
        : recoveryProgress > 0
          ? 1 - recoveryProgress
          : readyProgress;
      nextPose = {
        ...pose(defense.phase === 'shield-defense' ? 'Block' : 'Melee', progress),
        defenseYawRadians: defenseBearingOffset(defense, input.facingRadians ?? 0) * bearingWeight,
      };
    } else if (melee) {
      const clip =
        input.weaponKind === 'spear' || input.weaponKind === 'dagger'
          ? input.shieldBraced
            ? 'GuardThrust'
            : 'Thrust'
          : input.shieldBraced
            ? 'GuardMelee'
            : 'Melee';
      nextPose = pose(clip, meleePose(melee, input.tick));
    } else if (moved) {
      const strideMeters = input.shieldBraced ? GUARDED_STRIDE_METERS : MARCH_STRIDE_METERS;
      nextPose = pose(
        input.shieldBraced || input.mounted ? 'GuardMarch' : 'March',
        (accumulatedDistanceMeters % strideMeters) / strideMeters,
      );
    } else {
      nextPose =
        input.shieldBraced || input.mounted
          ? pose('Guard', 0)
          : pose('Idle', (input.tick % IDLE_CYCLE_TICKS) / IDLE_CYCLE_TICKS);
    }
  }

  return {
    pose: nextPose,
    lastTick: input.tick,
    lastPositionMeters: positionMeters,
    accumulatedDistanceMeters,
    ...(showingContact && input.meleeState?.phase === 'recovery' && input.meleeState.strikeResolved
      ? { meleeContactSampleTick: input.tick }
      : {}),
    ...(fallStartedTick === undefined ? {} : { fallStartedTick }),
  };
}
