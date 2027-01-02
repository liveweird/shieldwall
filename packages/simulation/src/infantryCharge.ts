import {
  TICK_HZ,
  type InfantryChargeObservation,
  type LivingEntity,
  type PositionMeters,
} from '../../contracts/src/index.js';
import { characterReadiness } from './characterCondition.js';
import type { Segment } from './spatial.js';

// Provisional game tuning. Body mass is nominal for the supported human infantry roster.
const BODY_MASS_KILOGRAMS = 75;
const COMMITMENT_STAMINA = 0.045;
const RECOVERY_TICKS = 24;
const BUILD_UP_METERS = 2.6;
const MAX_APPROACH_MULTIPLIER = 2.12;
const MIN_FORWARD_DOT = 0.86;
const MIN_CONTACT_SPEED = 1.65;
const MAX_SEVERITY_BONUS = 0.18;

type BodyContact = NonNullable<InfantryChargeObservation['bodyContact']>;

export interface InfantryChargeImpact {
  bodyContact(attacker: LivingEntity, contact: PositionMeters): BodyContact | undefined;
  finishImpact(entityId: string, tick: number, bodyContact?: BodyContact): void;
}

interface Charge {
  readonly entity: LivingEntity;
  commandId: string;
  distanceMeters: number;
  speedMetersPerSecond: number;
  headingX: number;
  headingZ: number;
  recoveryUntilTick?: number;
  bodyContact?: BodyContact;
}

function readiness(entity: LivingEntity) {
  return characterReadiness(entity.equipment!, entity.condition!, entity.ammunition);
}

export class InfantryCharges implements InfantryChargeImpact {
  private readonly attempts = new Map<string, Charge>();

  beginTick(tick: number, intents: ReadonlyMap<LivingEntity, string>): void {
    for (const [id, charge] of this.attempts) {
      if (intents.get(charge.entity) === charge.commandId) continue;
      if (charge.recoveryUntilTick === undefined) this.recover(charge, tick);
      if (charge.recoveryUntilTick! <= tick) this.attempts.delete(id);
    }
    for (const [entity, commandId] of intents) {
      const previous = this.attempts.get(entity.entityId);
      if (previous) {
        // A replacement during recovery may move normally, but never becomes a queued charge.
        previous.commandId = commandId;
        continue;
      }
      const condition = entity.condition!;
      entity.condition = {
        ...condition,
        stamina: Math.max(0, condition.stamina - COMMITMENT_STAMINA),
      };
      this.attempts.set(entity.entityId, {
        entity,
        commandId,
        distanceMeters: 0,
        speedMetersPerSecond: 0,
        headingX: 0,
        headingZ: 0,
      });
    }
  }

  stepAllowance(entityId: string, baseStep: number, tick: number): number {
    const charge = this.attempts.get(entityId);
    if (!charge) return baseStep;
    if (charge.recoveryUntilTick !== undefined)
      return charge.recoveryUntilTick > tick ? baseStep * 0.72 : baseStep;
    const strength = readiness(charge.entity).weaponControl;
    const buildup = Math.min(1, charge.distanceMeters / BUILD_UP_METERS);
    return baseStep * (1 + (MAX_APPROACH_MULTIPLIER - 1) * buildup * (0.32 + 0.68 * strength));
  }

  /** A stopped sweep consumes the attempt. A turn discards the old run-up. */
  finishMovement(
    entityId: string,
    sweep: Segment | undefined,
    tick: number,
    groundDistanceMeters?: number,
  ): void {
    const charge = this.attempts.get(entityId);
    if (!charge || charge.recoveryUntilTick !== undefined) return;
    if (!sweep) {
      this.recover(charge, tick);
      return;
    }
    const dx = sweep.to.x - sweep.from.x;
    const dz = sweep.to.z - sweep.from.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= 1e-9) {
      this.recover(charge, tick);
      return;
    }

    const headingX = dx / distance;
    const headingZ = dz / distance;
    if (headingX * charge.headingX + headingZ * charge.headingZ < MIN_FORWARD_DOT)
      charge.distanceMeters = 0;
    charge.headingX = headingX;
    charge.headingZ = headingZ;
    const travelled = groundDistanceMeters ?? distance;
    charge.distanceMeters += travelled;
    charge.speedMetersPerSecond = travelled * TICK_HZ;
  }

  effortDistanceMultiplier(entityId: string): number {
    const charge = this.attempts.get(entityId);
    return charge && charge.recoveryUntilTick === undefined ? 3.4 : 1;
  }

  isRecovering(entityId: string, tick: number): boolean {
    const recoveryUntilTick = this.attempts.get(entityId)?.recoveryUntilTick;
    return recoveryUntilTick !== undefined && recoveryUntilTick > tick;
  }

  hasActiveAttempt(entityId: string, tick: number): boolean {
    const charge = this.attempts.get(entityId);
    return (
      charge !== undefined &&
      (charge.recoveryUntilTick === undefined || charge.recoveryUntilTick > tick)
    );
  }

  allowsRest(entityId: string, tick: number): boolean {
    return !this.hasActiveAttempt(entityId, tick);
  }

  bodyContact(attacker: LivingEntity, contact: PositionMeters): BodyContact | undefined {
    const charge = this.attempts.get(attacker.entityId);
    if (!charge || charge.recoveryUntilTick !== undefined) return undefined;
    const dx = contact.x - attacker.positionMeters.x;
    const dz = contact.z - attacker.positionMeters.z;
    const towardContact =
      (dx * charge.headingX + dz * charge.headingZ) / Math.max(1e-9, Math.hypot(dx, dz));
    const strength = readiness(attacker);
    const speed = charge.speedMetersPerSecond;
    const bonus =
      towardContact >= MIN_FORWARD_DOT && charge.distanceMeters >= 0.8
        ? Math.min(
            MAX_SEVERITY_BONUS,
            Math.max(0, speed - MIN_CONTACT_SPEED) *
              0.12 *
              ((BODY_MASS_KILOGRAMS + strength.totalMassKilograms) / 80) *
              strength.weaponControl,
          )
        : 0;
    return { speedMetersPerSecond: speed, severityBonus: bonus };
  }

  finishImpact(entityId: string, tick: number, bodyContact?: BodyContact): void {
    const charge = this.attempts.get(entityId);
    if (!charge || charge.recoveryUntilTick !== undefined) return;
    charge.bodyContact = bodyContact;
    this.recover(charge, tick);
  }

  observe(factionId: string, tick: number): InfantryChargeObservation[] {
    const visible: InfantryChargeObservation[] = [];
    for (const [entityId, charge] of this.attempts) {
      const { entity, recoveryUntilTick } = charge;
      if (
        entity.factionId !== factionId ||
        entity.condition?.incapacitated ||
        (recoveryUntilTick !== undefined && recoveryUntilTick <= tick)
      )
        continue;
      const strength = readiness(entity);
      visible.push({
        entityId,
        phase: recoveryUntilTick === undefined ? 'approach' : 'recovery',
        distanceMeters: charge.distanceMeters,
        speedMetersPerSecond: charge.speedMetersPerSecond,
        readiness: strength.weaponControl,
        effectiveMassKilograms: BODY_MASS_KILOGRAMS + strength.totalMassKilograms,
        ...(recoveryUntilTick !== undefined ? { recoveryUntilTick } : {}),
        ...(charge.bodyContact ? { bodyContact: charge.bodyContact } : {}),
      });
    }
    return visible;
  }

  private recover(charge: Charge, tick: number): void {
    charge.speedMetersPerSecond = 0;
    charge.recoveryUntilTick = tick + RECOVERY_TICKS;
  }
}
