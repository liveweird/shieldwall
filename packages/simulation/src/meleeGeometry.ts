import type {
  AnimalReplayState,
  ArenaObstacle,
  LivingEntity,
  PositionMeters,
  WoundRegion,
} from '../../contracts/src/index.js';
import { getShieldProfile } from './equipment.js';
import { characterReadiness } from './characterCondition.js';

import { isRampSolid, rampTopElevation } from './rampGeometry.js';

const EPSILON = 1e-8;

export interface Segment3 {
  readonly from: PositionMeters;
  readonly to: PositionMeters;
}

export interface GeometryContact {
  readonly distanceFraction: number;
  readonly position: PositionMeters;
}

export interface BodyContact extends GeometryContact {
  readonly region: WoundRegion;
}

interface Sphere {
  readonly center: PositionMeters;
  readonly radius: number;
  readonly region: WoundRegion;
}

function firstSphereContact(
  segment: Segment3,
  spheres: readonly Sphere[],
): BodyContact | undefined {
  let first: BodyContact | undefined;
  for (const sphere of spheres) {
    const contact = segmentSphere(segment, sphere);
    if (contact && (!first || contact.distanceFraction < first.distanceFraction))
      first = { ...contact, region: sphere.region };
  }
  return first;
}

function pointAt(segment: Segment3, fraction: number): PositionMeters {
  return {
    x: segment.from.x + (segment.to.x - segment.from.x) * fraction,
    y: segment.from.y + (segment.to.y - segment.from.y) * fraction,
    z: segment.from.z + (segment.to.z - segment.from.z) * fraction,
  };
}

/** Preserve the committed direction while limiting delivery to physical weapon reach. */
export function clipSegmentToLength(segment: Segment3, maximumLengthMeters: number): Segment3 {
  const dx = segment.to.x - segment.from.x;
  const dy = segment.to.y - segment.from.y;
  const dz = segment.to.z - segment.from.z;
  const length = Math.hypot(dx, dy, dz);
  if (length <= maximumLengthMeters || length <= EPSILON) return segment;
  return { from: segment.from, to: pointAt(segment, maximumLengthMeters / length) };
}

function segmentSphere(
  segment: Segment3,
  sphere: Pick<Sphere, 'center' | 'radius'>,
): GeometryContact | undefined {
  const dx = segment.to.x - segment.from.x;
  const dy = segment.to.y - segment.from.y;
  const dz = segment.to.z - segment.from.z;
  const ox = segment.from.x - sphere.center.x;
  const oy = segment.from.y - sphere.center.y;
  const oz = segment.from.z - sphere.center.z;
  const a = dx * dx + dy * dy + dz * dz;
  if (a <= EPSILON) return undefined;
  const b = 2 * (ox * dx + oy * dy + oz * dz);
  const c = ox * ox + oy * oy + oz * oz - sphere.radius * sphere.radius;
  if (c <= 0) return { distanceFraction: 0, position: segment.from };
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return undefined;
  const root = Math.sqrt(discriminant);
  const fraction = (-b - root) / (2 * a);
  if (fraction < -EPSILON || fraction > 1 + EPSILON) return undefined;
  const bounded = Math.min(1, Math.max(0, fraction));
  return { distanceFraction: bounded, position: pointAt(segment, bounded) };
}

export function sphereContact(
  segment: Segment3,
  center: PositionMeters,
  radius: number,
): GeometryContact | undefined {
  return segmentSphere(segment, { center, radius });
}

type BodyPose = Pick<LivingEntity, 'positionMeters' | 'facingRadians'>;

function bodySpheres(entity: BodyPose): readonly Sphere[] {
  const { x, y, z } = entity.positionMeters;
  const rightX = Math.cos(entity.facingRadians);
  const rightZ = -Math.sin(entity.facingRadians);
  return [
    { center: { x, y: y + 1.62, z }, radius: 0.18, region: 'head' },
    { center: { x, y: y + 1.18, z }, radius: 0.33, region: 'torso' },
    {
      center: { x: x - rightX * 0.33, y: y + 1.17, z: z - rightZ * 0.33 },
      radius: 0.18,
      region: 'left-arm',
    },
    {
      center: { x: x + rightX * 0.33, y: y + 1.17, z: z + rightZ * 0.33 },
      radius: 0.18,
      region: 'right-arm',
    },
    {
      center: { x: x - rightX * 0.13, y: y + 0.55, z: z - rightZ * 0.13 },
      radius: 0.2,
      region: 'left-leg',
    },
    {
      center: { x: x + rightX * 0.13, y: y + 0.55, z: z + rightZ * 0.13 },
      radius: 0.2,
      region: 'right-leg',
    },
  ];
}

