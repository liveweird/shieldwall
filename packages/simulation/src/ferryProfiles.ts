export interface FerryProfile {
  readonly profileId: 'shuttle-ferry-v1';
  readonly body: {
    readonly lengthMeters: number;
    readonly widthMeters: number;
    readonly heightMeters: number;
  };
  readonly capacityPassengers: number;
  readonly capacityMassKilograms: number;
  readonly minimumWaterDepthMeters: number;
  readonly speedMetersPerSecond: number;
  readonly turnRadiansPerSecond: number;
  readonly fireDamagePerSecond: number;
  readonly deckElevationMeters: number;
  readonly cargoBayForwardMeters: number;
  readonly cargoBayLateralMeters: number;
  readonly cargoFootprintMeters: number;
  readonly transferTicks: number;
  readonly stagingDistanceMeters: number;
  readonly maximumBerthToShoreMeters: number;
}

export const SHUTTLE_FERRY_PROFILE: FerryProfile = Object.freeze({
  profileId: 'shuttle-ferry-v1',
  body: Object.freeze({ lengthMeters: 4.8, widthMeters: 2.4, heightMeters: 0.9 }),
  capacityPassengers: 4,
  capacityMassKilograms: 320,
  minimumWaterDepthMeters: 0.75,
  speedMetersPerSecond: 2.4,
  turnRadiansPerSecond: Math.PI / 2,
  fireDamagePerSecond: 0.02,
  deckElevationMeters: 0.35,
  cargoBayForwardMeters: 1.55,
  cargoBayLateralMeters: -0.6,
  cargoFootprintMeters: 0.8,
  transferTicks: 30,
  stagingDistanceMeters: 3.5,
  maximumBerthToShoreMeters: 6,
});

export function ferryProfile(profileId: 'shuttle-ferry-v1'): FerryProfile {
  if (profileId !== SHUTTLE_FERRY_PROFILE.profileId)
    throw new RangeError(`Unknown ferry profile ${profileId}.`);
  return SHUTTLE_FERRY_PROFILE;
}
