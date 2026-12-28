import type {
  AnimalContact,
  AnimalReplayState,
  PackGear,
  PackPosture,
  PositionMeters,
} from '../../contracts/src/index.js';
import {
  animalProfile,
  ANIMAL_LOW_POSE_DROP_FRACTION,
  DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS,
  type AnimalProfile,
} from './animalProfiles.js';
import {
  pointSightIsClear,
  type DynamicSightConditions,
  type VisibilityGeometry,
  type VisualFrame,
} from './perception.js';

/** Personal animal sight is used for behaviour and stays outside human faction sight unions. */
export function animalSeesPoint(
  animal: AnimalReplayState,
  profile: AnimalProfile,
  point: PositionMeters,
  geometry: VisibilityGeometry,
  ambientSightRangeMeters: number,
  dynamicSight?: DynamicSightConditions,
  ignoredVolumeId?: string,
  posture?: PackPosture,
): boolean {
  if (animal.activity === 'incapacitated') return false;
  const ambientRange = Math.min(profile.sightRangeMeters, ambientSightRangeMeters);
  const range = Math.min(
    profile.sightRangeMeters,
    dynamicSight?.sightRangeAt(point, ambientRange) ?? ambientRange,
  );
  const dx = point.x - animal.positionMeters.x;
  const dz = point.z - animal.positionMeters.z;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared > range * range) return false;
  const forward = dx * Math.sin(animal.facingRadians) + dz * Math.cos(animal.facingRadians);
  const boundary = Math.sqrt(distanceSquared) * Math.cos(profile.horizontalFieldOfViewRadians / 2);
  if (forward < boundary - 1e-12) return false;
  const eye = {
    ...animal.positionMeters,
    y:
      animal.positionMeters.y +
      profile.eyeHeightMeters -
      (posture === 'kneeling'
        ? profile.body.withersHeightMeters * ANIMAL_LOW_POSE_DROP_FRACTION
        : 0),
  };
  return pointSightIsClear(eye, point, geometry, dynamicSight, ignoredVolumeId);
}

/** Projects the public pose only, with memory frozen at the last observed tick. */
export function animalSeenAt(
  animal: AnimalReplayState,
  seesPoint: (point: PositionMeters) => boolean,
  posture?: PackPosture,
): boolean {
  const profile = animalProfile(animal.profileId);
  const bodyDrop =
    posture === 'kneeling' ? profile.body.withersHeightMeters * ANIMAL_LOW_POSE_DROP_FRACTION : 0;
  const heights =
    animal.activity === 'incapacitated'
      ? [profile.body.withersHeightMeters * 0.25]
      : profile.targetSampleHeightsMeters;
  return heights.some((height) =>
    seesPoint({
      ...animal.positionMeters,
      y: animal.positionMeters.y + Math.max(0, height - bodyDrop),
    }),
  );
}

export class AnimalContactMemory {
  private readonly contacts = new Map<string, Map<string, AnimalContact>>();

  capture(
    factionIds: Iterable<string>,
    frame: VisualFrame,
    animals: readonly AnimalReplayState[],
    ownerByAnimal?: ReadonlyMap<string, string>,
    packGearByAnimal?: ReadonlyMap<string, PackGear>,
  ): void {
    if (!animals.length) return;
    for (const factionId of factionIds) {
      const memory = this.contacts.get(factionId) ?? new Map<string, AnimalContact>();
      for (const animal of animals) {
        const profile = animalProfile(animal.profileId);
        const { positionMeters, activity } = animal;
        const own = ownerByAnimal?.get(animal.entityId) === factionId;
        const packGear = packGearByAnimal?.get(animal.entityId);
        const visible =
          own ||
          animalSeenAt(
            animal,
            (point) => frame.factionSeesPoint(factionId, point),
            packGear?.posture,
          );
        if (visible) {
          memory.set(animal.entityId, {
            entityId: animal.entityId,
            profileId: animal.profileId,
            species: profile.species,
            body: packGear?.loaded
              ? { ...profile.body, clearanceRadiusMeters: DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS }
              : profile.body,
            positionMeters: { ...positionMeters },
            facingRadians: animal.facingRadians,
            activity,
            gait: animal.gait,
            speedMetersPerSecond: animal.speedMetersPerSecond,
            ...(packGear ? { packGear: { ...packGear } } : {}),
            observedTick: frame.tick,
            visibility: 'visible',
            ...(own && profile.species === 'horse'
              ? {
                  ownHorseCondition: {
                    staminaFraction: animal.staminaFraction,
                    fearFraction: animal.fearFraction,
                    injuryFraction: animal.injuryFraction,
                  },
                }
              : {}),
          });
        } else {
          const previous = memory.get(animal.entityId);
          if (previous?.visibility === 'visible') {
            const lastSeen = { ...previous, visibility: 'last-seen' as const };
            delete lastSeen.ownHorseCondition;
            memory.set(animal.entityId, lastSeen);
          }
        }
      }
      this.contacts.set(factionId, memory);
    }
  }

  contactsForFaction(factionId: string): AnimalContact[] {
    return [...(this.contacts.get(factionId)?.values() ?? [])].sort((left, right) =>
      left.entityId < right.entityId ? -1 : left.entityId > right.entityId ? 1 : 0,
    );
  }
}