/** Damage volumes follow equine anatomy and are independent of navigation clearance. */
function horseBodySpheres(
  horse: Pick<AnimalReplayState, 'positionMeters' | 'facingRadians'>,
): readonly Sphere[] {
  const { x, y, z } = horse.positionMeters;
  const fx = Math.sin(horse.facingRadians);
  const fz = Math.cos(horse.facingRadians);
  return [
    { center: { x, y: y + 0.88, z }, radius: 0.46, region: 'torso' },
    {
      center: { x: x + fx * 0.68, y: y + 1.16, z: z + fz * 0.68 },
      radius: 0.26,
      region: 'head',
    },
    {
      center: { x: x + fx * 0.4, y: y + 0.52, z: z + fz * 0.4 },
      radius: 0.24,
      region: 'left-leg',
    },
    {
      center: { x: x - fx * 0.48, y: y + 0.48, z: z - fz * 0.48 },
      radius: 0.24,
      region: 'right-leg',
    },
  ];
}

/** Low canine damage volumes follow the dog-v1 rig rather than its navigation envelope. */
function dogBodySpheres(
  dog: Pick<AnimalReplayState, 'positionMeters' | 'facingRadians'>,
): readonly Sphere[] {
  const { x, y, z } = dog.positionMeters;
  const fx = Math.sin(dog.facingRadians);
  const fz = Math.cos(dog.facingRadians);
  const rightX = Math.cos(dog.facingRadians);
  const rightZ = -Math.sin(dog.facingRadians);
  return [
    { center: { x, y: y + 0.42, z }, radius: 0.27, region: 'torso' },
    {
      center: { x: x + fx * 0.43, y: y + 0.59, z: z + fz * 0.43 },
      radius: 0.16,
      region: 'head',
    },
    {
      center: {
        x: x + fx * 0.19 - rightX * 0.1,
        y: y + 0.19,
        z: z + fz * 0.19 - rightZ * 0.1,
      },
      radius: 0.13,
      region: 'left-leg',
    },
    {
      center: {
        x: x - fx * 0.2 + rightX * 0.1,
        y: y + 0.18,
        z: z - fz * 0.2 + rightZ * 0.1,
      },
      radius: 0.13,
      region: 'right-leg',
    },
  ];
}

function animalBodySpheres(
  animal: Pick<AnimalReplayState, 'profileId' | 'positionMeters' | 'facingRadians'>,
): readonly Sphere[] {
  return animal.profileId === 'dog-v1' ? dogBodySpheres(animal) : horseBodySpheres(animal);
}

export function bodyContainsPoint(position: PositionMeters, entity: BodyPose): boolean {
  return bodySpheres(entity).some(
    ({ center, radius }) =>
      (position.x - center.x) ** 2 + (position.y - center.y) ** 2 + (position.z - center.z) ** 2 <=
      radius ** 2,
  );
}

export function bodyAimPoint(entity: LivingEntity, region: WoundRegion): PositionMeters {
  return bodySpheres(entity).find((sphere) => sphere.region === region)!.center;
}

/** Broad-phase envelope followed by actual reach to any standing anatomical sphere. */
export function bodyWithinReach(
  origin: PositionMeters,
  entity: BodyPose,
  reachMeters: number,
): boolean {
  // The furthest horizontal extent is an arm centre (0.33 m) plus its radius (0.18 m).
  if (horizontalDistance(origin, entity.positionMeters) > reachMeters + 0.51) return false;
  return bodySpheres(entity).some(
    ({ center, radius }) =>
      Math.hypot(center.x - origin.x, center.y - origin.y, center.z - origin.z) <=
      reachMeters + radius,
  );
}

export function firstBodyContact(segment: Segment3, entity: BodyPose): BodyContact | undefined {
  return firstSphereContact(segment, bodySpheres(entity));
}

export function horseBodyContainsPoint(
  position: PositionMeters,
  horse: Pick<AnimalReplayState, 'positionMeters' | 'facingRadians'>,
): boolean {
  return horseBodySpheres(horse).some(
    ({ center, radius }) =>
      (position.x - center.x) ** 2 + (position.y - center.y) ** 2 + (position.z - center.z) ** 2 <=
      radius ** 2,
  );
}

