import type {
  ArenaObstacle,
  EnemyContact,
  GroundPointMeters,
  LivingEntity,
  PositionMeters,
} from '../../contracts/src/index.js';
import { getWeaponProfile } from './equipment.js';
import { firstBodyContact, handPosition, obstacleContact } from './meleeGeometry.js';
import { meleeProfile } from './meleeProfiles.js';
import { stepToward } from './movement.js';
import { CHARACTER_RADIUS_METERS, distanceSquared } from './spatial.js';

export const COMBAT_FORMATION_PACE_FACTOR = 0.8;
export const COMBAT_FORMATION_MAXIMUM_OFFSET_METERS = 2.4;

const CONTACT_MARGIN_METERS = 1.65;
const MAXIMUM_LOCAL_CONTACTS = 3;
const SIDESTEP_ANGLES_RADIANS = [Math.PI / 2, -Math.PI / 2];
const BODY_LANE_MARGIN_METERS = 0.51;

type LocalOpponent = Pick<EnemyContact, 'entityId' | 'positionMeters' | 'meleeState'>;

export function localCombatApproaches(
  entity: LivingEntity,
  contacts: readonly LocalOpponent[],
  allies: readonly LivingEntity[],
  obstacles: readonly ArenaObstacle[],
) {
  const { equipment, condition, positionMeters } = entity;
  if (!equipment || equipment.weaponMissing || !condition) return [];
  const weapon = getWeaponProfile(equipment.weaponProfileId);
  if (!weapon || condition.stamina < meleeProfile(weapon).staminaCost) return [];
  const maximumDistance = (weapon.reachMeters + CONTACT_MARGIN_METERS) ** 2;
  const fightingDistance = Math.max(
    2 * CHARACTER_RADIUS_METERS + 0.035,
    0.32 + weapon.reachMeters * 0.76,
  );
  return contacts
    .map((contact) => ({
      contact,
      squared: distanceSquared(positionMeters, contact.positionMeters),
    }))
    .filter(
      ({ contact, squared }) =>
        contact.meleeState?.phase !== 'incapacitated' &&
        squared > Number.EPSILON &&
        squared <= maximumDistance,
    )
    .sort(
      (left, right) =>
        left.squared - right.squared || (left.contact.entityId < right.contact.entityId ? -1 : 1),
    )
    .slice(0, MAXIMUM_LOCAL_CONTACTS)
    .map(({ contact, squared }) => ({
      target: contact.positionMeters,
      separation: Math.sqrt(squared),
      fightingDistance,
      blocked: meleeLaneIsBlocked(entity, contact.positionMeters, allies, obstacles),
    }))
    .sort((left, right) => Number(left.blocked) - Number(right.blocked));
}

export function meleeLaneIsBlocked(
  attacker: LivingEntity,
  target: PositionMeters,
  allies: readonly LivingEntity[],
  obstacles: readonly ArenaObstacle[],
): boolean {
  const weapon = attacker.equipment && getWeaponProfile(attacker.equipment.weaponProfileId);
  if (!weapon) return false;
  const facingRadians = Math.atan2(
    target.x - attacker.positionMeters.x,
    target.z - attacker.positionMeters.z,
  );
  const from = handPosition(
    { ...attacker, facingRadians },
    meleeProfile(weapon).handLateralOffsetMeters,
  );
  const to = { ...target, y: target.y + 1.18 };
  const ray = { from, to };
  const minX = Math.min(from.x, to.x);
  const maxX = Math.max(from.x, to.x);
  const minZ = Math.min(from.z, to.z);
  const maxZ = Math.max(from.z, to.z);
  if (
    obstacles.some((obstacle) => {
      const bounds = obstacle.boundsMeters;
      return (
        bounds.minX <= maxX &&
        bounds.maxX >= minX &&
        bounds.minZ <= maxZ &&
        bounds.maxZ >= minZ &&
        obstacleContact(ray, obstacle) !== undefined
      );
    })
  )
    return true;
  return allies.some(
    (ally) =>
      ally.factionId === attacker.factionId &&
      ally.entityId !== attacker.entityId &&
      !ally.condition?.incapacitated &&
      ally.positionMeters.x >= minX - BODY_LANE_MARGIN_METERS &&
      ally.positionMeters.x <= maxX + BODY_LANE_MARGIN_METERS &&
      ally.positionMeters.z >= minZ - BODY_LANE_MARGIN_METERS &&
      ally.positionMeters.z <= maxZ + BODY_LANE_MARGIN_METERS &&
      firstBodyContact(ray, ally) !== undefined,
  );
}

export function localCombatDestinations(
  from: GroundPointMeters,
  anchor: GroundPointMeters,
  approach: ReturnType<typeof localCombatApproaches>[number],
  allowance: number,
): GroundPointMeters[] {
  const distance = approach.blocked
    ? allowance
    : Math.min(allowance, approach.separation - approach.fightingDistance);
  if (distance <= 1e-6) return [];
  const heading = Math.atan2(approach.target.x - from.x, approach.target.z - from.z);
  const angles = approach.blocked
    ? SIDESTEP_ANGLES_RADIANS
    : [0, Math.PI / 4, -Math.PI / 4, ...SIDESTEP_ANGLES_RADIANS];
  return angles.map((delta) =>
    stepToward(
      anchor,
      {
        x: from.x + Math.sin(heading + delta) * distance,
        z: from.z + Math.cos(heading + delta) * distance,
      },
      COMBAT_FORMATION_MAXIMUM_OFFSET_METERS,
    ),
  );
}
