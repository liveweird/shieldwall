import type {
  FactionObservation,
  PositionMeters,
  VehicleContact,
} from '../../contracts/src/index.js';
import { MAXIMUM_AMBIENT_SIGHT_METERS } from './environment.js';
import { observedFireSightConditions } from './fireVision.js';
import { KNIGHTS_TOWER_SCENARIO_ID } from './knightsTowerScenario.js';
import { canSeeStandingTarget, createBattleVisibilityGeometry } from './perception.js';
import { supportsRaisedBridgeRuleset } from './rulesets.js';
import { TerrainModel } from './terrain.js';
import { WalkableStructureGeometry } from './walkableStructure.js';
import { vehicleSightConditions, type VehicleSightInput } from './vehicleSight.js';
import {
  createObservedGroundGrid,
  selectedObservedObservers,
  type ObservedEntitySelection,
} from './observedEstimate.js';

export type ObservedSightSelection = ObservedEntitySelection;

export interface ObservedSightEstimate {
  readonly battleId: string;
  readonly tick: number;
  readonly observerCount: number;
  readonly spacingMeters: number;
  readonly visibleSamples: readonly PositionMeters[];
}

export interface ObservedSightJob {
  readonly observerCount: number;
  step(maxObserverChecks: number): ObservedSightEstimate | undefined;
}

type ObservedSightInput = Pick<
  FactionObservation,
  | 'battleId'
  | 'tick'
  | 'arenaBoundsMeters'
  | 'terrain'
  | 'obstacles'
  | 'environment'
  | 'fireEffects'
  | 'vehicleContacts'
  | 'rulesetId'
  | 'walkableStructure'
  | 'ownEntities'
  | 'ownGroups'
> &
  Partial<Pick<FactionObservation, 'scenarioId'>>;

function visibleVehicles(contacts: readonly VehicleContact[]): readonly VehicleSightInput[] {
  return Object.freeze(
    contacts
      .filter(({ visibility }) => visibility === 'visible')
      .map(({ vehicleId, profileId, body, positionMeters, facingRadians, status }) =>
        Object.freeze({
          vehicleId,
          profileId,
          body: Object.freeze({ ...body }),
          positionMeters: Object.freeze({ ...positionMeters }),
          facingRadians,
          status,
        }),
      ),
  );
}

/**
 * Creates a discardable, incremental estimate using only faction-observed geometry and owned
 * roster poses. The world-aligned grid begins at two-metre multiples and coarsens by two metres
 * only when necessary to stay at or below 1,024 samples.
 */
export function createObservedSightJob(
  observation: ObservedSightInput,
  selection: ObservedSightSelection,
): ObservedSightJob | undefined {
  const bounds = observation.arenaBoundsMeters
    ? Object.freeze({ ...observation.arenaBoundsMeters })
    : undefined;
  if (!bounds) return undefined;
  const battleId = observation.battleId;
  const tick = observation.tick;
  const observers = selectedObservedObservers(observation, selection);
  if (!observers.length) return undefined;

  const obstacles = structuredClone(observation.obstacles ?? []);
  const terrain = observation.terrain
    ? new TerrainModel(bounds, structuredClone(observation.terrain))
    : undefined;
  const raisedBridge = supportsRaisedBridgeRuleset(observation.rulesetId);
  const walkableSolids =
    observation.walkableStructure &&
    (raisedBridge || observation.scenarioId === KNIGHTS_TOWER_SCENARIO_ID)
      ? new WalkableStructureGeometry(
          observation.walkableStructure,
          bounds,
          false,
          [],
          raisedBridge ? terrain : undefined,
        ).solids
      : [];
  const geometry = createBattleVisibilityGeometry([...obstacles, ...walkableSolids], terrain);
  const environment = observation.environment
    ? structuredClone(observation.environment)
    : undefined;
  const fireSight = environment
    ? observedFireSightConditions(
        structuredClone(observation.fireEffects ?? []),
        environment,
        geometry,
      )
    : undefined;
  const dynamicSight = vehicleSightConditions(
    visibleVehicles(observation.vehicleContacts ?? []),
    fireSight,
  );
  const ambientRange = Math.min(
    MAXIMUM_AMBIENT_SIGHT_METERS,
    environment?.ambientSightRangeMeters ?? MAXIMUM_AMBIENT_SIGHT_METERS,
  );
  const { spacingMeters, samples } = createObservedGroundGrid(bounds, terrain);
  const visibleSamples: PositionMeters[] = [];
  let sampleIndex = 0;
  let observerIndex = 0;
  let estimate: ObservedSightEstimate | undefined;

  return Object.freeze({
    observerCount: observers.length,
    step(maxObserverChecks: number): ObservedSightEstimate | undefined {
      if (!Number.isSafeInteger(maxObserverChecks) || maxObserverChecks <= 0)
        throw new RangeError('Observed sight work budget must be a positive safe integer.');
      if (estimate) return estimate;
      let remaining = maxObserverChecks;
      while (sampleIndex < samples.length && remaining > 0) {
        const sample = samples[sampleIndex];
        const observer = observers[observerIndex];
        remaining -= 1;
        if (canSeeStandingTarget(observer, sample, geometry, ambientRange, dynamicSight)) {
          visibleSamples.push(sample);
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
        visibleSamples: Object.freeze([...visibleSamples]),
      });
      return estimate;
    },
  });
}
