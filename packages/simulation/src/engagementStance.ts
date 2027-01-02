import type {
  CombatFormationPolicy,
  EnemyContact,
  EngagementMode,
  EngagementStance,
  LivingEntity,
} from '../../contracts/src/index.js';
import { getWeaponProfile } from './equipment.js';
import { canEngage } from './morale.js';
import { RANGED_PROFILE } from './rangedProfiles.js';
import { distanceSquared } from './spatial.js';

export const DEFAULT_ENGAGEMENT_STANCE: EngagementStance = 'attack-when-engaged';

export const ENGAGEMENT_MODES: Readonly<
  Record<
    EngagementMode,
    { engagementStance: EngagementStance; combatFormation: CombatFormationPolicy }
  >
> = {
  'engage-at-will': { engagementStance: 'attack-on-sight', combatFormation: 'engage-at-will' },
  'engage-when-attacked': {
    engagementStance: 'attack-when-engaged',
    combatFormation: 'engage-at-will',
  },
  'preserve-formation': {
    engagementStance: 'attack-on-sight',
    combatFormation: 'preserve-formation',
  },
};

export type AutomaticCombatIntent =
  { kind: 'melee'; targets: ReadonlySet<string> } | { kind: 'bow' };

const IMMEDIATE_MELEE_MARGIN_METERS = 0.45;
const THREAT_HALF_ARC_RADIANS = Math.PI / 3;

/** A defender reacts to an observed attack pose within physical threat distance. */
export function isObservedMeleeThreat(defender: LivingEntity, contact: EnemyContact): boolean {
  if (
    contact.visibility !== 'visible' ||
    contact.meleeState?.phase !== 'wind-up' ||
    contact.facingRadians === undefined ||
    !contact.equipment ||
    contact.equipment.weaponMissing ||
    Math.abs(defender.positionMeters.y - contact.positionMeters.y) > 1
  )
    return false;
  const reach = getWeaponProfile(contact.equipment.weaponProfileId)?.reachMeters ?? 0;
  if (
    !reach ||
    distanceSquared(defender.positionMeters, contact.positionMeters) >
      (reach + IMMEDIATE_MELEE_MARGIN_METERS) ** 2
  )
    return false;
  const bearing = Math.atan2(
    defender.positionMeters.x - contact.positionMeters.x,
    defender.positionMeters.z - contact.positionMeters.z,
  );
  const delta = bearing - contact.facingRadians;
  return Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) <= THREAT_HALF_ARC_RADIANS;
}

const BOW_THREAT_HALF_ARC_RADIANS = Math.PI / 12;

/** Recognize a bow threat from the warrior's own visible contacts and their public pose. */
export function observedBowThreat(
  defender: LivingEntity,
  contacts: readonly EnemyContact[],
): EnemyContact | undefined {
  const { x, z } = defender.positionMeters;
  let nearest: EnemyContact | undefined;
  let nearestRange = Infinity;
  for (const contact of contacts) {
    if (
      contact.visibility !== 'visible' ||
      contact.meleeState?.phase === 'incapacitated' ||
      contact.weaponState?.mode !== 'bow' ||
      (contact.rangedState?.phase !== 'drawing' && contact.rangedState?.phase !== 'aiming') ||
      contact.facingRadians === undefined
    )
      continue;
    const dx = x - contact.positionMeters.x;
    const dz = z - contact.positionMeters.z;
    const range = Math.hypot(dx, dz);
    if (
      range < RANGED_PROFILE.minimumAimRangeMeters ||
      range > RANGED_PROFILE.maximumAimRangeMeters
    )
      continue;
    const bearing = Math.atan2(dx, dz) - contact.facingRadians;
    if (Math.abs(Math.atan2(Math.sin(bearing), Math.cos(bearing))) > BOW_THREAT_HALF_ARC_RADIANS)
      continue;
    if (
      range < nearestRange ||
      (range === nearestRange && nearest && contact.entityId < nearest.entityId)
    ) {
      nearest = contact;
      nearestRange = range;
    }
  }
  return nearest;
}

export function automaticCombatIntent(
  entity: LivingEntity,
  stance: EngagementStance,
  contacts: readonly EnemyContact[],
): AutomaticCombatIntent | undefined {
  if (stance === 'remain-passive' || !canEngage(entity) || !entity.equipment) return undefined;
  const liveContacts = contacts.filter(
    (contact) => contact.visibility === 'visible' && contact.meleeState?.phase !== 'incapacitated',
  );
  if (stance === 'attack-when-engaged') {
    const threats = liveContacts.filter((contact) => isObservedMeleeThreat(entity, contact));
    if (!threats.length && entity.meleeState?.phase !== 'wind-up') return undefined;
    return { kind: 'melee', targets: new Set(threats.map(({ entityId }) => entityId)) };
  }
  if (
    entity.equipment.ranged &&
    (entity.ammunition?.arrowsRemaining ?? 0) > 0 &&
    entity.meleeState?.phase !== 'wind-up' &&
    liveContacts.some(
      (contact) =>
        distanceSquared(contact.positionMeters, entity.positionMeters) <=
        RANGED_PROFILE.maximumAimRangeMeters ** 2,
    ) &&
    !liveContacts.some(
      (contact) =>
        distanceSquared(contact.positionMeters, entity.positionMeters) <
          RANGED_PROFILE.minimumAimRangeMeters ** 2 || isObservedMeleeThreat(entity, contact),
    )
  )
    return { kind: 'bow' };
  if (!liveContacts.length && entity.meleeState?.phase !== 'wind-up') return undefined;
  return { kind: 'melee', targets: new Set(liveContacts.map(({ entityId }) => entityId)) };
}
