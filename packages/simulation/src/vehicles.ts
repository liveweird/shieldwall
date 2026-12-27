import {
  TICK_HZ,
  type GroundPointMeters,
  type PositionMeters,
  type VehicleInitialization,
  type VehicleReplayState,
} from '../../contracts/src/index.js';
import { sampleFireHeat, type FireFrame } from './fire.js';
import {
  CHARACTER_RADIUS_METERS,
  STATIC_SAFETY_METERS,
  expandForFormation,
  pointInside,
  segmentsWithinDistance,
  type Segment,
  type StaticSpatialFactory,
  type StaticSpatialQueries,
} from './spatial.js';
import type { TerrainModel } from './terrain.js';
import { vehicleProfile, type VehicleProfile } from './vehicleProfiles.js';

const EPSILON = 1e-9;

interface InternalVehicle {
  readonly factionId: string;
  readonly profile: VehicleProfile;
  positionMeters: PositionMeters;
  facingRadians: number;
  speedMetersPerSecond: number;
  integrityFraction: number;
  readonly cargoMassKilograms: number;
  cargoConditionFraction: number;
}

export interface VehicleSweepInputs {
  readonly ignoredWarriorId: string;
  readonly ignoredHorseId: string;
  readonly groundWetnessFraction: number;
  readonly warriorStarts: ReadonlyMap<string, GroundPointMeters>;
  readonly warriorSweeps: ReadonlyMap<string, Segment>;
  readonly animalBlocksSweep: (
    sweep: Segment,
    radiusMeters: number,
    ignoredAnimalId: string,
  ) => boolean;
}

function normalizedFacing(value: number): number {
  const full = Math.PI * 2;
  const normalized = value % full;
  return normalized < 0 ? normalized + full : normalized;
}

function shortestTurn(from: number, to: number): number {
  const full = Math.PI * 2;
  let delta = normalizedFacing(to) - normalizedFacing(from);
  if (delta > Math.PI) delta -= full;
  if (delta < -Math.PI) delta += full;
  return delta;
}

function clearanceRadius(profile: VehicleProfile): number {
  return Math.hypot(profile.body.lengthMeters / 2, profile.body.widthMeters / 2);
}

function centerBehindHorse(
  horse: GroundPointMeters,
  facingRadians: number,
  hitchOffsetMeters: number,
): GroundPointMeters {
  return {
    x: horse.x - Math.sin(facingRadians) * hitchOffsetMeters,
    z: horse.z - Math.cos(facingRadians) * hitchOffsetMeters,
  };
}

function snapshot(vehicleId: string, vehicle: InternalVehicle): VehicleReplayState {
  return Object.freeze({
    vehicleId,
    factionId: vehicle.factionId,
    profileId: vehicle.profile.profileId,
    positionMeters: Object.freeze({ ...vehicle.positionMeters }),
    facingRadians: vehicle.facingRadians,
    speedMetersPerSecond: vehicle.speedMetersPerSecond,
    integrityFraction: vehicle.integrityFraction,
    cargoMassKilograms: vehicle.cargoMassKilograms,
    cargoConditionFraction: vehicle.cargoConditionFraction,
    status: vehicle.integrityFraction <= 0 ? 'destroyed' : 'intact',
  });
}

/** Fixed-tick authority for draft-vehicle pose, load and condition. */
export class VehicleSystem {
  private readonly vehicles = new Map<string, InternalVehicle>();
  private readonly staticQueries = new Map<string, StaticSpatialQueries>();
  private readonly acceptedSweeps = new Map<string, Segment>();
  private snapshot: readonly VehicleReplayState[] = Object.freeze([]);
  private disposed = false;

