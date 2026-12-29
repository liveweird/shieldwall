import type { EnemyContact, GroundPointMeters, LivingEntity } from '../../contracts/src/index.js';
import { resolveEquipment } from './equipment.js';

export const EVASIVE_STEP_LEAD_TICKS = 4;
export const EVASIVE_STEP_DISTANCE_METERS = 0.58;
export const EVASIVE_STEP_RECOVERY_TICKS = 8;
const EVASIVE_STEP_PACE = 2.45;
const PERSONAL_THREAT_DISTANCE_METERS = 2.3;

export function evasionDestination(
  defender: LivingEntity,
  threat: EnemyContact,
  canStep: (to: GroundPointMeters) => boolean,
): GroundPointMeters | undefined {
  const from = defender.positionMeters;
  const dx = threat.positionMeters.x - from.x;
  const dz = threat.positionMeters.z - from.z;
  const separation = Math.hypot(dx, dz);
  if (!separation || separation > PERSONAL_THREAT_DISTANCE_METERS) return undefined;
  const sideX = dz / separation;
  const sideZ = -dx / separation;
  const left = defender
    .condition!.wounds.filter(({ region }) => region === 'left-leg')
    .reduce((sum, { severity }) => sum + severity, 0);
  const right = defender
    .condition!.wounds.filter(({ region }) => region === 'right-leg')
    .reduce((sum, { severity }) => sum + severity, 0);
  const preferred = left > right ? 1 : -1;
  for (const sign of [preferred, -preferred]) {
    const destination = {
      x: from.x + sideX * sign * EVASIVE_STEP_DISTANCE_METERS,
      z: from.z + sideZ * sign * EVASIVE_STEP_DISTANCE_METERS,
    };
    if (canStep(destination)) return destination;
  }
}

export function evasionPaceFactor(defender: LivingEntity, armorMassKilograms: number): number {
  const carriedKilograms = resolveEquipment(
    defender.equipment!,
    defender.ammunition,
  )!.totalMassKilograms;
  const loadFactor = 1 + Math.max(0, carriedKilograms - 3) * 0.035 + armorMassKilograms * 0.08;
  return (EVASIVE_STEP_PACE * (0.6 + 0.4 * defender.condition!.stamina)) / loadFactor;
}

export function evasionEffortMultiplier(armorMassKilograms: number): number {
  return 3 + armorMassKilograms * 0.18;
}