export function firstHorseBodyContact(
  segment: Segment3,
  horse: Pick<AnimalReplayState, 'positionMeters' | 'facingRadians'>,
): BodyContact | undefined {
  return firstSphereContact(segment, horseBodySpheres(horse));
}

export function firstAnimalBodyContact(
  segment: Segment3,
  animal: Pick<AnimalReplayState, 'profileId' | 'positionMeters' | 'facingRadians'>,
): BodyContact | undefined {
  return firstSphereContact(segment, animalBodySpheres(animal));
}

export function horseBodyWithinReach(
  origin: PositionMeters,
  horse: Pick<AnimalReplayState, 'positionMeters' | 'facingRadians'>,
  reachMeters: number,
): boolean {
  if (horizontalDistance(origin, horse.positionMeters) > reachMeters + 0.95) return false;
  return horseBodySpheres(horse).some(
    ({ center, radius }) =>
      Math.hypot(center.x - origin.x, center.y - origin.y, center.z - origin.z) <=
      reachMeters + radius,
  );
}

export function animalBodyWithinReach(
  origin: PositionMeters,
  animal: Pick<AnimalReplayState, 'profileId' | 'positionMeters' | 'facingRadians'>,
  reachMeters: number,
): boolean {
  const broadPhaseExtent = animal.profileId === 'dog-v1' ? 0.59 : 0.95;
  if (horizontalDistance(origin, animal.positionMeters) > reachMeters + broadPhaseExtent)
    return false;
  return animalBodySpheres(animal).some(
    ({ center, radius }) =>
      Math.hypot(center.x - origin.x, center.y - origin.y, center.z - origin.z) <=
      reachMeters + radius,
  );
}

export function horseAimPoint(
  horse: Pick<AnimalReplayState, 'positionMeters' | 'facingRadians'>,
): PositionMeters {
  return horseBodySpheres(horse)[0].center;
}

export function animalAimPoint(
  animal: Pick<AnimalReplayState, 'profileId' | 'positionMeters' | 'facingRadians'>,
): PositionMeters {
  return animalBodySpheres(animal)[0].center;
}

/** Fallen warriors retain a low strike obstruction matching their continued foot collision. */
export function fallenBodyContact(
  segment: Segment3,
  entity: Pick<BodyPose, 'positionMeters'>,
): GeometryContact | undefined {
  return segmentSphere(segment, {
    center: {
      x: entity.positionMeters.x,
      y: entity.positionMeters.y + 0.24,
      z: entity.positionMeters.z,
    },
    radius: 0.3,
  });
}

export function shieldIsStowed({ weaponState }: Pick<LivingEntity, 'weaponState'>): boolean {
  return weaponState !== undefined && weaponState.mode !== 'melee';
}

/** Condition-dependent frontal shield coverage, or the physical stowed disc. */
export function shieldCoverageRadius(entity: LivingEntity): number {
  if (!entity.equipment || entity.equipment.shieldMissing || !entity.condition) return 0;
  const profile = getShieldProfile(entity.equipment.shieldProfileId);
  if (!profile) return 0;
  if (shieldIsStowed(entity)) return profile.diameterMeters / 2;
  const readiness = characterReadiness(entity.equipment, entity.condition, entity.ammunition);
  return (
    (profile.diameterMeters / 2) *
    Math.max(0.55, Math.min(1, 0.55 + readiness.shieldControl * 0.45))
  );
}