  constructor(
    initials: readonly VehicleInitialization[],
    private readonly terrain: TerrainModel,
    private readonly obstacles: readonly import('../../contracts/src/index.js').ArenaObstacle[],
    spatialFactory?: StaticSpatialFactory,
  ) {
    try {
      for (const initial of [...initials].sort((a, b) => a.vehicleId.localeCompare(b.vehicleId))) {
        if (this.vehicles.has(initial.vehicleId))
          throw new RangeError(`Vehicle IDs must be unique; ${initial.vehicleId} is repeated.`);
        const profile = vehicleProfile(initial.profileId);
        if (
          !Number.isFinite(initial.cargoMassKilograms) ||
          initial.cargoMassKilograms < 0 ||
          initial.cargoMassKilograms > profile.maximumCargoMassKilograms
        )
          throw new RangeError(
            `Vehicle ${initial.vehicleId} cargo mass exceeds its profile capacity.`,
          );
        if (!Number.isFinite(initial.facingRadians))
          throw new RangeError(`Vehicle ${initial.vehicleId} facing must be finite.`);
        const sample = terrain.sample(initial.positionMeters);
        if (!sample || Math.abs(sample.heightMeters - initial.positionMeters.y) > 1e-6)
          throw new RangeError(`Vehicle ${initial.vehicleId} must start at the terrain elevation.`);
        const stationary = terrain.inspectSweep(
          { from: initial.positionMeters, to: initial.positionMeters },
          profile.traversal,
        );
        if (!stationary.traversable)
          throw new RangeError(`Vehicle ${initial.vehicleId} starts on impassable terrain.`);
        if (
          obstacles.some(({ boundsMeters }) =>
            pointInside(
              expandForFormation(
                boundsMeters,
                [{ x: 0, z: 0 }],
                clearanceRadius(profile) + STATIC_SAFETY_METERS,
              ),
              initial.positionMeters,
            ),
          )
        )
          throw new RangeError(`Vehicle ${initial.vehicleId} overlaps a static obstacle.`);
        this.vehicles.set(initial.vehicleId, {
          factionId: initial.factionId,
          profile,
          positionMeters: Object.freeze({ ...initial.positionMeters }),
          facingRadians: normalizedFacing(initial.facingRadians),
          speedMetersPerSecond: 0,
          integrityFraction: 1,
          cargoMassKilograms: initial.cargoMassKilograms,
          cargoConditionFraction: 1,
        });
        if (spatialFactory) {
          this.staticQueries.set(
            initial.vehicleId,
            spatialFactory(terrain.bounds, obstacles, {
              kind: 'cylinder',
              radiusMeters: clearanceRadius(profile),
              heightMeters: profile.body.heightMeters,
            }),
          );
        }
      }
      this.validateOverlaps();
      this.refreshSnapshot();
    } catch (error) {
      for (const query of this.staticQueries.values()) query.dispose();
      throw error;
    }
  }

  get states(): readonly VehicleReplayState[] {
    return this.snapshot;
  }

  beginMovementTick(): void {
    this.acceptedSweeps.clear();
  }

  totalDraftMassKilograms(vehicleId: string): number {
    const vehicle = this.requireVehicle(vehicleId);
    return vehicle.profile.emptyMassKilograms + vehicle.cargoMassKilograms;
  }

  draftLimits(vehicleId: string) {
    const profile = this.requireVehicle(vehicleId).profile;
    return {
      maximumTurnRadiansPerSecond: profile.maximumTurnRadiansPerSecond,
      brakingMetersPerSecondSquared: profile.brakingMetersPerSecondSquared,
    };
  }

  coupledTerrainSpeedFactor(
    vehicleId: string,
    horseSweep: Segment,
    facingRadians: number,
    groundWetnessFraction: number,
  ): number {
    const vehicle = this.requireVehicle(vehicleId);
    const stationary =
      Math.abs(horseSweep.to.x - horseSweep.from.x) <= EPSILON &&
      Math.abs(horseSweep.to.z - horseSweep.from.z) <= EPSILON;
    const destination = stationary
      ? {
          x: vehicle.positionMeters.x + Math.sin(facingRadians) * 0.01,
          z: vehicle.positionMeters.z + Math.cos(facingRadians) * 0.01,
        }
      : centerBehindHorse(horseSweep.to, facingRadians, vehicle.profile.body.hitchOffsetMeters);
    const inspected = this.terrain.inspectSweep(
      {
        from: vehicle.positionMeters,
        to: destination,
      },
      vehicle.profile.traversal,
      groundWetnessFraction,
    );
    return inspected.traversable ? inspected.speedFactor : 0;
  }

