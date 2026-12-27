import type {
  ArenaObstacle,
  GroundPointMeters,
  VehicleContact,
  VehicleProfileId,
} from '../../contracts/src/index.js';
import type { TerrainTraversalProfile } from './terrainProfiles.js';
import { vehicleProfile } from './vehicleProfiles.js';

export const VEHICLE_WRECK_HEIGHT_METERS = 0.3;
export const HARNESS_DISTANCE_METERS = 3;

interface DraftPose {
  readonly positionMeters: GroundPointMeters;
  readonly facingRadians: number;
}

export function normalizedFacing(value: number): number {
  const full = Math.PI * 2;
  const normalized = value % full;
  return normalized < 0 ? normalized + full : normalized;
}

export function shortestTurn(from: number, to: number): number {
  const full = Math.PI * 2;
  let delta = normalizedFacing(to) - normalizedFacing(from);
  if (delta > Math.PI) delta -= full;
  if (delta < -Math.PI) delta += full;
  return delta;
}

export function centerBehindHorse(
  horse: GroundPointMeters,
  facingRadians: number,
  hitchOffsetMeters: number,
): GroundPointMeters {
  return {
    x: horse.x - Math.sin(facingRadians) * hitchOffsetMeters,
    z: horse.z - Math.cos(facingRadians) * hitchOffsetMeters,
  };
}

/** Match the parked hitch with the horse's position and facing. */
export function draftHitchIsAligned(
  horse: DraftPose,
  vehicle: DraftPose,
  hitchOffsetMeters: number,
): boolean {
  const expected = centerBehindHorse(horse.positionMeters, horse.facingRadians, hitchOffsetMeters);
  return (
    Math.hypot(expected.x - vehicle.positionMeters.x, expected.z - vehicle.positionMeters.z) <=
      0.35 && Math.abs(shortestTurn(vehicle.facingRadians, horse.facingRadians)) <= 0.05
  );
}

export function draftRouteTraversalProfile(
  profileId: VehicleProfileId,
  horseClearanceRadiusMeters: number,
): TerrainTraversalProfile {
  const { body, traversal } = vehicleProfile(profileId);
  return {
    ...traversal,
    radiusMeters: Math.max(
      horseClearanceRadiusMeters,
      Math.hypot(body.lengthMeters / 2, body.widthMeters / 2),
    ),
  };
}

/** Parked bodies provide known route geometry while a faction can see their positions. */
export function observedParkedVehicleObstacles(
  contacts: readonly VehicleContact[],
): ArenaObstacle[] {
  return contacts
    .filter(
      ({ visibility, speedMetersPerSecond }) =>
        visibility === 'visible' && speedMetersPerSecond === 0,
    )
    .map(({ vehicleId, positionMeters, body, status }) => {
      const radius = Math.hypot(body.lengthMeters / 2, body.widthMeters / 2);
      return {
        obstacleId: `vehicle:${vehicleId}`,
        boundsMeters: {
          minX: positionMeters.x - radius,
          maxX: positionMeters.x + radius,
          minZ: positionMeters.z - radius,
          maxZ: positionMeters.z + radius,
        },
        baseElevationMeters: positionMeters.y,
        heightMeters: status === 'destroyed' ? VEHICLE_WRECK_HEIGHT_METERS : body.heightMeters,
      };
    });
}
