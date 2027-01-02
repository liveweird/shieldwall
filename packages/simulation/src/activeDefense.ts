import type {
  EnemyContact,
  LivingEntity,
  MeleeState,
  PositionMeters,
} from '../../contracts/src/index.js';
import { characterReadiness } from './characterCondition.js';
import { getShieldProfile, getWeaponProfile } from './equipment.js';
import { isObservedMeleeThreat } from './engagementStance.js';
import {
  clipSegmentToLength,
  handPosition,
  shieldContact,
  shieldCoverageRadius,
  signedFacingDelta,
  sphereContact,
  type GeometryContact,
  type Segment3,
} from './meleeGeometry.js';
import { canEngage } from './morale.js';

type DefensePhase = Extract<MeleeState, { phase: 'shield-defense' | 'weapon-parry' }>;

const FULL_TURN = Math.PI * 2;
const SHIELD_STAMINA = 0.025;
const WEAPON_STAMINA = 0.036;
export const MINIMUM_SHIELD_CONTROL = 0.4;
const MINIMUM_WEAPON_CONTROL = 0.44;

export function isDefensePhase(state: MeleeState | undefined): state is DefensePhase {
  return state?.phase === 'shield-defense' || state?.phase === 'weapon-parry';
}

export function defenseBearingOffset(phase: DefensePhase, facingRadians: number): number {
  const delta = phase.bearingRadians - facingRadians;
  const normalized = Math.atan2(Math.sin(delta), Math.cos(delta));
  return phase.phase === 'shield-defense'
    ? Math.max(-Math.PI / 6, Math.min(Math.PI / 6, normalized))
    : normalized;
}

export function planDefense(
  tick: number,
  entity: LivingEntity,
  threat: EnemyContact,
): { phase: DefensePhase; staminaCost: number } | undefined {
  if (
    entity.meleeState?.phase !== 'ready' ||
    !canEngage(entity) ||
    !entity.condition ||
    !entity.equipment ||
    (entity.weaponState !== undefined && entity.weaponState.mode !== 'melee') ||
    threat.meleeState?.phase !== 'wind-up' ||
    !isObservedMeleeThreat(entity, threat)
  )
    return undefined;
  const delta = signedFacingDelta(entity, threat.positionMeters);
  const readiness = characterReadiness(entity.equipment, entity.condition, entity.ammunition);
  const weapon = getWeaponProfile(entity.equipment.weaponProfileId);
  const preferShield =
    delta <= Math.PI / 11 &&
    delta >= -Math.PI / 3 &&
    !entity.equipment.shieldMissing &&
    readiness.shieldControl >= MINIMUM_SHIELD_CONTROL &&
    getShieldProfile(entity.equipment.shieldProfileId) !== undefined;
  const useWeapon =
    delta >= -Math.PI / 12 &&
    delta <= Math.PI / 4 &&
    readiness.weaponControl >= MINIMUM_WEAPON_CONTROL &&
    (weapon?.kind === 'sword' || weapon?.kind === 'axe');
  if (!preferShield && !useWeapon) return undefined;

  const staminaCost = preferShield ? SHIELD_STAMINA : WEAPON_STAMINA;
  if (entity.condition.stamina < staminaCost) return undefined;
  const control = preferShield ? readiness.shieldControl : readiness.weaponControl;
  const setup = (preferShield ? 2 : 3) + Math.floor((1 - control) * 4);
  const window = preferShield ? 8 : 3;
  const impact = threat.meleeState.phaseEndsTick;
  const contactStartTick = Math.max(tick + setup, impact - Math.floor(window / 2));
  const contactEndTick = contactStartTick + window - 1;
  return {
    staminaCost,
    phase: {
      phase: preferShield ? 'shield-defense' : 'weapon-parry',
      phaseStartedTick: tick,
      phaseEndsTick: contactEndTick + (preferShield ? 4 : 7),
      contactStartTick,
      contactEndTick,
      bearingRadians: (entity.facingRadians + delta + FULL_TURN) % FULL_TURN,
    },
  };
}

export interface DefenseShape {
  readonly kind: DefensePhase['phase'];
  readonly clearance: readonly Segment3[];
  contact(strike: Segment3): GeometryContact | undefined;
}

export function defenseShape(entity: LivingEntity, phase: DefensePhase): DefenseShape | undefined {
  if (!entity.equipment || !entity.condition) return undefined;
  const readiness = characterReadiness(entity.equipment, entity.condition, entity.ammunition);
  const delta = phase.bearingRadians - entity.facingRadians;
  const normalized = Math.atan2(Math.sin(delta), Math.cos(delta));
  if (phase.phase === 'shield-defense') {
    const shield = getShieldProfile(entity.equipment.shieldProfileId);
    if (
      !shield ||
      entity.equipment.shieldMissing ||
      readiness.shieldControl < MINIMUM_SHIELD_CONTROL ||
      Math.abs(normalized) > Math.PI / 2
    )
      return undefined;
    const angle = entity.facingRadians + defenseBearingOffset(phase, entity.facingRadians);
    const pose = { ...entity, facingRadians: angle, shieldBraced: true };
    const fx = Math.sin(angle);
    const fz = Math.cos(angle);
    const radius = Math.min(shield.diameterMeters / 2, shieldCoverageRadius(entity) + 0.045);
    const start = handPosition(entity, -0.16);
    const center = {
      x: entity.positionMeters.x + fx * 0.42 - fz * 0.17,
      y: entity.positionMeters.y + 1.16,
      z: entity.positionMeters.z + fz * 0.42 + fx * 0.17,
    };
    return {
      kind: phase.phase,
      clearance: [
        { from: start, to: center },
        { from: center, to: { ...center, x: center.x - fz * radius, z: center.z + fx * radius } },
      ],
      contact: (strike) => shieldContact(strike, pose, radius),
    };
  }
  const weapon = getWeaponProfile(entity.equipment.weaponProfileId);
  if (
    !weapon ||
    readiness.weaponControl < MINIMUM_WEAPON_CONTROL ||
    Math.abs(normalized) > Math.PI / 3
  )
    return undefined;
  const hand = handPosition(entity, 0.23);
  const start = {
    x: hand.x + Math.sin(entity.facingRadians) * 0.17,
    y: hand.y,
    z: hand.z + Math.cos(entity.facingRadians) * 0.17,
  };
  const end = clipSegmentToLength(
    {
      from: start,
      to: {
        x: start.x + Math.sin(phase.bearingRadians) * 0.36 - Math.cos(entity.facingRadians) * 0.37,
        y: start.y + 0.18,
        z: start.z + Math.cos(phase.bearingRadians) * 0.36 + Math.sin(entity.facingRadians) * 0.37,
      },
    },
    weapon.reachMeters * 0.65,
  ).to;
  const blade = { from: start, to: end };
  return {
    kind: phase.phase,
    clearance: [{ from: hand, to: start }, blade],
    contact: (strike) => bladeContact(strike, start, end),
  };
}

function bladeContact(
  strike: Segment3,
  start: PositionMeters,
  end: PositionMeters,
): GeometryContact | undefined {
  let first: GeometryContact | undefined;
  for (let sample = 0; sample <= 6; sample++) {
    const fraction = sample / 6;
    const contact = sphereContact(
      strike,
      {
        x: start.x + (end.x - start.x) * fraction,
        y: start.y + (end.y - start.y) * fraction,
        z: start.z + (end.z - start.z) * fraction,
      },
      0.075,
    );
    if (contact && (first === undefined || contact.distanceFraction < first.distanceFraction))
      first = contact;
  }
  return first;
}