/** Segment against a finite, facing-oriented shield disc. */
export function shieldContact(
  segment: Segment3,
  entity: LivingEntity,
  coverageRadiusMeters = 0.45,
): GeometryContact | undefined {
  const shield = entity.equipment?.shieldProfileId;
  if (!shield || entity.equipment?.shieldMissing) return undefined;
  const stowed = shieldIsStowed(entity);
  const braced = !stowed && entity.shieldBraced === true;
  const profile = braced || stowed ? getShieldProfile(shield) : undefined;
  if ((braced || stowed) && !profile) return undefined;
  const physicalRadius = profile ? profile.diameterMeters / 2 : coverageRadiusMeters;
  const coverage = Math.min(coverageRadiusMeters, physicalRadius);
  const fx = Math.sin(entity.facingRadians);
  const fz = Math.cos(entity.facingRadians);
  const rightX = Math.cos(entity.facingRadians);
  const rightZ = -Math.sin(entity.facingRadians);
  const center = stowed
    ? {
        x: entity.positionMeters.x - fx * 0.4,
        y: entity.positionMeters.y + 1.16,
        z: entity.positionMeters.z - fz * 0.4,
      }
    : braced
      ? {
          x: entity.positionMeters.x + fx * 0.42 - rightX * 0.17,
          y: entity.positionMeters.y + 1.16,
          z: entity.positionMeters.z + fz * 0.42 - rightZ * 0.17,
        }
      : {
          x: entity.positionMeters.x + fx * 0.36,
          y: entity.positionMeters.y + 1.15,
          z: entity.positionMeters.z + fz * 0.36,
        };
  const dx = segment.to.x - segment.from.x;
  const dz = segment.to.z - segment.from.z;
  const denominator = dx * fx + dz * fz;
  if (Math.abs(denominator) <= EPSILON) return undefined;
  const fraction =
    ((center.x - segment.from.x) * fx + (center.z - segment.from.z) * fz) / denominator;
  if (fraction < -EPSILON || fraction > 1 + EPSILON) return undefined;
  const position = pointAt(segment, Math.min(1, Math.max(0, fraction)));
  const radialX = position.x - center.x;
  const radialY = position.y - center.y;
  const radialZ = position.z - center.z;
  if (radialX * radialX + radialY * radialY + radialZ * radialZ > coverage * coverage) {
    return undefined;
  }
  return { distanceFraction: fraction, position };
}

export function obstacleContact(
  segment: Segment3,
  obstacle: ArenaObstacle,
): GeometryContact | undefined {
  const bounds = obstacle.boundsMeters;
  const base = obstacle.baseElevationMeters ?? 0;
  const axes: readonly [number, number, number, number][] = [
    [segment.from.x, segment.to.x - segment.from.x, bounds.minX, bounds.maxX],
    [segment.from.y, segment.to.y - segment.from.y, base, base + obstacle.heightMeters],
    [segment.from.z, segment.to.z - segment.from.z, bounds.minZ, bounds.maxZ],
  ];
  let enter = 0;
  let exit = 1;
  for (const [origin, direction, minimum, maximum] of axes) {
    if (Math.abs(direction) <= EPSILON) {
      if (origin < minimum || origin > maximum) return undefined;
      continue;
    }
    const a = (minimum - origin) / direction;
    const b = (maximum - origin) / direction;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter - exit > EPSILON) return undefined;
  }
  if (isRampSolid(obstacle)) {
    const start = segment.from.y - rampTopElevation(obstacle, segment.from);
    const finish = segment.to.y - rampTopElevation(obstacle, segment.to);
    const delta = finish - start;
    if (Math.abs(delta) <= EPSILON) {
      if (start > EPSILON) return undefined;
    } else {
      const crossing = -start / delta;
      if (delta > 0) exit = Math.min(exit, crossing);
      else enter = Math.max(enter, crossing);
      if (enter - exit > EPSILON) return undefined;
    }
  }
  if (enter < -EPSILON || enter > 1 + EPSILON) return undefined;
  const fraction = Math.min(1, Math.max(0, enter));
  return { distanceFraction: fraction, position: pointAt(segment, fraction) };
}

export function handPosition(entity: LivingEntity, lateralOffsetMeters: number): PositionMeters {
  const fx = Math.sin(entity.facingRadians);
  const fz = Math.cos(entity.facingRadians);
  const rx = Math.cos(entity.facingRadians);
  const rz = -Math.sin(entity.facingRadians);
  return {
    x: entity.positionMeters.x + fx * 0.22 + rx * lateralOffsetMeters,
    y: entity.positionMeters.y + 1.18,
    z: entity.positionMeters.z + fz * 0.22 + rz * lateralOffsetMeters,
  };
}

export function horizontalDistance(a: PositionMeters, b: PositionMeters): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

export function signedFacingDelta(entity: LivingEntity, target: PositionMeters): number {
  const desired = Math.atan2(
    target.x - entity.positionMeters.x,
    target.z - entity.positionMeters.z,
  );
  return Math.atan2(
    Math.sin(desired - entity.facingRadians),
    Math.cos(desired - entity.facingRadians),
  );
}
