import type {
  PositionMeters,
  VehicleContact,
  VehicleReplayState,
} from '../../contracts/src/index.js';
import type { VisualFrame } from './perception.js';
import { VEHICLE_WRECK_HEIGHT_METERS } from './vehiclePlanning.js';
import { vehicleProfile } from './vehicleProfiles.js';

export function vehicleSeenAt(
  vehicle: VehicleReplayState,
  seesPoint: (point: PositionMeters) => boolean,
): boolean {
  const body = vehicleProfile(vehicle.profileId).body;
  const heights =
    vehicle.status === 'destroyed'
      ? [VEHICLE_WRECK_HEIGHT_METERS * 0.5, VEHICLE_WRECK_HEIGHT_METERS]
      : [body.wheelRadiusMeters, body.heightMeters * 0.7, body.heightMeters];
  return heights.some((height) =>
    seesPoint({ ...vehicle.positionMeters, y: vehicle.positionMeters.y + height }),
  );
}

/** Projects owned vehicles continuously and freezes enemy memory at its last visible pose. */
export class VehicleContactMemory {
  private readonly contacts = new Map<string, Map<string, VehicleContact>>();

  capture(
    factionIds: Iterable<string>,
    frame: VisualFrame,
    vehicles: readonly VehicleReplayState[],
  ): void {
    for (const factionId of factionIds) {
      const memory = this.contacts.get(factionId) ?? new Map<string, VehicleContact>();
      for (const vehicle of vehicles) {
        const own = vehicle.factionId === factionId;
        const visible =
          own || vehicleSeenAt(vehicle, (point) => frame.factionSeesPoint(factionId, point));
        if (visible) {
          memory.set(vehicle.vehicleId, {
            vehicleId: vehicle.vehicleId,
            factionId: vehicle.factionId,
            profileId: vehicle.profileId,
            body: vehicleProfile(vehicle.profileId).body,
            positionMeters: { ...vehicle.positionMeters },
            facingRadians: vehicle.facingRadians,
            speedMetersPerSecond: vehicle.speedMetersPerSecond,
            status: vehicle.status,
            observedTick: frame.tick,
            visibility: 'visible',
            ...(own
              ? {
                  ownVehicleCondition: {
                    integrityFraction: vehicle.integrityFraction,
                    cargoMassKilograms: vehicle.cargoMassKilograms,
                    cargoConditionFraction: vehicle.cargoConditionFraction,
                  },
                }
              : {}),
          });
        } else {
          const previous = memory.get(vehicle.vehicleId);
          if (previous?.visibility === 'visible') {
            const lastSeen = { ...previous, visibility: 'last-seen' as const };
            delete lastSeen.ownVehicleCondition;
            memory.set(vehicle.vehicleId, lastSeen);
          }
        }
      }
      this.contacts.set(factionId, memory);
    }
  }

  contactsForFaction(factionId: string): VehicleContact[] {
    return [...(this.contacts.get(factionId)?.values() ?? [])].sort((a, b) =>
      a.vehicleId.localeCompare(b.vehicleId),
    );
  }
}
