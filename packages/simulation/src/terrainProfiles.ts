import type { TerrainCell } from '../../contracts/src/index.js';
import { CHARACTER_RADIUS_METERS } from './spatial.js';

export type TerrainVegetation = NonNullable<TerrainCell['vegetation']> | 'none';

/** Capability and provisional calibration consumed by authoritative terrain traversal. */
export interface TerrainTraversalProfile {
  readonly radiusMeters: number;
  readonly maxGradient: number;
  readonly maxWadingDepthMeters: number;
  readonly surfaceSpeedFactors: Readonly<Record<TerrainCell['surface'], number>>;
  readonly surfaceEffortFactors: Readonly<Record<TerrainCell['surface'], number>>;
  readonly vegetationSpeedFactors: Readonly<Record<TerrainVegetation, number>>;
  readonly vegetationEffortFactors: Readonly<Record<TerrainVegetation, number>>;
  readonly waterSpeedPenaltyPerMeter: number;
  readonly waterEffortPerMeter: number;
  readonly uphillSpeedPenaltyPerGradient: number;
  readonly downhillSpeedPenaltyPerGradient: number;
  readonly uphillEffortPerGradient: number;
  readonly downhillEffortPerGradient: number;
}

/**
 * Initial on-foot values are gameplay calibration, not claims about a universal human limit.
 * Uphill travel is provisionally slower and more tiring than downhill travel; neither direction
 * can increase speed above the flat-surface allowance.
 */
export const INFANTRY_TRAVERSAL_PROFILE: TerrainTraversalProfile = Object.freeze({
  radiusMeters: CHARACTER_RADIUS_METERS,
  maxGradient: 0.65,
  maxWadingDepthMeters: 0.65,
  surfaceSpeedFactors: Object.freeze({ grass: 1, earth: 0.96, mud: 0.72, stone: 0.94 }),
  surfaceEffortFactors: Object.freeze({ grass: 1, earth: 1.03, mud: 1.4, stone: 1.08 }),
  vegetationSpeedFactors: Object.freeze({ none: 1, scrub: 0.82, woodland: 0.72 }),
  vegetationEffortFactors: Object.freeze({ none: 1, scrub: 1.2, woodland: 1.35 }),
  waterSpeedPenaltyPerMeter: 0.65,
  waterEffortPerMeter: 0.9,
  uphillSpeedPenaltyPerGradient: 1.1,
  downhillSpeedPenaltyPerGradient: 0.35,
  uphillEffortPerGradient: 1.25,
  downhillEffortPerGradient: 0.25,
});

/** Ordinary riding retains the horse's clearance and the original infantry wading limit. */
export function riddenTraversalProfile(profile: TerrainTraversalProfile): TerrainTraversalProfile {
  return {
    ...profile,
    maxWadingDepthMeters: Math.min(
      profile.maxWadingDepthMeters,
      INFANTRY_TRAVERSAL_PROFILE.maxWadingDepthMeters,
    ),
  };
}
