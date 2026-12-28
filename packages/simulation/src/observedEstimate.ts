import type {
  ArenaBoundsMeters,
  LivingEntity,
  ObservedGroup,
  PositionMeters,
} from '../../contracts/src/index.js';
import type { StandingSightObserver } from './perception.js';
import type { TerrainModel } from './terrain.js';

const BASE_SPACING_METERS = 2;
const MAXIMUM_SAMPLES = 1_024;

export type ObservedEntitySelection =
  | { readonly kind: 'warrior'; readonly entityId: string }
  | { readonly kind: 'group'; readonly groupId: string };

export interface ObservedObserverSnapshot extends StandingSightObserver {
  readonly entityId: string;
}

interface ObservedRoster {
  readonly ownEntities: readonly LivingEntity[];
  readonly ownGroups: readonly ObservedGroup[];
}

function consciousHuman(entity: LivingEntity | undefined): entity is LivingEntity {
  return (
    entity?.speciesId === 'human' &&
    entity.condition?.incapacitated !== true &&
    Number.isFinite(entity.facingRadians)
  );
}

function observerSnapshot(entity: LivingEntity): ObservedObserverSnapshot {
  return Object.freeze({
    entityId: entity.entityId,
    positionMeters: Object.freeze({ ...entity.positionMeters }),
    facingRadians: entity.facingRadians,
    conscious: true,
  });
}

export function selectedObservedObservers(
  observation: ObservedRoster,
  selection: ObservedEntitySelection,
): readonly ObservedObserverSnapshot[] {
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

export interface ObservedGroundGrid {
  readonly spacingMeters: number;
  readonly samples: readonly PositionMeters[];
}

export function createObservedGroundGrid(
  bounds: ArenaBoundsMeters,
  terrain?: TerrainModel,
): ObservedGroundGrid {
  let spacingMeters = BASE_SPACING_METERS;
  while (
    axisCount(bounds.minX, bounds.maxX, spacingMeters) *
      axisCount(bounds.minZ, bounds.maxZ, spacingMeters) >
    MAXIMUM_SAMPLES
  )
    spacingMeters += BASE_SPACING_METERS;

  const axisSamples = (minimum: number, maximum: number): readonly number[] => {
    const first = Math.ceil(minimum / spacingMeters) * spacingMeters;
    if (first > maximum + 1e-9) return [(minimum + maximum) / 2];
    const values: number[] = [];
    for (let value = first; value <= maximum + 1e-9; value += spacingMeters) values.push(value);
    return values;
  };
  const samples: PositionMeters[] = [];
  for (const z of axisSamples(bounds.minZ, bounds.maxZ)) {
    for (const x of axisSamples(bounds.minX, bounds.maxX)) {
      const y = terrain?.sample({ x, z })?.heightMeters ?? 0;
      samples.push(Object.freeze({ x, y, z }));
    }
  }
  return Object.freeze({ spacingMeters, samples: Object.freeze(samples) });
}
