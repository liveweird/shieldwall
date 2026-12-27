import type { AnimalProfileId } from '../../contracts/src/index.js';
import { animalProfile } from './animalProfiles.js';
import type { TerrainTraversalProfile } from './terrainProfiles.js';

const LIGHT_RIDER_KILOGRAMS = 100;
const HEAVY_RIDER_KILOGRAMS = 130;
const MODERATE_INJURY_FRACTION = 0.25;
const SERIOUS_INJURY_FRACTION = 0.5;

/** Provisional L01 mounted-water capability shared by planning and fixed-tick movement. */
export function mountedFordTraversalProfile(
  profileId: AnimalProfileId,
  riderLoadKg: number,
  injuryFraction: number,
): TerrainTraversalProfile {
  if (!Number.isFinite(riderLoadKg) || riderLoadKg < 0)
    throw new RangeError('Mounted ford rider load must be finite and nonnegative.');
  if (!Number.isFinite(injuryFraction) || injuryFraction < 0 || injuryFraction > 1)
    throw new RangeError('Mounted ford injury must be a fraction from zero to one.');

  const profile = animalProfile(profileId);
  if (profile.species !== 'horse')
    throw new RangeError(`Animal profile ${profileId} cannot carry a mounted ford rider.`);

  const loadDepth =
    riderLoadKg <= LIGHT_RIDER_KILOGRAMS ? 0.9 : riderLoadKg <= HEAVY_RIDER_KILOGRAMS ? 0.84 : 0.78;
  const injuryDepth =
    injuryFraction < MODERATE_INJURY_FRACTION
      ? 0.9
      : injuryFraction < SERIOUS_INJURY_FRACTION
        ? 0.84
        : 0.76;

  return Object.freeze({
    ...profile.traversal,
    maxWadingDepthMeters: Math.min(loadDepth, injuryDepth),
  });
}