  isCoupledAt(vehicleId: string, horse: GroundPointMeters, facingRadians: number): boolean {
    const vehicle = this.requireVehicle(vehicleId);
    const expected = centerBehindHorse(
      horse,
      facingRadians,
      vehicle.profile.body.hitchOffsetMeters,
    );
    return (
      Math.hypot(expected.x - vehicle.positionMeters.x, expected.z - vehicle.positionMeters.z) <=
        0.35 && Math.abs(shortestTurn(vehicle.facingRadians, facingRadians)) <= 0.05
    );
  }

  canCommitCoupledSweep(
    vehicleId: string,
    horseSweep: Segment,
    facingRadians: number,
    inputs: VehicleSweepInputs,
  ): boolean {
    const vehicle = this.requireVehicle(vehicleId);
    if (vehicle.integrityFraction <= 0) return false;
    const turn = Math.abs(shortestTurn(vehicle.facingRadians, facingRadians));
    if (turn > vehicle.profile.maximumTurnRadiansPerSecond / TICK_HZ + EPSILON) return false;
    const to = centerBehindHorse(
      horseSweep.to,
      facingRadians,
      vehicle.profile.body.hitchOffsetMeters,
    );
    const sweep = { from: vehicle.positionMeters, to };
    const terrainSweep = this.terrain.inspectSweep(
      sweep,
      vehicle.profile.traversal,
      inputs.groundWetnessFraction,
    );
    if (!terrainSweep.traversable) return false;
    const staticQueries = this.staticQueries.get(vehicleId);
    if (
      staticQueries &&
      !(staticQueries.liftedSweepIsClear
        ? staticQueries.liftedSweepIsClear(this.terrain.splitGroundSegment(sweep))
        : staticQueries.sweepIsClear(sweep))
    )
      return false;
    const radius = clearanceRadius(vehicle.profile);
    for (const [warriorId, start] of inputs.warriorStarts) {
      if (warriorId === inputs.ignoredWarriorId) continue;
      if (
        segmentsWithinDistance(sweep, { from: start, to: start }, radius + CHARACTER_RADIUS_METERS)
      )
        return false;
      const warriorSweep = inputs.warriorSweeps.get(warriorId);
      if (
        warriorSweep &&
        segmentsWithinDistance(sweep, warriorSweep, radius + CHARACTER_RADIUS_METERS)
      )
        return false;
    }
    if (inputs.animalBlocksSweep(sweep, radius, inputs.ignoredHorseId)) return false;
    for (const [otherId, other] of this.vehicles) {
      if (otherId === vehicleId) continue;
      if (
        segmentsWithinDistance(
          sweep,
          { from: other.positionMeters, to: other.positionMeters },
          radius + clearanceRadius(other.profile),
        )
      )
        return false;
      const accepted = this.acceptedSweeps.get(otherId);
      if (
        accepted &&
        segmentsWithinDistance(sweep, accepted, radius + clearanceRadius(other.profile))
      )
        return false;
    }
    return true;
  }

  commitCoupledSweep(
    vehicleId: string,
    horsePosition: GroundPointMeters,
    facingRadians: number,
    speedMetersPerSecond: number,
  ): void {
    const vehicle = this.requireVehicle(vehicleId);
    const point = centerBehindHorse(
      horsePosition,
      facingRadians,
      vehicle.profile.body.hitchOffsetMeters,
    );
    const sample = this.terrain.sample(point)!;
    this.acceptedSweeps.set(vehicleId, { from: vehicle.positionMeters, to: point });
    vehicle.positionMeters = Object.freeze({ x: point.x, y: sample.heightMeters, z: point.z });
    vehicle.facingRadians = normalizedFacing(facingRadians);
    vehicle.speedMetersPerSecond = speedMetersPerSecond;
    this.refreshSnapshot();
  }

