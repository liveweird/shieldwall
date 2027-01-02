import {
  TICK_HZ,
  type AmmunitionState,
  type CharacterCondition,
  type EquipmentLoadout,
  type WoundRegion,
} from '../../contracts/src/index.js';
import { resolveEquipment, type ResolvedEquipment } from './equipment.js';
import { GROUP_SPEED_METERS_PER_SECOND } from './movement.js';

const STAMINA_DRAIN_PER_METER = 0.0025;
const LOAD_DRAIN_PER_KILOGRAM_METER = 0.0002;
const REST_RECOVERY_PER_SECOND = 0.01;

export interface CharacterReadiness {
  readonly movementSpeedMetersPerSecond: number;
  readonly weaponControl: number;
  readonly shieldControl: number;
  readonly totalMassKilograms: number;
  readonly bowControl?: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function woundBurden(condition: CharacterCondition, regions: readonly WoundRegion[]): number {
  let burden = 0;
  for (const wound of condition.wounds) {
    if (regions.includes(wound.region)) burden += wound.severity;
  }
  return clamp(burden, 0, 1);
}

function requireEquipment(
  loadout: EquipmentLoadout,
  ammunition?: AmmunitionState,
): ResolvedEquipment {
  const equipment = resolveEquipment(loadout, ammunition);
  if (equipment === undefined) throw new RangeError('Expected a loadout from the S11 catalog.');
  return equipment;
}

/**
 * Pure S11 readiness projection. The coefficients are provisional and intentionally
 * leave a positive floor: this slice models degraded agency, not incapacitation or HP.
 */
export function characterReadiness(
  equipment: EquipmentLoadout,
  condition: CharacterCondition,
  ammunition?: AmmunitionState,
): CharacterReadiness {
  const resolved = requireEquipment(equipment, ammunition);
  const stamina = clamp(condition.stamina, 0, 1);
  const leftLeg = woundBurden(condition, ['left-leg']);
  const rightLeg = woundBurden(condition, ['right-leg']);
  const leftArm = woundBurden(condition, ['left-arm']);
  const rightArm = woundBurden(condition, ['right-arm']);
  const core = woundBurden(condition, ['head', 'torso']);

  const loadMovementFactor = 1 / (1 + resolved.totalMassKilograms * 0.025);
  const staminaMovementFactor = 0.55 + stamina * 0.45;
  const legBurden = (leftLeg + rightLeg) / 2;
  const injuryMovementFactor = clamp(1 - legBurden * 0.65 - core * 0.15, 0.2, 1);

  const handlingStaminaFactor = 0.45 + stamina * 0.55;
  const coreHandlingFactor = clamp(1 - core * 0.25, 0.35, 1);
  const weaponArmFactor = clamp(1 - rightArm * 0.75 - leftArm * 0.1, 0.15, 1);
  const shieldArmFactor = clamp(1 - leftArm * 0.75 - rightArm * 0.1, 0.15, 1);
  const weaponLoadFactor = 1 / (1 + resolved.weapon.massKilograms * 0.04);
  const shieldLoadFactor = 1 / (1 + resolved.shield.massKilograms * 0.04);

  return {
    movementSpeedMetersPerSecond:
      GROUP_SPEED_METERS_PER_SECOND *
      loadMovementFactor *
      staminaMovementFactor *
      injuryMovementFactor,
    weaponControl: handlingStaminaFactor * coreHandlingFactor * weaponArmFactor * weaponLoadFactor,
    shieldControl: equipment.shieldMissing
      ? 0
      : handlingStaminaFactor * coreHandlingFactor * shieldArmFactor * shieldLoadFactor,
    totalMassKilograms: resolved.totalMassKilograms,
    ...(resolved.ranged
      ? {
          bowControl:
            handlingStaminaFactor *
            coreHandlingFactor *
            clamp(
              1 - 0.65 * Math.max(leftArm, rightArm) - 0.2 * Math.min(leftArm, rightArm),
              0.15,
              1,
            ),
        }
      : {}),
  };
}

/**
 * Advances one fixed simulation tick. Moving drains 0.0025 stamina per metre plus
 * 0.0002 per carried kilogram-metre; a stationary tick recovers 0.01 per second.
 * Wounds persist unchanged because S11 has no healing or hit-point abstraction.
 */
export function advanceCharacterCondition(
  condition: CharacterCondition,
  equipment: EquipmentLoadout,
  distanceMeters: number,
  ammunition?: AmmunitionState,
  allowRest = true,
): CharacterCondition {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    throw new RangeError('Expected a finite nonnegative displacement in metres.');
  }
  const resolved = requireEquipment(equipment, ammunition);
  const staminaChange =
    distanceMeters > 0
      ? -distanceMeters *
        (STAMINA_DRAIN_PER_METER + resolved.totalMassKilograms * LOAD_DRAIN_PER_KILOGRAM_METER)
      : allowRest
        ? REST_RECOVERY_PER_SECOND / TICK_HZ
        : 0;

  return {
    stamina: clamp(condition.stamina + staminaChange, 0, 1),
    wounds: condition.wounds,
  };
}
