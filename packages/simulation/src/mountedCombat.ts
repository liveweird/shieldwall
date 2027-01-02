import type {
  AnimalReplayState,
  FactionObservation,
  LivingEntity,
  MountedChargeContact,
  PositionMeters,
} from '../../contracts/src/index.js';
import { getWeaponProfile } from './equipment.js';

// Keep the horse outside the foot target's collision envelope.
export const MOUNTED_ATTACK_STANDOFF_METERS = 1.6;

export function hasMountedAttackWeapon(rider: LivingEntity): boolean {
  const { equipment, weaponState } = rider;
  return (
    equipment !== undefined &&
    !equipment.weaponMissing &&
    (weaponState === undefined || weaponState.mode === 'melee') &&
    (getWeaponProfile(equipment.weaponProfileId)?.reachMeters ?? 0) >=
      MOUNTED_ATTACK_STANDOFF_METERS
  );
}

/** Enemy associations are available only when rider and transport were both observed. */
export function isObservedAttachedCombatTarget(
  targetId: string,
  { mounts, harnesses }: Pick<FactionObservation, 'mounts' | 'harnesses'>,
): boolean {
  return (
    (mounts?.some(
      ({ riderEntityId, phase }) => riderEntityId === targetId && phase !== 'mounting',
    ) ??
      false) ||
    (harnesses?.some(
      ({ driverEntityId, phase }) =>
        driverEntityId === targetId && (phase === 'harnessed' || phase === 'unharnessing'),
    ) ??
      false)
  );
}

export interface MountedHorseCombatant {
  /** S27 also carries authored trained dogs through this compatibility adapter. */
  readonly state: AnimalReplayState;
  readonly factionId?: string;
  readonly riderEntityId?: string;
  readonly chargeLoadKilograms?: number;
  readonly controlledAttack?: true;
  /** Tick-start pose used for relative projectile sweeps. */
  readonly startPositionMeters?: PositionMeters;
}

export interface HorseCombatHit {
  readonly sourceKind: 'melee' | 'arrow';
  readonly sourceId: string;
  readonly attackerId: string;
  readonly horseEntityId: string;
  readonly severity: number;
  readonly contactPositionMeters: PositionMeters;
}

/**
 * Optional animal-combat adapter. The horse-named fields remain stable for S25
 * callers while AnimalSystem retains separate condition authority for every species.
 */
export interface MountedCombatContext {
  readonly horses: readonly MountedHorseCombatant[];
  readonly calibratedCharge?: true;
  readonly canSeeHorse?: (attackerId: string, horseEntityId: string) => boolean;
  readonly onHorseHit: (hit: HorseCombatHit) => void;
}

export function horseForRider(
  context: MountedCombatContext | undefined,
  riderEntityId: string,
): MountedHorseCombatant | undefined {
  return context?.horses.find((horse) => horse.riderEntityId === riderEntityId);
}

const PROVISIONAL_HORSE_MASS_KILOGRAMS = 360;
const REFERENCE_MOVING_MASS_KILOGRAMS = 440;

export function calibratedMountedCharge(
  horse: MountedHorseCombatant | undefined,
  alignmentRadians: number,
  riderWeaponControl: number,
): MountedChargeContact | undefined {
  if (
    !horse ||
    horse.chargeLoadKilograms === undefined ||
    horse.state.gait !== 'canter' ||
    horse.state.speedMetersPerSecond < 3 ||
    alignmentRadians > Math.PI / 10
  )
    return undefined;
  const { speedMetersPerSecond } = horse.state;
  const effectiveMassKilograms = PROVISIONAL_HORSE_MASS_KILOGRAMS + horse.chargeLoadKilograms;
  const alignedSpeed = speedMetersPerSecond * Math.cos(alignmentRadians);
  const massFactor = effectiveMassKilograms / REFERENCE_MOVING_MASS_KILOGRAMS;
  const handlingFactor = 0.45 + 0.55 * riderWeaponControl;
  return {
    speedMetersPerSecond,
    effectiveMassKilograms,
    riderWeaponControl,
    alignmentRadians,
    severityBonus: Math.min(0.22, alignedSpeed * 0.035 * massFactor * handlingFactor),
  };
}
