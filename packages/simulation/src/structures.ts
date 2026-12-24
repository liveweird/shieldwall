import {
  TICK_HZ,
  type ArenaObstacle,
  type FireDefinition,
  type Identifier,
  type ObservedStructure,
  type PositionMeters,
  type StructureDefinition,
  type StructureStatus,
} from '../../contracts/src/index.js';
import { obstacleContact } from './meleeGeometry.js';
import type { FireFrame } from './fire.js';
import type { VisualFrame } from './perception.js';
import type { TerrainModel } from './terrain.js';

const MAX_STRUCTURES = 12;
const MAXIMUM_FUEL_GAP_METERS = 1;
const ENDPOINT_EPSILON = 1e-9;
const INTEGRITY_EPSILON = 1e-12;

export interface StructureState {
  readonly obstacle: ArenaObstacle;
  readonly status: StructureStatus;
  readonly integrityFraction: number;
}

interface MutableStructureState {
  readonly obstacle: ArenaObstacle;
  readonly fuelPatchId: Identifier;
  readonly integritySecondsAtFullFlame: number;
  integrityFraction: number;
  status: StructureStatus;
}

interface StructureMemory {
  observation: ObservedStructure;
  learnedDestruction: boolean;
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function cloneObstacle(obstacle: ArenaObstacle): ArenaObstacle {
  return Object.freeze({
    ...obstacle,
    boundsMeters: Object.freeze({ ...obstacle.boundsMeters }),
  });
}

function observation(
  obstacle: ArenaObstacle,
  status: StructureStatus,
  visibility: ObservedStructure['visibility'],
  observedTick: number,
): ObservedStructure {
  return Object.freeze({ obstacle, status, visibility, observedTick });
}

function structureSnapshot(state: MutableStructureState): StructureState {
  return Object.freeze({
    obstacle: state.obstacle,
    status: state.status,
    integrityFraction: state.integrityFraction,
  });
}

function pointInsideBounds(point: { x: number; z: number }, obstacle: ArenaObstacle): boolean {
  const bounds = obstacle.boundsMeters;
  return (
    point.x >= bounds.minX &&
    point.x <= bounds.maxX &&
    point.z >= bounds.minZ &&
    point.z <= bounds.maxZ
  );
}

function nearestFacePoint(
  point: { x: number; z: number },
  obstacle: ArenaObstacle,
): { x: number; z: number } {
  const bounds = obstacle.boundsMeters;
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, point.x)),
    z: Math.max(bounds.minZ, Math.min(bounds.maxZ, point.z)),
  };
}

function validateFuelReach(
  definition: StructureDefinition,
  obstacle: ArenaObstacle,
  patch: FireDefinition['patches'][number],
  obstacles: readonly ArenaObstacle[],
  terrain: TerrainModel,
): void {
  if (obstacles.some((candidate) => pointInsideBounds(patch.positionMeters, candidate))) {
    throw new RangeError('Structure fuel patch centers must be outside authored solids.');
  }
  const nearest = nearestFacePoint(patch.positionMeters, obstacle);
  const centerDistance = Math.hypot(
    patch.positionMeters.x - nearest.x,
    patch.positionMeters.z - nearest.z,
  );
  if (centerDistance - patch.radiusMeters > MAXIMUM_FUEL_GAP_METERS + ENDPOINT_EPSILON) {
    throw new RangeError('Structure fuel must touch or reach within one metre of its structure.');
  }

  const ground = terrain.sample(patch.positionMeters);
  if (!ground) throw new RangeError('Structure fuel must have terrain beneath its center.');
  const base = obstacle.baseElevationMeters ?? 0;
  const top = base + obstacle.heightMeters;
  const source: PositionMeters = {
    x: patch.positionMeters.x,
    y: ground.heightMeters + 0.25,
    z: patch.positionMeters.z,
  };
  const target: PositionMeters = {
    ...nearest,
    y: Math.max(base + 0.01, Math.min(top - 0.01, source.y)),
  };
  const segment = { from: source, to: target };
  for (const candidate of obstacles) {
    const contact = obstacleContact(segment, candidate);
    if (!contact) continue;
    if (
      candidate.obstacleId === definition.obstacleId &&
      contact.distanceFraction >= 1 - ENDPOINT_EPSILON
    )
      continue;
    throw new RangeError('Structure fuel must have an unobstructed path to the nearest face.');
  }
  const groundContact = terrain.firstGroundContact(segment);
  if (groundContact && groundContact.distanceFraction < 1 - ENDPOINT_EPSILON) {
    throw new RangeError('Structure fuel must have an unobstructed path to the nearest face.');
  }
}

