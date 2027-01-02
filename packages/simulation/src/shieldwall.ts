import type { FormationSpec, LivingEntity } from '../../contracts/src/index.js';
import { MINIMUM_SHIELD_CONTROL } from './activeDefense.js';
import { characterReadiness } from './characterCondition.js';
import { getShieldProfile } from './equipment.js';

export const SHIELDWALL_WITHDRAW_SPEED_FACTOR = 0.5;

const MAXIMUM_BRACE_FACING_DELTA_RADIANS = Math.PI / 12;

function facingDelta(left: number, right: number): number {
  return Math.atan2(Math.sin(left - right), Math.cos(left - right));
}

/** Active shield bearers that can physically brace in the requested wall facing. */
export function bracedShieldIds(
  members: readonly LivingEntity[],
  formation: FormationSpec,
  requireShieldGrip = false,
): ReadonlySet<string> {
  if (formation.stance !== 'shieldwall') return new Set();
  return new Set(
    members
      .filter(
        (member) =>
          member.condition?.incapacitated !== true &&
          (member.weaponState === undefined || member.weaponState.mode === 'melee') &&
          member.equipment !== undefined &&
          !member.equipment.shieldMissing &&
          getShieldProfile(member.equipment.shieldProfileId) !== undefined &&
          (!requireShieldGrip ||
            !member.condition?.wounds.some(({ region }) => region === 'left-arm') ||
            characterReadiness(member.equipment, member.condition, member.ammunition)
              .shieldControl >= MINIMUM_SHIELD_CONTROL) &&
          Math.abs(facingDelta(member.facingRadians, formation.facingRadians)) <=
            MAXIMUM_BRACE_FACING_DELTA_RADIANS + Number.EPSILON,
      )
      .map(({ entityId }) => entityId)
      .sort(),
  );
}
