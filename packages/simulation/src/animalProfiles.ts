import type {
  AnimalBodyDimensions,
  AnimalProfileId,
  AnimalSpecies,
} from '../../contracts/src/index.js';
import type { TerrainTraversalProfile } from './terrainProfiles.js';

export interface AnimalGaitProfile {
  readonly walkMetersPerSecond: number;
  readonly trotMetersPerSecond: number;
  readonly paceMetersPerSecond?: number;
  readonly accelerationMetersPerSecondSquared: number;
  readonly decelerationMetersPerSecondSquared: number;
  readonly maxTurnRadiansPerSecond: number;
}

export interface AnimalConditionProfile {
  readonly walkFatiguePerEffortMeter: number;
  readonly trotFatiguePerEffortMeter: number;
  readonly recoveryPerSecond: number;
  readonly forcedRestStaminaFraction: number;
  readonly resumeStaminaFraction: number;
  readonly minimumRestTicks: number;
  readonly fearDecayPerSecond: number;
  readonly flightFearFraction: number;
  readonly calmFearFraction: number;
  readonly heatInjuryThreshold: number;
  readonly heatInjuryPerSecond: number;
  readonly incapacityInjuryFraction: number;
}

export interface AnimalProfile {
  readonly profileId: AnimalProfileId;
  readonly species: AnimalSpecies;
  readonly body: AnimalBodyDimensions;
  readonly eyeHeightMeters: number;
  readonly sightRangeMeters: number;
  readonly horizontalFieldOfViewRadians: number;
  readonly targetSampleHeightsMeters: readonly number[];
  readonly freeMovementFastGait?: 'trot' | 'pace';
  readonly traversal: TerrainTraversalProfile;
  readonly gait: AnimalGaitProfile;
  readonly condition: AnimalConditionProfile;
}

const surfaces = (grass: number, earth: number, mud: number, stone: number) =>
  Object.freeze({ grass, earth, mud, stone });
const vegetation = (none: number, scrub: number, woodland: number) =>
  Object.freeze({ none, scrub, woodland });

export const ANIMAL_LOW_POSE_DROP_FRACTION = 0.465;
export const DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS = 1.95;

const HORSE: AnimalProfile = Object.freeze({
  profileId: 'horse-v1',
  species: 'horse',
  body: Object.freeze({
    withersHeightMeters: 1.32,
    torsoLengthMeters: 1.39,
    shoulderWidthMeters: 0.35,
    pelvisWidthMeters: 0.47,
    clearanceRadiusMeters: 1.22,
  }),
  eyeHeightMeters: 1.58,
  sightRangeMeters: 72,
  horizontalFieldOfViewRadians: Math.PI * 1.78,
  targetSampleHeightsMeters: Object.freeze([0.45, 1.1, 1.65]),
  traversal: Object.freeze({
    radiusMeters: 1.22,
    maxGradient: 0.42,
    maxWadingDepthMeters: 0.72,
    surfaceSpeedFactors: surfaces(1, 0.96, 0.62, 0.9),
    surfaceEffortFactors: surfaces(1, 1.04, 1.62, 1.14),
    vegetationSpeedFactors: vegetation(1, 0.72, 0.5),
    vegetationEffortFactors: vegetation(1, 1.38, 1.8),
    waterSpeedPenaltyPerMeter: 0.72,
    waterEffortPerMeter: 1.05,
    uphillSpeedPenaltyPerGradient: 1.35,
    downhillSpeedPenaltyPerGradient: 0.5,
    uphillEffortPerGradient: 1.5,
    downhillEffortPerGradient: 0.34,
  }),
  gait: Object.freeze({
    walkMetersPerSecond: 1.5,
    trotMetersPerSecond: 3,
    accelerationMetersPerSecondSquared: 1.8,
    decelerationMetersPerSecondSquared: 2.4,
    maxTurnRadiansPerSecond: 1.45,
  }),
  condition: Object.freeze({
    walkFatiguePerEffortMeter: 0.0014,
    trotFatiguePerEffortMeter: 0.0052,
    recoveryPerSecond: 0.045,
    forcedRestStaminaFraction: 0.14,
    resumeStaminaFraction: 0.48,
    minimumRestTicks: 90,
    fearDecayPerSecond: 0.075,
    flightFearFraction: 0.3,
    calmFearFraction: 0.12,
    heatInjuryThreshold: 0.15,
    heatInjuryPerSecond: 0.065,
    incapacityInjuryFraction: 0.82,
  }),
});

