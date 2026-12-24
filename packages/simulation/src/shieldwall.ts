import type { FormationSpec, LivingEntity } from '../../contracts/src/index.js';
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
): ReadonlySet<string> {
  if (formation.stance !== 'shieldwall') return new Set();
  return new Set(
    members
      .filter(
        (member) =>
          member.condition?.incapacitated !== true &&
          (member.weaponState === undefined || member.weaponState.mode === 'melee') &&
          member.equipment !== undefined &&
          getShieldProfile(member.equipment.shieldProfileId) !== undefined &&
          Math.abs(facingDelta(member.facingRadians, formation.facingRadians)) <=
            MAXIMUM_BRACE_FACING_DELTA_RADIANS + Number.EPSILON,
      )
      .map(({ entityId }) => entityId)
      .sort(),
  );
}
