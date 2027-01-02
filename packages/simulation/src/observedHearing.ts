import type { FactionObservation, HeardSound, PositionMeters } from '../../contracts/src/index.js';
import { canHearMeleeClash, canHearReferenceFootstep } from './acoustics.js';
import { createObservedGroundGrid, selectedObservedObservers } from './observedEstimate.js';
import type { ObservedSightSelection } from './observedSight.js';
import { createBattleVisibilityGeometry } from './perception.js';
import { CLASHES_RULESET_ID, supportsHearing } from './rulesets.js';
import { TerrainModel } from './terrain.js';

/** A hypothetical chest-height shield or weapon contact above the sampled ground. */
export const REFERENCE_MELEE_CLASH_HEIGHT_METERS = 1.2;
export type ReferenceSoundClass = HeardSound['soundClass'];

export interface ObservedHearingEstimate {
  readonly battleId: string;
  readonly tick: number;
  readonly observerCount: number;
  readonly spacingMeters: number;
  readonly audibleSamples: readonly PositionMeters[];
}

export interface ObservedHearingJob {
  readonly observerCount: number;
  step(maxObserverChecks: number): ObservedHearingEstimate | undefined;
}

type ObservedHearingInput = Pick<
  FactionObservation,
  | 'rulesetId'
  | 'battleId'
  | 'tick'
  | 'arenaBoundsMeters'
  | 'terrain'
  | 'obstacles'
  | 'environment'
  | 'ownEntities'
  | 'ownGroups'
>;

export function supportsObservedHearing(
  rulesetId: string | undefined,
  soundClass: ReferenceSoundClass,
): boolean {
  return (
    (soundClass === 'footsteps' && supportsHearing(rulesetId)) ||
    (soundClass === 'melee-clash' && rulesetId === CLASHES_RULESET_ID)
  );
}

/**
 * Creates a discardable incremental estimate of where one hypothetical sound would be audible.
 * The frozen two-metre world grid and selected owned listeners match the observed-sight estimator;
 * only public terrain, solid geometry and weather feed the authoritative audibility predicate.
 */
export function createObservedHearingJob(
  observation: ObservedHearingInput,
  selection: ObservedSightSelection,
  soundClass: ReferenceSoundClass = 'footsteps',
): ObservedHearingJob | undefined {
  if (!supportsObservedHearing(observation.rulesetId, soundClass)) return undefined;
  const bounds = observation.arenaBoundsMeters
    ? Object.freeze({ ...observation.arenaBoundsMeters })
    : undefined;
  const environment = observation.environment
    ? structuredClone(observation.environment)
    : undefined;
  if (!bounds || !observation.terrain || !environment) return undefined;
  const observers = selectedObservedObservers(observation, selection);
  if (!observers.length) return undefined;

  const battleId = observation.battleId;
  const tick = observation.tick;
  const terrain = new TerrainModel(bounds, structuredClone(observation.terrain));
  const geometry = createBattleVisibilityGeometry(
    structuredClone(observation.obstacles ?? []),
    terrain,
  );
  const { spacingMeters, samples } = createObservedGroundGrid(bounds, terrain);
  const sourcePositions =
    soundClass === 'melee-clash'
      ? samples.map(({ x, y, z }) => ({ x, y: y + REFERENCE_MELEE_CLASH_HEIGHT_METERS, z }))
      : samples;
  const isAudible = soundClass === 'melee-clash' ? canHearMeleeClash : canHearReferenceFootstep;
  const audibleSamples: PositionMeters[] = [];
  let sampleIndex = 0;
  let observerIndex = 0;
  let estimate: ObservedHearingEstimate | undefined;

  return Object.freeze({
    observerCount: observers.length,
    step(maxObserverChecks: number): ObservedHearingEstimate | undefined {
      if (!Number.isSafeInteger(maxObserverChecks) || maxObserverChecks <= 0)
        throw new RangeError('Observed hearing work budget must be a positive safe integer.');
      if (estimate) return estimate;
      let remaining = maxObserverChecks;
      while (sampleIndex < samples.length && remaining > 0) {
        const sample = samples[sampleIndex];
        const observer = observers[observerIndex];
        remaining -= 1;
        if (isAudible(observer, sourcePositions[sampleIndex], environment, geometry)) {
          audibleSamples.push(sample);
          sampleIndex += 1;
          observerIndex = 0;
        } else {
          observerIndex += 1;
          if (observerIndex >= observers.length) {
            sampleIndex += 1;
            observerIndex = 0;
          }
        }
      }
      if (sampleIndex < samples.length) return undefined;
      estimate = Object.freeze({
        battleId,
        tick,
        observerCount: observers.length,
        spacingMeters,
        audibleSamples: Object.freeze([...audibleSamples]),
      });
      return estimate;
    },
  });
}
