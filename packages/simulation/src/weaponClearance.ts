import type { MeleeWeaponProfile, PositionMeters } from '../../contracts/src/index.js';
import type { Segment3 } from './meleeGeometry.js';

const SWING_ANGLES: Readonly<Record<MeleeWeaponProfile['kind'], readonly number[]>> = {
  spear: [],
  dagger: [],
  sword: [Math.PI / 5, Math.PI / 10],
  axe: [Math.PI / 3, Math.PI / 4, Math.PI / 6, Math.PI / 12],
};

function rotateAroundHand(segment: Segment3, radians: number): PositionMeters {
  const dx = segment.to.x - segment.from.x;
  const dz = segment.to.z - segment.from.z;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return {
    x: segment.from.x + dx * cosine + dz * sine,
    y: segment.to.y,
    z: segment.from.z + dz * cosine - dx * sine,
  };
}

/** Pre-delivery clearance of a right-handed swing around its current, reach-limited hand ray. */
export function weaponClearanceSegments(
  kind: MeleeWeaponProfile['kind'],
  delivery: Segment3,
): readonly Segment3[] {
  const startAngles = SWING_ANGLES[kind];
  if (
    startAngles.length === 0 ||
    (delivery.from.x === delivery.to.x && delivery.from.z === delivery.to.z)
  )
    return [];
  const positions = startAngles.map((angle) => rotateAroundHand(delivery, angle));
  const segments: Segment3[] = [{ from: delivery.from, to: positions[0] }];
  for (let index = 0; index < positions.length; index += 1) {
    segments.push({ from: positions[index], to: positions[index + 1] ?? delivery.to });
  }
  return segments;
}
