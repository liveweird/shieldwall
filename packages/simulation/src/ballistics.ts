import type { PositionMeters, VelocityMetersPerSecond } from '../../contracts/src/index.js';
import { RANGED_PROFILE } from './rangedProfiles.js';

/** Low ballistic solution against a fixed aim point, with gravity in metres/seconds. */
export function lowArcVelocity(
  origin: PositionMeters,
  target: PositionMeters,
  speed: number,
): VelocityMetersPerSecond | undefined {
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-6 || speed <= 0) return undefined;
  const height = target.y - origin.y;
  const gravity = RANGED_PROFILE.gravityMetersPerSecondSquared;
  const speedSquared = speed * speed;
  const discriminant =
    speedSquared ** 2 - gravity * (gravity * distance ** 2 + 2 * height * speedSquared);
  if (discriminant < 0) return undefined;
  // Rationalized low-angle root avoids cancellation for short, level shots.
  const tangent =
    (gravity * distance ** 2 + 2 * height * speedSquared) /
    (distance * (speedSquared + Math.sqrt(discriminant)));
  const horizontalSpeed = speed / Math.hypot(1, tangent);
  return {
    x: (dx / distance) * horizontalSpeed,
    y: horizontalSpeed * tangent,
    z: (dz / distance) * horizontalSpeed,
  };
}

/** Angular error rotates the launch rather than steering an arrow in flight. */
export function disperseVelocity(
  velocity: VelocityMetersPerSecond,
  yawOffsetRadians: number,
  pitchOffsetRadians: number,
): VelocityMetersPerSecond {
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const yaw = Math.atan2(velocity.x, velocity.z) + yawOffsetRadians;
  const pitch = Math.atan2(velocity.y, Math.hypot(velocity.x, velocity.z)) + pitchOffsetRadians;
  const horizontal = speed * Math.cos(pitch);
  return {
    x: Math.sin(yaw) * horizontal,
    y: Math.sin(pitch) * speed,
    z: Math.cos(yaw) * horizontal,
  };
}

export function ballisticStep(
  position: PositionMeters,
  velocity: VelocityMetersPerSecond,
  seconds: number,
): { position: PositionMeters; velocity: VelocityMetersPerSecond } {
  const gravity = RANGED_PROFILE.gravityMetersPerSecondSquared;
  return {
    position: {
      x: position.x + velocity.x * seconds,
      y: position.y + velocity.y * seconds - (gravity * seconds ** 2) / 2,
      z: position.z + velocity.z * seconds,
    },
    velocity: { ...velocity, y: velocity.y - gravity * seconds },
  };
}
