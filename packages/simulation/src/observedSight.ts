import type {
  FactionObservation,
  LivingEntity,
  PositionMeters,
  VehicleContact,
} from '../../contracts/src/index.js';
import { MAXIMUM_AMBIENT_SIGHT_METERS } from './environment.js';
import { observedFireSightConditions } from './fireVision.js';
import {
  canSeeStandingTarget,
  createBattleVisibilityGeometry,
  type StandingSightObserver,
} from './perception.js';
import { TerrainModel } from './terrain.js';
import { vehicleSightConditions, type VehicleSightInput } from './vehicleSight.js';

const BASE_SPACING_METERS = 2;
const MAXIMUM_SAMPLES = 1_024;

export type ObservedSightSelection =
  | { readonly kind: 'warrior'; readonly entityId: string }
  | { readonly kind: 'group'; readonly groupId: string };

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
  | 'ownEntities'
  | 'ownGroups'
>;

interface ObserverSnapshot extends StandingSightObserver {
  readonly entityId: string;
}

function consciousHuman(entity: LivingEntity | undefined): entity is LivingEntity {
  return (
    entity?.speciesId === 'human' &&
    entity.condition?.incapacitated !== true &&
    Number.isFinite(entity.facingRadians)
  );
}

function observerSnapshot(entity: LivingEntity): ObserverSnapshot {
  return Object.freeze({
    entityId: entity.entityId,
    positionMeters: Object.freeze({ ...entity.positionMeters }),
    facingRadians: entity.facingRadians,
    conscious: true,
  });
}

function selectedObservers(
  observation: ObservedSightInput,
  selection: ObservedSightSelection,
): readonly ObserverSnapshot[] {
  const entities = new Map(observation.ownEntities.map((entity) => [entity.entityId, entity]));
  if (selection.kind === 'warrior') {
    const entity = entities.get(selection.entityId);
    return consciousHuman(entity) ? Object.freeze([observerSnapshot(entity)]) : Object.freeze([]);
  }
  const group = observation.ownGroups.find(({ groupId }) => groupId === selection.groupId);
  if (!group) return Object.freeze([]);
  return Object.freeze(
    [...new Set(group.memberIds)]
      .sort()
      .map((entityId) => entities.get(entityId))
      .filter(consciousHuman)
      .map(observerSnapshot),
  );
}

function axisCount(minimum: number, maximum: number, spacing: number): number {
  return Math.max(1, Math.floor(maximum / spacing) - Math.ceil(minimum / spacing) + 1);
}

function sampleSpacing(bounds: NonNullable<ObservedSightInput['arenaBoundsMeters']>): number {
  let spacing = BASE_SPACING_METERS;
  while (
    axisCount(bounds.minX, bounds.maxX, spacing) * axisCount(bounds.minZ, bounds.maxZ, spacing) >
    MAXIMUM_SAMPLES
  )
    spacing += BASE_SPACING_METERS;
  return spacing;
}

function groundSamples(
  bounds: NonNullable<ObservedSightInput['arenaBoundsMeters']>,
  terrain: TerrainModel | undefined,
  spacing: number,
): readonly PositionMeters[] {
  const points: PositionMeters[] = [];
  const axisSamples = (minimum: number, maximum: number): readonly number[] => {
    const first = Math.ceil(minimum / spacing) * spacing;
    if (first > maximum + 1e-9) return [(minimum + maximum) / 2];
    const values: number[] = [];
    for (let value = first; value <= maximum + 1e-9; value += spacing) values.push(value);
    return values;
  };
  for (const z of axisSamples(bounds.minZ, bounds.maxZ)) {
    for (const x of axisSamples(bounds.minX, bounds.maxX)) {
      const y = terrain?.sample({ x, z })?.heightMeters ?? 0;
      points.push(Object.freeze({ x, y, z }));
    }
  }
  return Object.freeze(points);
}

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
  const observers = selectedObservers(observation, selection);
  if (!observers.length) return undefined;

  const obstacles = structuredClone(observation.obstacles ?? []);
  const terrain = observation.terrain
    ? new TerrainModel(bounds, structuredClone(observation.terrain))
    : undefined;
  const geometry = createBattleVisibilityGeometry(obstacles, terrain);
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
  const spacingMeters = sampleSpacing(bounds);
  const samples = groundSamples(bounds, terrain, spacingMeters);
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
