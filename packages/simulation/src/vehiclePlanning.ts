import type { ArenaObstacle, VehicleContact, VehicleProfileId } from '../../contracts/src/index.js';
import type { TerrainTraversalProfile } from './terrainProfiles.js';
import { vehicleProfile } from './vehicleProfiles.js';

export const VEHICLE_WRECK_HEIGHT_METERS = 0.3;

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
