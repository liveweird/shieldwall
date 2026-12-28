import type {
  PositionMeters,
  VehicleBodyDimensions,
  VehicleProfileId,
  VehicleStatus,
} from '../../contracts/src/index.js';
import { obstacleContact } from './meleeGeometry.js';
import type { DynamicSightConditions } from './perception.js';
import { VEHICLE_WRECK_HEIGHT_METERS } from './vehiclePlanning.js';
import { vehicleProfile } from './vehicleProfiles.js';

/** Snapshot moving bodies outside the cached cover and terrain geometry. */
export interface VehicleSightPose {
  readonly vehicleId: string;
  readonly profileId: VehicleProfileId;
  readonly body?: VehicleBodyDimensions;
  readonly positionMeters: PositionMeters;
  readonly facingRadians: number;
  readonly status: VehicleStatus;
}

export type VehicleSightInput = VehicleSightPose;

export function vehicleSightConditions<T extends VehicleSightPose>(
  vehicles: readonly T[],
  existing?: DynamicSightConditions,
): DynamicSightConditions | undefined {
  if (!vehicles.length) return existing;
  const occluders = vehicles.map((vehicle) => {
    const { vehicleId, profileId, positionMeters, facingRadians, status } = vehicle;
    const body = 'body' in vehicle && vehicle.body ? vehicle.body : vehicleProfile(profileId).body;
    const bounds = {
      minX: -body.widthMeters / 2,
      maxX: body.widthMeters / 2,
      minZ: -body.lengthMeters / 2,
      maxZ: body.lengthMeters / 2,
    };
    const heightMeters = status === 'destroyed' ? VEHICLE_WRECK_HEIGHT_METERS : body.heightMeters;
    const obstacle = { obstacleId: vehicleId, boundsMeters: bounds, heightMeters };
    const { x, y, z } = positionMeters;
    const sine = Math.sin(facingRadians);
    const cosine = Math.cos(facingRadians);
    const toLocal = (point: PositionMeters): PositionMeters => ({
      x: (point.x - x) * cosine - (point.z - z) * sine,
      y: point.y - y,
      z: (point.x - x) * sine + (point.z - z) * cosine,
    });

    return (from: PositionMeters, to: PositionMeters): boolean => {
      const target = toLocal(to);
      if (
        target.y >= 0 &&
        target.y <= heightMeters &&
        target.x >= bounds.minX &&
        target.x <= bounds.maxX &&
        target.z >= bounds.minZ &&
        target.z <= bounds.maxZ
      )
        return false;
      const hit = obstacleContact({ from: toLocal(from), to: target }, obstacle);
      return hit !== undefined && hit.distanceFraction < 1 - 1e-9;
    };
  });

  return {
    sightRangeAt: (subject, ambient) => existing?.sightRangeAt(subject, ambient) ?? ambient,
    blocksVision: (from, to, ignoredVolumeId) =>
      (existing?.blocksVision(from, to, ignoredVolumeId) ?? false) ||
      occluders.some((blocks) => blocks(from, to)),
  };
}
