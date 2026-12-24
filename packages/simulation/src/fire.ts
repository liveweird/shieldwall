import {
  TICK_HZ,
  type ArenaObstacle,
  type FireDefinition,
  type FireMaterialId,
  type ObservedEnvironment,
  type PositionMeters,
} from '../../contracts/src/index.js';
import { obstacleContact } from './meleeGeometry.js';
import type { TerrainModel } from './terrain.js';

const MAX_NEIGHBORS = 8;
const MAX_SPREAD_GAP_METERS = 4;
const MAX_HEAT_REACH_METERS = 6;
const HEAT_DECAY_PER_SECOND = 0.18;
const SMOKE_DECAY_PER_SECOND = 0.12;
const HEATING_PROGRESS_DECAY_PER_SECOND = 0.04;
const MOISTURE_RAIN_RATE_PER_SECOND = 0.12;
const MOISTURE_GROUND_RATE_PER_SECOND = 0.04;
const MOISTURE_DRY_RATE_PER_SECOND = 0.008;
const EPSILON = 1e-9;

interface FireMaterialProfile {
  readonly burnRatePerSecond: number;
  readonly spreadRatePerSecond: number;
  readonly ignitionMoistureLimit: number;
  readonly flameHeightScale: number;
  readonly smokeScale: number;
}

/** Fictional, bounded gameplay weights; these are not real-world combustion parameters. */
const MATERIAL_PROFILES: Readonly<Record<FireMaterialId, FireMaterialProfile>> = {
  grass: {
    burnRatePerSecond: 0.018,
    spreadRatePerSecond: 0.9,
    ignitionMoistureLimit: 0.62,
    flameHeightScale: 0.75,
    smokeScale: 0.55,
  },
  brush: {
    burnRatePerSecond: 0.01,
    spreadRatePerSecond: 0.65,
    ignitionMoistureLimit: 0.68,
    flameHeightScale: 1.15,
    smokeScale: 0.78,
  },
  timber: {
    burnRatePerSecond: 0.004,
    spreadRatePerSecond: 0.38,
    ignitionMoistureLimit: 0.74,
    flameHeightScale: 1.45,
    smokeScale: 1,
  },
};

export interface FireFrame {
  readonly tick: number;
  readonly patches: readonly FirePatchSnapshot[];
}

export interface FirePatchSnapshot {
  readonly patchId: string;
  readonly positionMeters: PositionMeters;
  readonly radiusMeters: number;
  readonly fuelFraction: number;
  readonly moistureFraction: number;
  readonly flameStrengthFraction: number;
  readonly heatFraction: number;
  readonly flameHeightMeters: number;
  readonly smokeStrengthFraction: number;
  readonly smokeCenterMeters: PositionMeters;
  readonly smokeRadiusMeters: number;
  readonly smokeHeightMeters: number;
}

