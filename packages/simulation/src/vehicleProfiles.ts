import type { VehicleBodyDimensions, VehicleProfileId } from '../../contracts/src/index.js';
import type { TerrainTraversalProfile } from './terrainProfiles.js';

export interface VehicleProfile {
  readonly profileId: VehicleProfileId;
  readonly body: VehicleBodyDimensions;
  readonly emptyMassKilograms: number;
  readonly maximumCargoMassKilograms: number;
  readonly fireDamagePerSecond: number;
  readonly cargoFireDamagePerSecond: number;
  readonly traversal: TerrainTraversalProfile;
  readonly maximumTurnRadiansPerSecond: number;
  readonly brakingMetersPerSecondSquared: number;
}

const SURFACE_SPEED = Object.freeze({ grass: 0.94, earth: 1, mud: 0.58, stone: 0.9 });
const SURFACE_EFFORT = Object.freeze({ grass: 1.05, earth: 1, mud: 1.65, stone: 1.12 });
const VEGETATION_SPEED = Object.freeze({ none: 1, scrub: 0.55, woodland: 0.35 });
const VEGETATION_EFFORT = Object.freeze({ none: 1, scrub: 1.6, woodland: 2.2 });

function traversal(radiusMeters: number, maxGradient: number): TerrainTraversalProfile {
  return Object.freeze({
    radiusMeters,
    maxGradient,
    maxWadingDepthMeters: 0.22,
    surfaceSpeedFactors: SURFACE_SPEED,
    surfaceEffortFactors: SURFACE_EFFORT,
    vegetationSpeedFactors: VEGETATION_SPEED,
    vegetationEffortFactors: VEGETATION_EFFORT,
    waterSpeedPenaltyPerMeter: 1.4,
    waterEffortPerMeter: 1.8,
    uphillSpeedPenaltyPerGradient: 1.75,
    downhillSpeedPenaltyPerGradient: 0.9,
    uphillEffortPerGradient: 2,
    downhillEffortPerGradient: 0.65,
  });
}

const PROFILES: Readonly<Record<VehicleProfileId, VehicleProfile>> = Object.freeze({
  'cart-v1': Object.freeze({
    profileId: 'cart-v1',
    body: Object.freeze({
      lengthMeters: 2.2,
      widthMeters: 1.25,
      heightMeters: 1.15,
      wheelRadiusMeters: 0.48,
      hitchOffsetMeters: 2.6,
    }),
    emptyMassKilograms: 210,
    maximumCargoMassKilograms: 420,
    fireDamagePerSecond: 0.028,
    cargoFireDamagePerSecond: 0.018,
    traversal: traversal(0.7, 0.28),
    maximumTurnRadiansPerSecond: 0.62,
    brakingMetersPerSecondSquared: 1.4,
  }),
  'carriage-v1': Object.freeze({
    profileId: 'carriage-v1',
    body: Object.freeze({
      lengthMeters: 2.8,
      widthMeters: 1.5,
      heightMeters: 1.65,
      wheelRadiusMeters: 0.62,
      hitchOffsetMeters: 2.95,
    }),
    emptyMassKilograms: 360,
    maximumCargoMassKilograms: 600,
    fireDamagePerSecond: 0.023,
    cargoFireDamagePerSecond: 0.016,
    traversal: traversal(0.82, 0.22),
    maximumTurnRadiansPerSecond: 0.48,
    brakingMetersPerSecondSquared: 1.15,
  }),
});

export function vehicleProfile(profileId: VehicleProfileId): VehicleProfile {
  return PROFILES[profileId];
}