function standingSamples(obstacle: ArenaObstacle): readonly PositionMeters[] {
  const bounds = obstacle.boundsMeters;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const base = obstacle.baseElevationMeters ?? 0;
  const y =
    base + Math.min(obstacle.heightMeters * 0.55, Math.max(0.2, obstacle.heightMeters - 0.01));
  return Object.freeze([
    Object.freeze({ x: bounds.minX, y, z: centerZ }),
    Object.freeze({ x: bounds.maxX, y, z: centerZ }),
    Object.freeze({ x: centerX, y, z: bounds.minZ }),
    Object.freeze({ x: centerX, y, z: bounds.maxZ }),
  ]);
}

function destroyedSamples(
  obstacle: ArenaObstacle,
  terrain: TerrainModel,
): readonly PositionMeters[] {
  const bounds = obstacle.boundsMeters;
  return Object.freeze(
    [
      { x: bounds.minX * 0.7 + bounds.maxX * 0.3, z: bounds.minZ * 0.7 + bounds.maxZ * 0.3 },
      { x: bounds.minX * 0.3 + bounds.maxX * 0.7, z: bounds.minZ * 0.3 + bounds.maxZ * 0.7 },
    ].map((point) =>
      Object.freeze({
        ...point,
        y: (terrain.sample(point)?.heightMeters ?? obstacle.baseElevationMeters ?? 0) + 0.18,
      }),
    ),
  );
}

/** Fixed-tick authority for the bounded S19b fictional structure domain. */
export class StructureSystem {
  private readonly states: MutableStructureState[];
  private lastTick: number;
  private snapshot: readonly StructureState[];

  constructor(
    definitions: readonly StructureDefinition[],
    obstacles: readonly ArenaObstacle[],
    fireDefinition: FireDefinition,
    terrain: TerrainModel,
    initialFireFrame: FireFrame,
  ) {
    if (definitions.length < 1 || definitions.length > MAX_STRUCTURES)
      throw new RangeError('Structure definitions require 1 to 12 structures.');
    if (initialFireFrame.tick !== 0)
      throw new RangeError('Structure initialization requires the tick-zero fire frame.');

    const obstaclesById = new Map(obstacles.map((obstacle) => [obstacle.obstacleId, obstacle]));
    const patchesById = new Map(fireDefinition.patches.map((patch) => [patch.patchId, patch]));
    const framePatches = new Set(initialFireFrame.patches.map(({ patchId }) => patchId));
    const obstacleIds = new Set<Identifier>();
    const patchIds = new Set<Identifier>();
    this.states = [...definitions]
      .sort((left, right) => compareIdentifiers(left.obstacleId, right.obstacleId))
      .map((definition) => {
        if (obstacleIds.has(definition.obstacleId) || patchIds.has(definition.fuelPatchId))
          throw new RangeError('Structure obstacle and fuel patch references must be unique.');
        obstacleIds.add(definition.obstacleId);
        patchIds.add(definition.fuelPatchId);
        const obstacle = obstaclesById.get(definition.obstacleId);
        const patch = patchesById.get(definition.fuelPatchId);
        if (!obstacle || !patch || !framePatches.has(definition.fuelPatchId))
          throw new RangeError(
            'Each structure must reference an authored obstacle and fire patch.',
          );
        if (patch.materialId !== 'timber')
          throw new RangeError('Structure fuel patches must use timber material.');
        if (
          !Number.isFinite(definition.integritySecondsAtFullFlame) ||
          definition.integritySecondsAtFullFlame < 1 ||
          definition.integritySecondsAtFullFlame > 120
        )
          throw new RangeError('Structure integrity duration must be between 1 and 120 seconds.');
        validateFuelReach(definition, obstacle, patch, obstacles, terrain);
        const flame = initialFireFrame.patches.find(
          ({ patchId }) => patchId === definition.fuelPatchId,
        )!.flameStrengthFraction;
        return {
          obstacle: cloneObstacle(obstacle),
          fuelPatchId: definition.fuelPatchId,
          integritySecondsAtFullFlame: definition.integritySecondsAtFullFlame,
          integrityFraction: 1,
          status: flame > 0 ? ('burning' as const) : ('intact' as const),
        };
      });
    this.lastTick = initialFireFrame.tick;
    this.snapshot = Object.freeze(this.states.map(structureSnapshot));
  }