interface PatchState {
  readonly patchId: string;
  readonly positionMeters: PositionMeters;
  readonly radiusMeters: number;
  readonly materialId: FireMaterialId;
  readonly ignitionTick?: number;
  readonly variation: number;
  fuelFraction: number;
  moistureFraction: number;
  flameStrengthFraction: number;
  heatFraction: number;
  smokeStrengthFraction: number;
  ignitionProgress: number;
}

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function compareId(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function hash32(input: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

function variation(seed: number, patchId: string): number {
  return 0.85 + (hash32(`${seed}|fire|${patchId}`) / 0x1_0000_0000) * 0.3;
}

function finiteFraction(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function validateEnvironment(environment: ObservedEnvironment): void {
  const forcing = environment.forcing;
  if (
    !finiteFraction(environment.groundWetnessFraction) ||
    !finiteFraction(forcing.relativeHumidityFraction) ||
    !Number.isFinite(environment.ambientSightRangeMeters) ||
    environment.ambientSightRangeMeters < 0 ||
    !Number.isFinite(forcing.illuminanceLux) ||
    forcing.illuminanceLux < 0 ||
    !Number.isFinite(forcing.meteorologicalOpticalRangeMeters) ||
    forcing.meteorologicalOpticalRangeMeters < 0 ||
    !Number.isFinite(forcing.rainMillimetersPerHour) ||
    forcing.rainMillimetersPerHour < 0 ||
    !Number.isFinite(forcing.windMetersPerSecond.x) ||
    !Number.isFinite(forcing.windMetersPerSecond.z)
  )
    throw new RangeError('Fire environment values must be finite and coherent.');
}

function pointDistance(left: PositionMeters, right: PositionMeters): number {
  return Math.hypot(right.x - left.x, right.y - left.y, right.z - left.z);
}

function closestPointOnSegment(
  point: PositionMeters,
  from: PositionMeters,
  to: PositionMeters,
): PositionMeters {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  const fraction =
    lengthSquared <= EPSILON
      ? 0
      : clamp(
          ((point.x - from.x) * dx + (point.y - from.y) * dy + (point.z - from.z) * dz) /
            lengthSquared,
        );
  return { x: from.x + dx * fraction, y: from.y + dy * fraction, z: from.z + dz * fraction };
}

function shielded(
  source: PositionMeters,
  target: PositionMeters,
  obstacles: readonly ArenaObstacle[],
): boolean {
  if (pointDistance(source, target) <= EPSILON) return false;
  return obstacles.some((obstacle) => obstacleContact({ from: source, to: target }, obstacle));
}

/** Samples only the strongest bounded source along a path; heat from patches is never additive. */
export function sampleFireHeat(
  frame: FireFrame,
  from: PositionMeters,
  to: PositionMeters,
  obstacles: readonly ArenaObstacle[],
): { strengthFraction: number; sourcePositionMeters?: PositionMeters } {
  let strengthFraction = 0;
  let sourcePositionMeters: PositionMeters | undefined;
  let sourceId: string | undefined;
  for (const patch of frame.patches) {
    if (patch.heatFraction <= 0) continue;
    const closest = closestPointOnSegment(patch.positionMeters, from, to);
    const distanceFromEdge = Math.max(
      0,
      pointDistance(patch.positionMeters, closest) - patch.radiusMeters,
    );
    const reach = MAX_HEAT_REACH_METERS * patch.heatFraction;
    if (distanceFromEdge >= reach || shielded(patch.positionMeters, closest, obstacles)) continue;
    const candidate = clamp(patch.heatFraction * (1 - distanceFromEdge / reach));
    if (
      candidate > strengthFraction + EPSILON ||
      (Math.abs(candidate - strengthFraction) <= EPSILON &&
        sourceId !== undefined &&
        compareId(patch.patchId, sourceId) < 0)
    ) {
      strengthFraction = candidate;
      sourcePositionMeters = patch.positionMeters;
      sourceId = patch.patchId;
    }
  }
  return sourcePositionMeters
    ? {
        strengthFraction,
        sourcePositionMeters: Object.freeze({ ...sourcePositionMeters }),
      }
    : { strengthFraction: 0 };
}

function frozenPosition(position: PositionMeters): PositionMeters {
  return Object.freeze({ ...position });
}

/** Fixed-tick authority for the bounded S19a fictional fire domain. */
export class FireSystem {
  private readonly states: PatchState[];
  private neighbors: readonly (readonly number[])[];
  private obstacleLayoutKey: string;
  private lastTick = 0;
  private snapshot: FireFrame;

  constructor(
    definition: FireDefinition,
    private readonly map: TerrainModel,
    obstacles: readonly ArenaObstacle[],
    seed: number,
    private readonly timeLimitTicks: number,
    initialEnvironment: ObservedEnvironment,
  ) {
    if (!Number.isSafeInteger(seed)) throw new RangeError('Fire seed must be a safe integer.');
    if (!Number.isSafeInteger(timeLimitTicks) || timeLimitTicks < 0)
      throw new RangeError('Fire time limit must be a nonnegative safe integer.');
    validateEnvironment(initialEnvironment);
    if (definition.patches.length < 1 || definition.patches.length > 64)
      throw new RangeError('Fire definitions require 1 to 64 patches.');
    const ids = new Set<string>();
    this.states = [...definition.patches]
      .sort((left, right) => compareId(left.patchId, right.patchId))
      .map((patch) => {
        if (ids.has(patch.patchId)) throw new RangeError('Fire patch identifiers must be unique.');
        ids.add(patch.patchId);
        const { x, z } = patch.positionMeters;
        const radius = patch.radiusMeters;
        if (
          !patch.patchId ||
          !Number.isFinite(x) ||
          !Number.isFinite(z) ||
          !Number.isFinite(radius) ||
          radius < 0.5 ||
          radius > 6 ||
          !Number.isFinite(patch.initialFuelFraction) ||
          patch.initialFuelFraction <= 0 ||
          patch.initialFuelFraction > 1 ||
          !finiteFraction(patch.initialMoistureFraction)
        )
          throw new RangeError(
            'Fire patch geometry, fuel and moisture must be finite and coherent.',
          );
        if (
          x - radius < map.bounds.minX ||
          x + radius > map.bounds.maxX ||
          z - radius < map.bounds.minZ ||
          z + radius > map.bounds.maxZ
        )
          throw new RangeError('Each fire patch circle must be fully inside the arena.');
        const ground = map.sample(patch.positionMeters);
        if (!ground) throw new RangeError('Each fire patch must have terrain beneath its center.');
        if (
          patch.ignitionTick !== undefined &&
          (!Number.isSafeInteger(patch.ignitionTick) ||
            patch.ignitionTick < 0 ||
            patch.ignitionTick > timeLimitTicks)
        )
          throw new RangeError('Fire ignition ticks must be ordered within the battle time limit.');
        const profile = MATERIAL_PROFILES[patch.materialId];
        const ignited =
          patch.ignitionTick === 0 && patch.initialMoistureFraction < profile.ignitionMoistureLimit;
        const initialStrength = ignited
          ? clamp(
              (1 - patch.initialMoistureFraction / profile.ignitionMoistureLimit) *
                variation(seed, patch.patchId),
            )
          : 0;
        return {
          patchId: patch.patchId,
          positionMeters: frozenPosition({ x, y: ground.heightMeters, z }),
          radiusMeters: radius,
          materialId: patch.materialId,
          ignitionTick: patch.ignitionTick,
          variation: variation(seed, patch.patchId),
          fuelFraction: patch.initialFuelFraction,
          moistureFraction: patch.initialMoistureFraction,
          flameStrengthFraction: initialStrength,
          heatFraction: initialStrength,
          smokeStrengthFraction: initialStrength * profile.smokeScale,
          ignitionProgress: 0,
        };
      });
    this.obstacleLayoutKey = this.layoutKey(obstacles);
    this.neighbors = this.buildNeighbors(obstacles);
    this.snapshot = this.createSnapshot(0, initialEnvironment);
  }

  /** Refresh spread shielding after an authoritative obstacle-layout change. */
  updateObstacles(obstacles: readonly ArenaObstacle[]): void {
    const key = this.layoutKey(obstacles);
    if (key === this.obstacleLayoutKey) return;
    this.neighbors = this.buildNeighbors(obstacles);
    this.obstacleLayoutKey = key;
  }

  private buildNeighbors(obstacles: readonly ArenaObstacle[]): readonly (readonly number[])[] {
    return Object.freeze(
      this.states.map((state, index) =>
        Object.freeze(
          this.states
            .map((candidate, candidateIndex) => ({
              candidateIndex,
              gap:
                Math.hypot(
                  candidate.positionMeters.x - state.positionMeters.x,
                  candidate.positionMeters.z - state.positionMeters.z,
                ) -
                candidate.radiusMeters -
                state.radiusMeters,
            }))
            .filter(({ candidateIndex, gap }) => {
              if (candidateIndex === index || gap > MAX_SPREAD_GAP_METERS) return false;
              const source = this.states[candidateIndex].positionMeters;
              const from = { ...source, y: source.y + 0.5 };
              const to = { ...state.positionMeters, y: state.positionMeters.y + 0.5 };
              return !shielded(from, to, obstacles);
            })
            .sort(
              (left, right) =>
                left.gap - right.gap ||
                compareId(
                  this.states[left.candidateIndex].patchId,
                  this.states[right.candidateIndex].patchId,
                ),
            )
            .slice(0, MAX_NEIGHBORS)
            .map(({ candidateIndex }) => candidateIndex),
        ),
      ),
    );
  }

  private layoutKey(obstacles: readonly ArenaObstacle[]): string {
    return JSON.stringify(
      [...obstacles]
        .sort((left, right) => compareId(left.obstacleId, right.obstacleId))
        .map((obstacle) => [
          obstacle.obstacleId,
          obstacle.boundsMeters.minX,
          obstacle.boundsMeters.maxX,
          obstacle.boundsMeters.minZ,
          obstacle.boundsMeters.maxZ,
          obstacle.heightMeters,
          obstacle.baseElevationMeters ?? 0,
        ]),
    );
  }

  get current(): FireFrame {
    return this.snapshot;
  }

  advance(tick: number, environment: ObservedEnvironment): void {
    if (!Number.isSafeInteger(tick) || tick !== this.lastTick + 1 || tick > this.timeLimitTicks)
      throw new RangeError('Fire updates must use consecutive ticks within the battle time limit.');
    validateEnvironment(environment);
    const previous = this.states.map((state) => ({ ...state }));
    const next = previous.map((state) => ({ ...state }));
    const activeSources = new Set(
      previous.flatMap((state, index) => (state.flameStrengthFraction > 0 ? [index] : [])),
    );

    for (const [index, state] of previous.entries()) {
      const profile = MATERIAL_PROFILES[state.materialId];
      const forcing = environment.forcing;
      const windSpeed = Math.hypot(forcing.windMetersPerSecond.x, forcing.windMetersPerSecond.z);
      const wetting =
        (forcing.rainMillimetersPerHour / 80) * MOISTURE_RAIN_RATE_PER_SECOND +
        environment.groundWetnessFraction * MOISTURE_GROUND_RATE_PER_SECOND;
      const drying =
        (1 - forcing.relativeHumidityFraction) *
        (MOISTURE_DRY_RATE_PER_SECOND + windSpeed * 0.0008);
      const current = next[index];
      current.moistureFraction = clamp(state.moistureFraction + (wetting - drying) / TICK_HZ);

      let ignite = state.ignitionTick === tick;
      if (state.flameStrengthFraction <= 0 && state.fuelFraction > 0) {
        let spread = 0;
        for (const sourceIndex of this.neighbors[index]) {
          if (!activeSources.has(sourceIndex)) continue;
          const source = previous[sourceIndex];
          const dx = state.positionMeters.x - source.positionMeters.x;
          const dz = state.positionMeters.z - source.positionMeters.z;
          const distance = Math.hypot(dx, dz);
          const gap = Math.max(0, distance - state.radiusMeters - source.radiusMeters);
          const windAlignment =
            windSpeed <= EPSILON || distance <= EPSILON
              ? 0
              : (dx * forcing.windMetersPerSecond.x + dz * forcing.windMetersPerSecond.z) /
                (distance * windSpeed);
          const windBias = clamp(
            1 + 1.35 * windAlignment * (windSpeed / (windSpeed + 3)),
            0.05,
            2.2,
          );
          spread +=
            MATERIAL_PROFILES[source.materialId].spreadRatePerSecond *
            source.flameStrengthFraction *
            windBias *
            (1 - gap / (MAX_SPREAD_GAP_METERS + 0.001));
        }
        const dryness = clamp(1 - current.moistureFraction / profile.ignitionMoistureLimit);
        const cooling = HEATING_PROGRESS_DECAY_PER_SECOND * (1 + current.moistureFraction);
        current.ignitionProgress = Math.max(
          0,
          state.ignitionProgress + (spread * dryness - cooling) / TICK_HZ,
        );
        ignite ||= current.ignitionProgress >= current.variation;
      }

      if (
        ignite &&
        current.fuelFraction > 0 &&
        current.moistureFraction < profile.ignitionMoistureLimit
      ) {
        current.flameStrengthFraction = clamp(
          (1 - current.moistureFraction / profile.ignitionMoistureLimit) * current.variation,
        );
        current.ignitionProgress = 0;
      } else if (state.flameStrengthFraction > 0) {
        if (current.moistureFraction >= profile.ignitionMoistureLimit) {
          current.flameStrengthFraction = 0;
        } else {
          current.fuelFraction = clamp(
            state.fuelFraction - (profile.burnRatePerSecond * state.variation) / TICK_HZ,
          );
          current.flameStrengthFraction =
            current.fuelFraction <= EPSILON
              ? 0
              : clamp(
                  (1 - current.moistureFraction / profile.ignitionMoistureLimit) *
                    current.variation *
                    Math.min(1, current.fuelFraction * 8),
                );
          if (current.fuelFraction <= EPSILON) current.fuelFraction = 0;
        }
      }

      current.heatFraction = Math.max(
        current.flameStrengthFraction,
        state.heatFraction - HEAT_DECAY_PER_SECOND / TICK_HZ,
      );
      current.smokeStrengthFraction = Math.max(
        current.flameStrengthFraction * profile.smokeScale,
        state.smokeStrengthFraction - SMOKE_DECAY_PER_SECOND / TICK_HZ,
      );
    }

    for (const [index, state] of next.entries()) Object.assign(this.states[index], state);
    this.lastTick = tick;
    this.snapshot = this.createSnapshot(tick, environment);
  }

  private createSnapshot(tick: number, environment: ObservedEnvironment): FireFrame {
    const wind = environment.forcing.windMetersPerSecond;
    const windSpeed = Math.hypot(wind.x, wind.z);
    const patches = this.states.map((state) => {
      const profile = MATERIAL_PROFILES[state.materialId];
      const flameHeightMeters =
        state.radiusMeters * profile.flameHeightScale * state.flameStrengthFraction;
      const smokeHeightMeters = Math.min(
        18,
        state.smokeStrengthFraction * state.radiusMeters * (2.5 + Math.min(2, windSpeed * 0.08)),
      );
      const drift = Math.min(3, windSpeed * 0.12) * state.smokeStrengthFraction;
      const windX = windSpeed > EPSILON ? wind.x / windSpeed : 0;
      const windZ = windSpeed > EPSILON ? wind.z / windSpeed : 0;
      return Object.freeze({
        patchId: state.patchId,
        positionMeters: frozenPosition(state.positionMeters),
        radiusMeters: state.radiusMeters,
        fuelFraction: state.fuelFraction,
        moistureFraction: state.moistureFraction,
        flameStrengthFraction: state.flameStrengthFraction,
        heatFraction: state.heatFraction,
        flameHeightMeters,
        smokeStrengthFraction: state.smokeStrengthFraction,
        smokeCenterMeters: frozenPosition({
          x: state.positionMeters.x + windX * drift,
          y: state.positionMeters.y,
          z: state.positionMeters.z + windZ * drift,
        }),
        smokeRadiusMeters:
          state.radiusMeters *
          state.smokeStrengthFraction *
          (1.2 + Math.min(1.5, windSpeed * 0.06)),
        smokeHeightMeters,
      });
    });
    return Object.freeze({ tick, patches: Object.freeze(patches) });
  }
}
