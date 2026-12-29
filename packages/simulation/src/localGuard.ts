import type { EnemyContact, LivingEntity, PositionMeters } from '../../contracts/src/index.js';
import { signedFacingDelta } from './meleeGeometry.js';
import { canFollowOrders } from './morale.js';
import type { VisibilityGeometry, VisualFrame } from './perception.js';
import { distanceSquared } from './spatial.js';

export const LOCAL_GUARD_TURN_RADIANS = Math.PI / 24;
export const LOCAL_GUARD_WARNING_TICKS = 6;
const BRACED_GUARD_ARC_RADIANS = Math.PI / 5;
const THREAT_DISTANCE_METERS = 2.6;
const WARNING_DISTANCE_METERS = 2.1;
const WARNING_MEMORY_TICKS = 18;

interface LocalWarning {
  readonly contact: EnemyContact;
  readonly firstTick: number;
  readonly sampledTick: number;
}

function closer(
  subject: LivingEntity,
  next: EnemyContact,
  current: EnemyContact | undefined,
): boolean {
  if (
    next.visibility !== 'visible' ||
    next.meleeState?.phase === 'incapacitated' ||
    Math.abs(subject.positionMeters.y - next.positionMeters.y) > 1
  )
    return false;
  const distance = distanceSquared(subject.positionMeters, next.positionMeters);
  if (distance > THREAT_DISTANCE_METERS ** 2) return false;
  if (!current) return true;
  const priorDistance = distanceSquared(subject.positionMeters, current.positionMeters);
  return (
    distance < priorDistance || (distance === priorDistance && next.entityId < current.entityId)
  );
}

function nearestThreat(entity: LivingEntity, sight: VisualFrame): EnemyContact | undefined {
  let nearest: EnemyContact | undefined;
  for (const contact of sight.contactsFor(entity.entityId)) {
    if (closer(entity, contact, nearest)) nearest = contact;
  }
  return nearest;
}

function head(position: PositionMeters): PositionMeters {
  return { ...position, y: position.y + 1.6 };
}

/** Authoritative local warnings never use faction intelligence or hidden actor poses. */
export class LocalGuard {
  private warnings = new Map<string, LocalWarning>();

  advance(
    sight: VisualFrame,
    entities: readonly LivingEntity[],
    guards: readonly LivingEntity[],
    geometry: VisibilityGeometry,
  ): boolean {
    const nextWarnings = new Map<string, LocalWarning>();
    const personalThreats = new Map<string, EnemyContact>();
    const witnessed = entities.flatMap((witness) => {
      const contact = canFollowOrders(witness) ? nearestThreat(witness, sight) : undefined;
      if (!contact) return [];
      personalThreats.set(witness.entityId, contact);
      return [{ witness, contact }];
    });
    let turned = false;
    for (const actor of guards) {
      let target = personalThreats.get(actor.entityId);
      if (!target) {
        let report: EnemyContact | undefined;
        for (const { witness, contact } of witnessed) {
          if (
            witness.factionId === actor.factionId &&
            witness.entityId !== actor.entityId &&
            distanceSquared(witness.positionMeters, actor.positionMeters) <=
              WARNING_DISTANCE_METERS ** 2 &&
            Math.abs(witness.positionMeters.y - actor.positionMeters.y) <= 1 &&
            closer(actor, contact, report) &&
            !geometry.blocksVision(head(witness.positionMeters), head(actor.positionMeters))
          ) {
            report = contact;
          }
        }
        let warning = this.warnings.get(actor.entityId);
        if (warning && sight.tick - warning.sampledTick > WARNING_MEMORY_TICKS) warning = undefined;
        if (report) {
          warning = {
            contact: report,
            firstTick:
              warning?.contact.entityId === report.entityId ? warning.firstTick : sight.tick,
            sampledTick: sight.tick,
          };
        }
        if (warning) {
          nextWarnings.set(actor.entityId, warning);
          if (sight.tick - warning.firstTick >= LOCAL_GUARD_WARNING_TICKS) target = warning.contact;
        }
      }
      if (!target) continue;
      const delta = signedFacingDelta(actor, target.positionMeters);
      if (
        Math.abs(delta) < 1e-9 ||
        (actor.shieldBraced && Math.abs(delta) <= BRACED_GUARD_ARC_RADIANS)
      )
        continue;
      const turn = Math.max(-LOCAL_GUARD_TURN_RADIANS, Math.min(LOCAL_GUARD_TURN_RADIANS, delta));
      actor.facingRadians = (actor.facingRadians + turn + 2 * Math.PI) % (2 * Math.PI);
      turned = true;
    }
    this.warnings = nextWarnings;
    return turned;
  }
}