  get current(): readonly StructureState[] {
    return this.snapshot;
  }

  advance(frame: FireFrame): readonly Identifier[] {
    if (!Number.isSafeInteger(frame.tick) || frame.tick !== this.lastTick + 1)
      throw new RangeError('Structure updates must use consecutive fire frames exactly once.');
    const patches = new Map(frame.patches.map((patch) => [patch.patchId, patch]));
    for (const state of this.states) {
      const patch = patches.get(state.fuelPatchId);
      if (!patch)
        throw new RangeError('Structure fire frames must retain every linked fuel patch.');
      if (
        !Number.isFinite(patch.flameStrengthFraction) ||
        patch.flameStrengthFraction < 0 ||
        patch.flameStrengthFraction > 1
      )
        throw new RangeError('Structure flame strength must be a finite fraction.');
    }
    const destroyed: Identifier[] = [];
    for (const state of this.states) {
      if (state.status === 'destroyed') continue;
      const patch = patches.get(state.fuelPatchId)!;
      state.integrityFraction = Math.max(
        0,
        state.integrityFraction -
          patch.flameStrengthFraction / TICK_HZ / state.integritySecondsAtFullFlame,
      );
      if (state.integrityFraction <= INTEGRITY_EPSILON) {
        state.integrityFraction = 0;
        state.status = 'destroyed';
        destroyed.push(state.obstacle.obstacleId);
      } else if (patch.flameStrengthFraction > 0) {
        state.status = 'burning';
      } else if (state.integrityFraction < 1) {
        state.status = 'damaged';
      } else {
        state.status = 'intact';
      }
    }
    this.lastTick = frame.tick;
    this.snapshot = Object.freeze(this.states.map(structureSnapshot));
    return Object.freeze(destroyed);
  }
}

/** Faction-local structure memory; hidden collapse never updates another faction's knowledge. */
export class StructureObservationProjection {
  private readonly memories = new Map<Identifier, Map<Identifier, StructureMemory>>();
  private readonly terrain: TerrainModel;

  constructor(
    originalStructures: readonly StructureState[],
    factions: ReadonlySet<Identifier>,
    terrain: TerrainModel,
  ) {
    this.terrain = terrain;
    for (const factionId of [...factions].sort(compareIdentifiers)) {
      const memory = new Map<Identifier, StructureMemory>();
      for (const state of originalStructures) {
        const obstacle = cloneObstacle(state.obstacle);
        memory.set(obstacle.obstacleId, {
          observation: observation(obstacle, 'intact', 'last-seen', 0),
          learnedDestruction: false,
        });
      }
      this.memories.set(factionId, memory);
    }
  }

  capture(frame: VisualFrame, states: readonly StructureState[]): readonly Identifier[] {
    const newlyInformed = new Set<Identifier>();
    for (const [factionId, memory] of this.memories) {
      const byId = new Map(states.map((state) => [state.obstacle.obstacleId, state]));
      for (const [structureId, retained] of memory) {
        const state = byId.get(structureId);
        if (!state)
          throw new RangeError('Structure observations require every original structure.');
        const visible =
          state.status === 'destroyed'
            ? frame.factionSeesPoints(factionId, destroyedSamples(state.obstacle, this.terrain))
            : standingSamples(state.obstacle).some((point) =>
                frame.factionSeesPoint(factionId, point),
              );
        if (visible) {
          retained.observation = observation(state.obstacle, state.status, 'visible', frame.tick);
          if (state.status === 'destroyed' && !retained.learnedDestruction) {
            retained.learnedDestruction = true;
            newlyInformed.add(factionId);
          }
        } else {
          retained.observation = observation(
            retained.observation.obstacle,
            retained.observation.status,
            'last-seen',
            retained.observation.observedTick,
          );
        }
      }
    }
    return Object.freeze([...newlyInformed].sort(compareIdentifiers));
  }

  observe(factionId: Identifier): readonly ObservedStructure[] {
    return Object.freeze(
      [...(this.memories.get(factionId)?.values() ?? [])]
        .map(({ observation: retained }) => retained)
        .sort((left, right) =>
          compareIdentifiers(left.obstacle.obstacleId, right.obstacle.obstacleId),
        ),
    );
  }
}