  stop(vehicleId: string): void {
    const vehicle = this.requireVehicle(vehicleId);
    if (vehicle.speedMetersPerSecond === 0) return;
    vehicle.speedMetersPerSecond = 0;
    this.refreshSnapshot();
  }

  advanceDamage(tick: number, fire: FireFrame): void {
    if (fire.tick !== tick)
      throw new RangeError(`Vehicle fire frame tick ${fire.tick} does not match tick ${tick}.`);
    for (const vehicle of this.vehicles.values()) {
      const heat = sampleFireHeat(
        fire,
        vehicle.positionMeters,
        vehicle.positionMeters,
        this.obstacles,
      ).strengthFraction;
      if (heat <= 0) continue;
      vehicle.integrityFraction = Math.max(
        0,
        vehicle.integrityFraction - (heat * vehicle.profile.fireDamagePerSecond) / TICK_HZ,
      );
      if (vehicle.cargoMassKilograms > 0)
        vehicle.cargoConditionFraction = Math.max(
          0,
          vehicle.cargoConditionFraction -
            (heat * vehicle.profile.cargoFireDamagePerSecond) / TICK_HZ,
        );
      if (vehicle.integrityFraction <= 0) vehicle.speedMetersPerSecond = 0;
    }
    this.refreshSnapshot();
  }

  blocksSweep(sweep: Segment, radiusMeters: number, ignoredVehicleId?: string): boolean {
    for (const [vehicleId, vehicle] of this.vehicles) {
      if (vehicleId === ignoredVehicleId) continue;
      if (
        segmentsWithinDistance(
          sweep,
          { from: vehicle.positionMeters, to: vehicle.positionMeters },
          radiusMeters + clearanceRadius(vehicle.profile),
        )
      )
        return true;
      const accepted = this.acceptedSweeps.get(vehicleId);
      if (
        accepted &&
        segmentsWithinDistance(sweep, accepted, radiusMeters + clearanceRadius(vehicle.profile))
      )
        return true;
    }
    return false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const query of this.staticQueries.values()) query.dispose();
    this.staticQueries.clear();
  }

  private requireVehicle(vehicleId: string): InternalVehicle {
    if (this.disposed) throw new Error('Vehicle system has been disposed.');
    const vehicle = this.vehicles.get(vehicleId);
    if (!vehicle) throw new RangeError(`Unknown vehicle ${vehicleId}.`);
    return vehicle;
  }

  private validateOverlaps(): void {
    const entries = [...this.vehicles.entries()];
    for (let left = 0; left < entries.length; left += 1) {
      for (let right = left + 1; right < entries.length; right += 1) {
        const [leftId, first] = entries[left];
        const [rightId, second] = entries[right];
        if (
          Math.hypot(
            first.positionMeters.x - second.positionMeters.x,
            first.positionMeters.z - second.positionMeters.z,
          ) <
          clearanceRadius(first.profile) + clearanceRadius(second.profile)
        )
          throw new RangeError(`Vehicles ${leftId} and ${rightId} overlap at initialization.`);
      }
    }
  }

  private refreshSnapshot(): void {
    this.snapshot = Object.freeze(
      [...this.vehicles.entries()].map(([vehicleId, vehicle]) => snapshot(vehicleId, vehicle)),
    );
  }
}

export function draftSeatPosition(vehicle: VehicleReplayState): PositionMeters {
  const profile = vehicleProfile(vehicle.profileId);
  const forward = profile.body.lengthMeters * 0.22;
  return {
    x: vehicle.positionMeters.x + Math.sin(vehicle.facingRadians) * forward,
    y:
      vehicle.positionMeters.y +
      Math.max(profile.body.wheelRadiusMeters, profile.body.heightMeters * 0.72),
    z: vehicle.positionMeters.z + Math.cos(vehicle.facingRadians) * forward,
  };
}
