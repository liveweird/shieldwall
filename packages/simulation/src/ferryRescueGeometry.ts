import type { GroundPointMeters, PositionMeters } from '../../contracts/src/index.js';
import type { FerryProfile } from './ferryProfiles.js';

const EPSILON = 1e-9;

export function ferryDeckPosition(
  positionMeters: PositionMeters,
  facingRadians: number,
  profile: FerryProfile,
  index: number,
): PositionMeters {
  const lateral = ((index % 2) - 0.5) * 0.8;
  const longitudinal = (Math.floor(index / 2) - 0.5) * 1.05;
  return {
    x:
      positionMeters.x + Math.cos(facingRadians) * lateral + Math.sin(facingRadians) * longitudinal,
    y: positionMeters.y + profile.deckElevationMeters,
    z:
      positionMeters.z - Math.sin(facingRadians) * lateral + Math.cos(facingRadians) * longitudinal,
  };
}

/** Returns the deck-edge point on a ferry's oriented hull that faces a target. */
export function ferryDeckEdgeToward(
  positionMeters: PositionMeters,
  facingRadians: number,
  profile: FerryProfile,
  target: GroundPointMeters,
): PositionMeters {
  const dx = target.x - positionMeters.x;
  const dz = target.z - positionMeters.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= EPSILON)
    throw new RangeError('A ferry deck edge requires a distinct target position.');
  const direction = { x: dx / distance, z: dz / distance };
  const forwardProjection = Math.abs(
    direction.x * Math.sin(facingRadians) + direction.z * Math.cos(facingRadians),
  );
  const lateralProjection = Math.abs(
    direction.x * Math.cos(facingRadians) - direction.z * Math.sin(facingRadians),
  );
  const forwardReach =
    forwardProjection <= EPSILON
      ? Number.POSITIVE_INFINITY
      : profile.body.lengthMeters / 2 / forwardProjection;
  const lateralReach =
    lateralProjection <= EPSILON
      ? Number.POSITIVE_INFINITY
      : profile.body.widthMeters / 2 / lateralProjection;
  const reach = Math.min(forwardReach, lateralReach);
  return {
    x: positionMeters.x + direction.x * reach,
    y: positionMeters.y + profile.deckElevationMeters,
    z: positionMeters.z + direction.z * reach,
  };
}

/** Tests a fixed-heading oriented hull sweep against a stationary oriented hull. */
export function ferryHullSweepOverlaps(
  from: PositionMeters,
  to: PositionMeters,
  movingFacingRadians: number,
  movingProfile: FerryProfile,
  stationaryPosition: PositionMeters,
  stationaryFacingRadians: number,
  stationaryProfile: FerryProfile,
  safetyMeters: number,
): boolean {
  const delta = {
    x: from.x - stationaryPosition.x,
    z: from.z - stationaryPosition.z,
  };
  const velocity = { x: to.x - from.x, z: to.z - from.z };
  const axes = [
    { x: Math.sin(movingFacingRadians), z: Math.cos(movingFacingRadians) },
    { x: Math.cos(movingFacingRadians), z: -Math.sin(movingFacingRadians) },
    { x: Math.sin(stationaryFacingRadians), z: Math.cos(stationaryFacingRadians) },
    { x: Math.cos(stationaryFacingRadians), z: -Math.sin(stationaryFacingRadians) },
  ];
  let entry = 0;
  let exit = 1;
  for (const axis of axes) {
    const limit =
      projectedHalfExtent(movingProfile, movingFacingRadians, axis) +
      projectedHalfExtent(stationaryProfile, stationaryFacingRadians, axis) +
      safetyMeters -
      EPSILON;
    const start = delta.x * axis.x + delta.z * axis.z;
    const rate = velocity.x * axis.x + velocity.z * axis.z;
    if (Math.abs(rate) <= EPSILON) {
      if (Math.abs(start) >= limit) return false;
      continue;
    }
    const first = (-limit - start) / rate;
    const second = (limit - start) / rate;
    entry = Math.max(entry, Math.min(first, second));
    exit = Math.min(exit, Math.max(first, second));
    if (entry >= exit - EPSILON) return false;
  }
  return entry < exit - EPSILON;
}

function projectedHalfExtent(
  profile: FerryProfile,
  facingRadians: number,
  axis: GroundPointMeters,
): number {
  return (
    (profile.body.lengthMeters / 2) *
      Math.abs(axis.x * Math.sin(facingRadians) + axis.z * Math.cos(facingRadians)) +
    (profile.body.widthMeters / 2) *
      Math.abs(axis.x * Math.cos(facingRadians) - axis.z * Math.sin(facingRadians))
  );
}
