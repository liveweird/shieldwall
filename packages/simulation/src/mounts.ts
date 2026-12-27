import {
  TICK_HZ,
  type AnimalReplayState,
  type GroundPointMeters,
  type LivingEntity,
  type MountAssociation,
} from '../../contracts/src/index.js';
import { animalProfile } from './animalProfiles.js';
import { resolveEquipment } from './equipment.js';
import { canFollowOrders } from './morale.js';

export const MOUNT_DISTANCE_METERS = 2.4;
export const SEATED_ELEVATION_METERS = 0.45;
export const MAX_BOARDING_SPEED_METERS_PER_SECOND = 0.35;

export function riderCanMount(rider: LivingEntity): boolean {
  return rider.capabilities.includes('mount-horse') && canFollowOrders(rider);
}

export function horseAcceptsRider(horse: AnimalReplayState): boolean {
  const { condition, species } = animalProfile(horse.profileId);
  return (
    species === 'horse' &&
    horse.injuryFraction < condition.incapacityInjuryFraction &&
    horse.fearFraction < condition.flightFearFraction
  );
}

export function riderLoadKilograms(rider: LivingEntity): number {
  const equipment = rider.equipment && resolveEquipment(rider.equipment, rider.ammunition);
  return 74 + (equipment?.totalMassKilograms ?? 0);
}

export function seatRider(rider: LivingEntity, horse: AnimalReplayState): void {
  rider.positionMeters = {
    ...horse.positionMeters,
    y: horse.positionMeters.y + SEATED_ELEVATION_METERS,
  };
  rider.facingRadians = horse.facingRadians;
}

export function mountTransition(
  riderEntityId: string,
  horseEntityId: string,
  phase: 'mounting' | 'dismounting',
  tick: number,
): MountAssociation {
  return {
    riderEntityId,
    horseEntityId,
    phase,
    completeTick: tick + Math.ceil(TICK_HZ * (phase === 'mounting' ? 0.8 : 0.6)),
  };
}

/** Leave room for the widest pair, including when a group reforms from foot spacing. */
export function mountedSlot(
  center: GroundPointMeters,
  facing: number,
  index: number,
  files: number,
  hasInfantry: boolean,
  footDepthMeters = 0,
): GroundPointMeters {
  const spacing = 2.7;
  const side = ((index % files) - (files - 1) / 2) * spacing;
  const back = (Math.floor(index / files) + (hasInfantry ? 1 : 0)) * spacing + footDepthMeters;
  return {
    x: center.x + Math.cos(facing) * side - Math.sin(facing) * back,
    z: center.z - Math.sin(facing) * side - Math.cos(facing) * back,
  };
}
