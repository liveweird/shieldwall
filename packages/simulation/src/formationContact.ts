import type {
  EnemyContact,
  FormationSpec,
  GroundPointMeters,
  LivingEntity,
} from '../../contracts/src/index.js';
import { getWeaponProfile } from './equipment.js';
import { canEngage } from './morale.js';
import { stepToward } from './movement.js';
import { distanceSquared, type Segment } from './spatial.js';

export const FORMATION_CONTACT_MAXIMUM_OFFSET_METERS = 0.7;
export const FORMATION_CONTACT_PACE_FACTOR = 0.43;
export const FORMATION_RELIEF_PACE_FACTOR = 0.8;

const CONTACT_MARGIN_METERS = 0.85;
const SPACING_TOLERANCE_METERS = 0.09;
const RELIEF_BYPASS_METERS = 0.76;

export interface FormationRelief {
  frontId: string;
  reserveId: string;
  frontAnchor: GroundPointMeters;
  reserveAnchor: GroundPointMeters;
  steps: readonly { entityId: string; destination: GroundPointMeters }[];
  nextStep: number;
  deadlineTick: number;
}

function needsRelief(entity: LivingEntity): boolean {
  const condition = entity.condition;
  return (
    !!condition &&
    (condition.stamina < 0.34 ||
      condition.wounds.some(
        ({ region, severity }) =>
          (region === 'left-leg' || region === 'right-leg') && severity >= 0.23,
      ))
  );
}

export function planFormationRelief(
  tick: number,
  formation: FormationSpec,
  members: readonly LivingEntity[],
  anchors: ReadonlyMap<string, GroundPointMeters>,
  isPressured: (entityId: string) => boolean,
  pathIsClear: (sweeps: readonly Segment[], participants: ReadonlySet<string>) => boolean,
): FormationRelief | undefined {
  if (formation.stance !== 'shieldwall' || members.length < 2) return undefined;
  const forward = { x: Math.sin(formation.facingRadians), z: Math.cos(formation.facingRadians) };
  const right = { x: forward.z, z: -forward.x };
  const depth = (position: GroundPointMeters) => position.x * forward.x + position.z * forward.z;
  const frontDepth = Math.max(...members.map(({ entityId }) => depth(anchors.get(entityId)!)));
  for (const front of members) {
    const frontAnchor = anchors.get(front.entityId)!;
    if (
      depth(frontAnchor) < frontDepth - 0.42 ||
      !canEngage(front) ||
      front.meleeState?.phase === 'wind-up' ||
      !needsRelief(front) ||
      !isPressured(front.entityId)
    )
      continue;
    const reserve = members.find((candidate) => {
      if (
        !canEngage(candidate) ||
        candidate.meleeState?.phase === 'wind-up' ||
        !candidate.condition ||
        candidate.condition.stamina < 0.65 ||
        needsRelief(candidate)
      )
        return false;
      const anchor = anchors.get(candidate.entityId)!;
      const separation = depth(frontAnchor) - depth(anchor);
      return (
        separation >= 0.68 &&
        separation <= 1.65 &&
        Math.abs((anchor.x - frontAnchor.x) * right.x + (anchor.z - frontAnchor.z) * right.z) <=
          0.26
      );
    });
    if (!reserve) continue;

    const reserveAnchor = anchors.get(reserve.entityId)!;
    const participants = new Set([front.entityId, reserve.entityId]);
    for (const side of [-1, 1]) {
      const shift = (point: GroundPointMeters): GroundPointMeters => ({
        x: point.x + right.x * side * RELIEF_BYPASS_METERS,
        z: point.z + right.z * side * RELIEF_BYPASS_METERS,
      });
      const outerFront = shift(frontAnchor);
      const outerRear = shift(reserveAnchor);
      const rearToFront = { from: reserve.positionMeters, to: frontAnchor };
      if (
        distanceSquared(outerFront, rearToFront.to) < 0.72 ** 2 ||
        !pathIsClear(
          [
            { from: front.positionMeters, to: outerFront },
            rearToFront,
            { from: outerFront, to: outerRear },
            { from: outerRear, to: reserveAnchor },
          ],
          participants,
        )
      )
        continue;
      return {
        frontId: front.entityId,
        reserveId: reserve.entityId,
        frontAnchor,
        reserveAnchor,
        deadlineTick: tick + 300,
        nextStep: 0,
        steps: [
          { entityId: front.entityId, destination: outerFront },
          { entityId: reserve.entityId, destination: frontAnchor },
          { entityId: front.entityId, destination: outerRear },
          { entityId: front.entityId, destination: reserveAnchor },
        ],
      };
    }
  }
}

function formationContactThreat(entity: LivingEntity, contacts: readonly EnemyContact[]) {
  const reach =
    (entity.equipment && getWeaponProfile(entity.equipment.weaponProfileId)?.reachMeters) ?? 0;
  if (!reach) return undefined;

  const position = entity.positionMeters;
  let threat: EnemyContact | undefined;
  let nearest = (reach + CONTACT_MARGIN_METERS) ** 2;
  for (const contact of contacts) {
    if (contact.meleeState?.phase === 'incapacitated') continue;
    const squared = distanceSquared(position, contact.positionMeters);
    if (
      squared < nearest ||
      (squared === nearest && (!threat || contact.entityId < threat.entityId))
    ) {
      threat = contact;
      nearest = squared;
    }
  }
  return threat && { threat, reach, separation: Math.sqrt(nearest) };
}

export function formationContactPressured(
  entity: LivingEntity,
  contacts: readonly EnemyContact[],
): boolean {
  return formationContactThreat(entity, contacts) !== undefined;
}

/** An engage order permits bounded footwork near the assigned place on the frontage. */
export function formationContactDestination(
  entity: LivingEntity,
  anchor: GroundPointMeters,
  contacts: readonly EnemyContact[],
): GroundPointMeters {
  const contact = formationContactThreat(entity, contacts);
  if (!contact) return anchor;
  const { threat, reach, separation } = contact;
  const position = entity.positionMeters;
  const relativeX = threat.positionMeters.x - position.x;
  const relativeZ = threat.positionMeters.z - position.z;
  if (separation < Number.EPSILON) return anchor;

  const fightingDistance = 0.32 + reach * 0.76;
  if (Math.abs(separation - fightingDistance) <= SPACING_TOLERANCE_METERS) return position;
  const goal = {
    x: threat.positionMeters.x - (relativeX / separation) * fightingDistance,
    z: threat.positionMeters.z - (relativeZ / separation) * fightingDistance,
  };
  return stepToward(anchor, goal, FORMATION_CONTACT_MAXIMUM_OFFSET_METERS);
}