const DOG: AnimalProfile = Object.freeze({
  profileId: 'dog-v1',
  species: 'dog',
  body: Object.freeze({
    withersHeightMeters: 0.55,
    torsoLengthMeters: 0.64,
    shoulderWidthMeters: 0.23,
    pelvisWidthMeters: 0.2,
    clearanceRadiusMeters: 0.58,
  }),
  eyeHeightMeters: 0.69,
  sightRangeMeters: 55,
  horizontalFieldOfViewRadians: Math.PI * 1.36,
  targetSampleHeightsMeters: Object.freeze([0.25, 0.65, 1.35]),
  traversal: Object.freeze({
    radiusMeters: 0.58,
    maxGradient: 0.72,
    maxWadingDepthMeters: 0.42,
    surfaceSpeedFactors: surfaces(1, 0.98, 0.7, 0.92),
    surfaceEffortFactors: surfaces(1, 1.02, 1.42, 1.1),
    vegetationSpeedFactors: vegetation(1, 0.84, 0.68),
    vegetationEffortFactors: vegetation(1, 1.2, 1.42),
    waterSpeedPenaltyPerMeter: 0.9,
    waterEffortPerMeter: 1.12,
    uphillSpeedPenaltyPerGradient: 1.05,
    downhillSpeedPenaltyPerGradient: 0.38,
    uphillEffortPerGradient: 1.2,
    downhillEffortPerGradient: 0.28,
  }),
  gait: Object.freeze({
    walkMetersPerSecond: 1.05,
    trotMetersPerSecond: 2.1,
    accelerationMetersPerSecondSquared: 2.3,
    decelerationMetersPerSecondSquared: 3,
    maxTurnRadiansPerSecond: 2.7,
  }),
  condition: Object.freeze({
    walkFatiguePerEffortMeter: 0.002,
    trotFatiguePerEffortMeter: 0.0065,
    recoveryPerSecond: 0.06,
    forcedRestStaminaFraction: 0.12,
    resumeStaminaFraction: 0.52,
    minimumRestTicks: 75,
    fearDecayPerSecond: 0.1,
    flightFearFraction: 0.28,
    calmFearFraction: 0.1,
    heatInjuryThreshold: 0.13,
    heatInjuryPerSecond: 0.08,
    incapacityInjuryFraction: 0.86,
  }),
});

/** Provisional one-humped camel dimensions and level-ground free-movement rates. */
const DROMEDARY: AnimalProfile = Object.freeze({
  profileId: 'dromedary-v1',
  species: 'dromedary',
  body: Object.freeze({
    withersHeightMeters: 1.82,
    torsoLengthMeters: 2.25,
    shoulderWidthMeters: 0.58,
    pelvisWidthMeters: 0.62,
    clearanceRadiusMeters: 1.65,
  }),
  eyeHeightMeters: 2.42,
  sightRangeMeters: 76,
  horizontalFieldOfViewRadians: Math.PI * 1.72,
  targetSampleHeightsMeters: Object.freeze([0.65, 1.55, 2.5]),
  freeMovementFastGait: 'pace',
  traversal: Object.freeze({
    radiusMeters: 1.65,
    maxGradient: 0.38,
    maxWadingDepthMeters: 0.68,
    surfaceSpeedFactors: surfaces(1, 0.97, 0.58, 0.86),
    surfaceEffortFactors: surfaces(1, 1.03, 1.7, 1.18),
    vegetationSpeedFactors: vegetation(1, 0.68, 0.42),
    vegetationEffortFactors: vegetation(1, 1.42, 1.92),
    waterSpeedPenaltyPerMeter: 0.78,
    waterEffortPerMeter: 1.08,
    uphillSpeedPenaltyPerGradient: 1.42,
    downhillSpeedPenaltyPerGradient: 0.56,
    uphillEffortPerGradient: 1.58,
    downhillEffortPerGradient: 0.38,
  }),
  gait: Object.freeze({
    walkMetersPerSecond: 1.35,
    // The shared profile shape includes trot for ridden horses. This profile uses pace.
    trotMetersPerSecond: 0,
    paceMetersPerSecond: 4.2,
    accelerationMetersPerSecondSquared: 1.35,
    decelerationMetersPerSecondSquared: 2,
    maxTurnRadiansPerSecond: 0.95,
  }),
  condition: Object.freeze({
    walkFatiguePerEffortMeter: 0.0012,
    trotFatiguePerEffortMeter: 0.0045,
    recoveryPerSecond: 0.04,
    forcedRestStaminaFraction: 0.15,
    resumeStaminaFraction: 0.5,
    minimumRestTicks: 105,
    fearDecayPerSecond: 0.065,
    flightFearFraction: 0.32,
    calmFearFraction: 0.13,
    heatInjuryThreshold: 0.16,
    heatInjuryPerSecond: 0.06,
    incapacityInjuryFraction: 0.84,
  }),
});

const PROFILES: Readonly<Record<AnimalProfileId, AnimalProfile>> = Object.freeze({
  'horse-v1': HORSE,
  'dog-v1': DOG,
  'dromedary-v1': DROMEDARY,
});

export function animalProfile(profileId: AnimalProfileId): AnimalProfile {
  const profile = PROFILES[profileId];
  if (!profile) throw new RangeError(`Unknown animal profile ${String(profileId)}.`);
  return profile;
}
