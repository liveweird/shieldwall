import {
  TICK_HZ,
  type AnimalActivity,
  type AnimalGait,
  type AnimalInitialization,
  type AnimalReplayState,
  type ArenaObstacle,
  type GroundPointMeters,
  type PositionMeters,
} from '../../contracts/src/index.js';
import {
  animalProfile,
  DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS,
  type AnimalProfile,
} from './animalProfiles.js';
import { sampleFireHeat, type FireFrame } from './fire.js';
import { flameSmokeVolumeId, type FireSightSource } from './fireVision.js';
import {
  CHARACTER_RADIUS_METERS,
  distance,
  segmentsWithinDistance,
  type Segment,
  type StaticSpatialFactory,
  type StaticSpatialQueries,
} from './spatial.js';
import type { TerrainModel, TerrainSweep } from './terrain.js';
import { TerrainNavigation } from './terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE, type TerrainTraversalProfile } from './terrainProfiles.js';

const POSITION_EPSILON_METERS = 1e-6;
const WAYPOINT_REACHED_METERS = 0.08;
const ROUTE_RETRY_TICKS = 15;
const FLIGHT_DISTANCE_METERS = 7;
const MAX_ROUTE_POINTS = 128;
const FULL_TURN = Math.PI * 2;
const MOUNTED_CANTER_METERS_PER_SECOND = 5.2;
const RIDER_LOAD_SPEED_KG = 700;
const MOUNTED_CANTER_FATIGUE_FACTOR = 1.8;

export interface AnimalRidingInput {
  readonly destinationMeters?: GroundPointMeters;
  readonly facingRadians?: number;
  readonly gait: 'walk' | 'trot' | 'canter';
  readonly riderLoadKg: number;
  readonly loadSensitiveBraking?: boolean;
  readonly holding?: boolean;
  /** L01 supplies the same load- and injury-qualified profile used by command planning. */
  readonly traversalProfile?: TerrainTraversalProfile;
  /** S27 handler control uses the same single pose authority without making dogs rideable. */
  readonly controlledActivity?: AnimalActivity;
  readonly speedFactor?: number;
  readonly effortFactor?: number;
  readonly clearanceRadiusMeters?: number;
  readonly ignoredWarriorId?: string;
  readonly coupled?: {
    readonly maximumTurnRadiansPerSecond: number;
    canCommit(sweep: Segment, facingRadians: number, inputs: AnimalAdvanceInputs): boolean;
    commit(
      animalPosition: GroundPointMeters,
      facingRadians: number,
      speedMetersPerSecond: number,
    ): void;
    stop(): void;
  };
  readonly draft?: {
    readonly loadKg: number;
    readonly maximumTurnRadiansPerSecond: number;
    readonly brakingMetersPerSecondSquared: number;
    readonly navigationKey: string;
    readonly traversalProfile: TerrainTraversalProfile;
    readonly routeObstacles: readonly ArenaObstacle[];
    terrainSpeedFactor(sweep: Segment, facingRadians: number): number;
    canCommit(sweep: Segment, facingRadians: number, inputs: AnimalAdvanceInputs): boolean;
    commit(
      horsePosition: GroundPointMeters,
      facingRadians: number,
      speedMetersPerSecond: number,
    ): void;
    stop(): void;
  };
}

export interface AnimalLeadInput {
  readonly destinationMeters?: GroundPointMeters;
  readonly facingRadians?: number;
  readonly holding: boolean;
  readonly loaded: boolean;
  readonly handlerEntityId: string;
  readonly coupled: NonNullable<AnimalRidingInput['coupled']>;
}

export interface AnimalSystemState extends AnimalReplayState {
  readonly routeDestinationMeters?: GroundPointMeters;
  readonly routeMeters: GroundPointMeters[];
  readonly replanAfterTick: number;
}

export interface AnimalAdvanceInputs {
  readonly warriorStarts: ReadonlyMap<string, GroundPointMeters>;
  readonly warriorSweeps: ReadonlyMap<string, Segment>;
  readonly groundWetnessFraction: number;
  readonly fire: FireFrame;
  readonly flames: readonly FireSightSource[];
  readonly riding?: ReadonlyMap<string, AnimalRidingInput>;
  readonly leading?: ReadonlyMap<string, AnimalLeadInput>;
  readonly vehicleBlocksSweep?: (sweep: Segment, radiusMeters: number, animalId: string) => boolean;
  readonly canSeePoint: (
    state: AnimalReplayState,
    profile: AnimalProfile,
    point: PositionMeters,
    ignoredVolumeId?: string,
  ) => boolean;
}

interface InternalAnimal {
  readonly profile: AnimalProfile;
  clearanceRadiusMeters: number;
  readonly preferredGait: 'walk' | 'trot' | 'pace';
  readonly waypoints: readonly GroundPointMeters[];
  positionMeters: PositionMeters;
  facingRadians: number;
  activity: AnimalActivity;
  gait: AnimalGait;
  speedMetersPerSecond: number;
  staminaFraction: number;
  fearFraction: number;
  injuryFraction: number;
  nextWaypointIndex: number;
  restUntilTick: number;
  threatPositionMeters?: GroundPointMeters;
  routeThreatPositionMeters?: GroundPointMeters;
  routeDestinationMeters?: GroundPointMeters;
  reachedRiddenDestinationMeters?: GroundPointMeters;
  riddenTraversalKey?: string;
  mountedFordRecoveryPoints?: Map<number, GroundPointMeters>;
  mountedFordTraversalDepthMeters?: number;
  routeMeters: GroundPointMeters[];
  replanAfterTick: number;
}

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function normalizedFacing(value: number): number {
  const normalized = value % FULL_TURN;
  return normalized < 0 ? normalized + FULL_TURN : normalized;
}

function shortestTurn(from: number, to: number): number {
  let delta = normalizedFacing(to) - normalizedFacing(from);
  if (delta > Math.PI) delta -= FULL_TURN;
  if (delta < -Math.PI) delta += FULL_TURN;
  return delta;
}

function travelFacing(from: GroundPointMeters, to: GroundPointMeters): number {
  return normalizedFacing(Math.atan2(to.x - from.x, to.z - from.z));
}

function copyPoint(point: GroundPointMeters): GroundPointMeters {
  return { x: point.x, z: point.z };
}

function frozenPoint(point: GroundPointMeters): GroundPointMeters {
  return Object.freeze(copyPoint(point));
}

function samePoint(left: GroundPointMeters | undefined, right: GroundPointMeters): boolean {
  return left !== undefined && left.x === right.x && left.z === right.z;
}

function assertFinitePoint(point: GroundPointMeters, label: string): void {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.z))
    throw new RangeError(`${label} must contain finite coordinates.`);
}

function validateFreeGait(
  profile: AnimalProfile,
  gait: 'walk' | 'trot' | 'pace',
  entityId: string,
): void {
  const valid = gait === 'walk' || gait === freeMovementFastGait(profile);
  if (!valid)
    throw new RangeError(
      `Animal ${entityId} roam gait ${gait} is not valid for profile ${profile.profileId}.`,
    );
}

function freeMovementFastGait(profile: AnimalProfile): 'trot' | 'pace' {
  return profile.freeMovementFastGait ?? 'trot';
}

function freeGaitSpeed(profile: AnimalProfile, gait: 'walk' | 'trot' | 'pace'): number {
  if (gait === 'walk') return profile.gait.walkMetersPerSecond;
  const speed =
    gait === 'pace' ? profile.gait.paceMetersPerSecond : profile.gait.trotMetersPerSecond;
  if (gait === freeMovementFastGait(profile) && speed !== undefined) return speed;
  throw new RangeError(`Gait ${gait} is not valid for profile ${profile.profileId}.`);
}

function snapshot(animal: InternalAnimal, entityId: string): AnimalSystemState {
  const route = animal.routeMeters.map(frozenPoint);
  Object.freeze(route);
  return Object.freeze({
    entityId,
    profileId: animal.profile.profileId,
    positionMeters: Object.freeze({ ...animal.positionMeters }),
    facingRadians: animal.facingRadians,
    activity: animal.activity,
    gait: animal.gait,
    speedMetersPerSecond: animal.speedMetersPerSecond,
    staminaFraction: animal.staminaFraction,
    fearFraction: animal.fearFraction,
    injuryFraction: animal.injuryFraction,
    nextWaypointIndex: animal.nextWaypointIndex,
    restUntilTick: animal.restUntilTick,
    ...(animal.threatPositionMeters
      ? { threatPositionMeters: frozenPoint(animal.threatPositionMeters) }
      : {}),
    ...(animal.routeThreatPositionMeters
      ? { routeThreatPositionMeters: frozenPoint(animal.routeThreatPositionMeters) }
      : {}),
    ...(animal.routeDestinationMeters
      ? { routeDestinationMeters: frozenPoint(animal.routeDestinationMeters) }
      : {}),
    routeMeters: route,
    replanAfterTick: animal.replanAfterTick,
  });
}

/** Fixed-tick authority for neutral, unhandled S24 animals. */
export class AnimalSystem {
  private readonly animals = new Map<string, InternalAnimal>();
  private readonly navigation = new Map<string, TerrainNavigation>();
  private readonly cargoNavigation = new Map<string, TerrainNavigation>();
  private riddenNavigation?: TerrainNavigation;
  private readonly mountedFordNavigation = new Map<string, TerrainNavigation>();
  private readonly draftNavigation = new Map<string, TerrainNavigation>();
  private readonly staticQueries = new Map<string, StaticSpatialQueries>();
  private snapshot: readonly AnimalSystemState[] = Object.freeze([]);
  private lastTick = 0;
  private disposed = false;

  constructor(
    initials: readonly AnimalInitialization[],
    private readonly terrain: TerrainModel,
    private readonly obstacles: readonly import('../../contracts/src/index.js').ArenaObstacle[],
    spatialFactory?: StaticSpatialFactory,
  ) {
    const sorted = [...initials].sort((left, right) =>
      left.entityId < right.entityId ? -1 : left.entityId > right.entityId ? 1 : 0,
    );
    try {
      for (const initial of sorted) {
        if (this.animals.has(initial.entityId))
          throw new RangeError(
            `Animal entity IDs must be unique; ${initial.entityId} is repeated.`,
          );
        const profile = animalProfile(initial.profileId);
        const preferredGait = initial.roamGait ?? 'walk';
        validateFreeGait(profile, preferredGait, initial.entityId);
        let navigation = this.navigation.get(profile.profileId);
        if (!navigation) {
          navigation = new TerrainNavigation(terrain, obstacles, profile.traversal);
          this.navigation.set(profile.profileId, navigation);
          if (spatialFactory) {
            this.staticQueries.set(
              profile.profileId,
              spatialFactory(terrain.bounds, obstacles, {
                kind: 'cylinder',
                radiusMeters: profile.body.clearanceRadiusMeters,
                heightMeters: profile.body.withersHeightMeters,
              }),
            );
          }
        }
        this.validateGroundedPosition(initial.positionMeters, profile, navigation, 'spawn');
        if (!Number.isFinite(initial.facingRadians))
          throw new RangeError(`Animal ${initial.entityId} facing must be finite.`);
        const waypoints = Object.freeze(
          (initial.roamWaypointsMeters ?? []).map((waypoint, index) => {
            assertFinitePoint(waypoint, `Animal ${initial.entityId} waypoint ${index}`);
            const position = this.groundPosition(waypoint);
            this.validateGroundedPosition(position, profile, navigation!, `waypoint ${index}`);
            return frozenPoint(waypoint);
          }),
        );
        const destination = waypoints[0];
        this.animals.set(initial.entityId, {
          profile,
          clearanceRadiusMeters: profile.body.clearanceRadiusMeters,
          preferredGait,
          waypoints,
          positionMeters: Object.freeze({ ...initial.positionMeters }),
          facingRadians: normalizedFacing(initial.facingRadians),
          activity: waypoints.length ? 'roaming' : 'resting',
          gait: 'stand',
          speedMetersPerSecond: 0,
          staminaFraction: 1,
          fearFraction: 0,
          injuryFraction: 0,
          nextWaypointIndex: 0,
          restUntilTick: 0,
          ...(destination ? { routeDestinationMeters: copyPoint(destination) } : {}),
          routeMeters: [],
          replanAfterTick: 0,
        });
      }
      this.validateAnimalOverlaps();
      this.refreshSnapshot();
    } catch (error) {
      for (const queries of this.staticQueries.values()) queries.dispose();
      this.staticQueries.clear();
      throw error;
    }
  }

  get states(): readonly AnimalSystemState[] {
    return this.snapshot;
  }

  setCargoLoad(entityId: string, loaded: boolean): void {
    const animal = this.animals.get(entityId);
    if (!animal) throw new RangeError(`Unknown animal ${entityId}.`);
    animal.clearanceRadiusMeters = loaded
      ? DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS
      : animal.profile.body.clearanceRadiusMeters;
  }

  cargoClearanceIsValid(entityId: string, radiusMeters: number): boolean {
    const animal = this.animals.get(entityId);
    if (!animal) throw new RangeError(`Unknown animal ${entityId}.`);
    const navigation = new TerrainNavigation(this.terrain, this.obstacles, {
      ...animal.profile.traversal,
      radiusMeters,
    });
    const position = animal.positionMeters;
    return navigation.sweepIsClear({ from: position, to: position });
  }

  cargoPointIsValid(entityId: string, point: GroundPointMeters, radiusMeters: number): boolean {
    const animal = this.animals.get(entityId);
    if (!animal) throw new RangeError(`Unknown animal ${entityId}.`);
    const navigation = new TerrainNavigation(this.terrain, this.obstacles, {
      ...animal.profile.traversal,
      radiusMeters,
    });
    return navigation.sweepIsClear({ from: point, to: point });
  }

  /** Applies a combat injury while retaining the animal's independent condition authority. */
  injure(entityId: string, injuryFraction: number, threatPositionMeters: GroundPointMeters): void {
    if (this.disposed) throw new Error('Animal system has been disposed.');
    const animal = this.animals.get(entityId);
    if (!animal) throw new RangeError(`Unknown animal ${entityId}.`);
    if (!Number.isFinite(injuryFraction) || injuryFraction < 0)
      throw new RangeError('Animal injury must be finite and nonnegative.');
    assertFinitePoint(threatPositionMeters, 'Animal injury threat');
    animal.injuryFraction = clamp(animal.injuryFraction + injuryFraction);
    animal.threatPositionMeters = copyPoint(threatPositionMeters);
    animal.fearFraction = Math.max(
      animal.fearFraction,
      animal.profile.condition.flightFearFraction,
    );
    if (animal.injuryFraction >= animal.profile.condition.incapacityInjuryFraction) {
      animal.activity = 'incapacitated';
      animal.gait = 'stand';
      animal.speedMetersPerSecond = 0;
      animal.routeDestinationMeters = undefined;
      animal.routeMeters = [];
    }
    this.refreshSnapshot();
  }

  blocksSweep(sweep: Segment, radiusMeters: number, ignoredAnimalId?: string): boolean {
    if (!Number.isFinite(radiusMeters) || radiusMeters < 0)
      throw new RangeError('Sweep radius must be finite and nonnegative.');
    for (const [entityId, animal] of this.animals) {
      if (entityId === ignoredAnimalId) continue;
      const position = animal.positionMeters;
      if (
        segmentsWithinDistance(
          sweep,
          { from: position, to: position },
          radiusMeters + animal.clearanceRadiusMeters,
        )
      )
        return true;
    }
    return false;
  }

  advance(tick: number, inputs: AnimalAdvanceInputs): void {
    if (this.disposed) throw new Error('Animal system has been disposed.');
    if (!Number.isInteger(tick) || tick !== this.lastTick + 1)
      throw new RangeError(`Animal ticks must be consecutive; expected ${this.lastTick + 1}.`);
    if (inputs.fire.tick !== tick)
      throw new RangeError(
        `Animal fire frame tick ${inputs.fire.tick} does not match tick ${tick}.`,
      );
    for (const navigation of this.navigation.values())
      navigation.setGroundWetness(inputs.groundWetnessFraction);
    this.riddenNavigation?.setGroundWetness(inputs.groundWetnessFraction);
    for (const navigation of this.mountedFordNavigation.values())
      navigation.setGroundWetness(inputs.groundWetnessFraction);
    for (const navigation of this.draftNavigation.values())
      navigation.setGroundWetness(inputs.groundWetnessFraction);

    const starts = new Map<string, GroundPointMeters>();
    for (const [entityId, animal] of this.animals)
      starts.set(entityId, { x: animal.positionMeters.x, z: animal.positionMeters.z });
    const accepted = new Map<string, Segment>();

    for (const [entityId, animal] of this.animals) {
      this.advanceAnimal(entityId, animal, tick, inputs, starts, accepted);
    }
    this.lastTick = tick;
    this.refreshSnapshot();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const queries of this.staticQueries.values()) queries.dispose();
    this.staticQueries.clear();
  }

  private advanceAnimal(
    entityId: string,
    animal: InternalAnimal,
    tick: number,
    inputs: AnimalAdvanceInputs,
    animalStarts: ReadonlyMap<string, GroundPointMeters>,
    acceptedAnimalSweeps: Map<string, Segment>,
  ): void {
    const profile = animal.profile;
    const condition = profile.condition;
    if (animal.injuryFraction >= condition.incapacityInjuryFraction) {
      animal.activity = 'incapacitated';
      animal.gait = 'stand';
      animal.speedMetersPerSecond = 0;
      this.applyFire(animal, entityId, inputs, {
        from: animal.positionMeters,
        to: animal.positionMeters,
      });
      return;
    }

    const leading = inputs.leading?.get(entityId);
    const riding = inputs.riding?.get(entityId);
    if (leading && profile.profileId !== 'dromedary-v1')
      throw new RangeError(`Animal ${entityId} is not eligible for dromedary lead input.`);
    if (riding && profile.profileId === 'dromedary-v1')
      throw new RangeError(`Dromedary ${entityId} does not support riding or draft input.`);
    if (leading)
      animal.clearanceRadiusMeters = leading.loaded
        ? DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS
        : profile.body.clearanceRadiusMeters;
    if (leading && animal.fearFraction < condition.flightFearFraction) {
      const clearanceRadiusMeters = animal.clearanceRadiusMeters;
      this.advanceRiddenAnimal(
        entityId,
        animal,
        {
          ...(leading.destinationMeters ? { destinationMeters: leading.destinationMeters } : {}),
          ...(leading.facingRadians === undefined ? {} : { facingRadians: leading.facingRadians }),
          gait: 'walk',
          riderLoadKg: 0,
          holding: leading.holding,
          controlledActivity: leading.holding ? 'resting' : 'roaming',
          speedFactor: leading.loaded ? 0.8 : 1,
          effortFactor: leading.loaded ? 1.25 : 1,
          clearanceRadiusMeters,
          ignoredWarriorId: leading.handlerEntityId,
          coupled: leading.coupled,
          traversalProfile: { ...profile.traversal, radiusMeters: clearanceRadiusMeters },
        },
        tick,
        inputs,
        animalStarts,
        acceptedAnimalSweeps,
      );
      return;
    }
    if (riding && (riding.draft || animal.fearFraction < condition.flightFearFraction)) {
      this.advanceRiddenAnimal(
        entityId,
        animal,
        riding,
        tick,
        inputs,
        animalStarts,
        acceptedAnimalSweeps,
      );
      return;
    }
    animal.reachedRiddenDestinationMeters = undefined;
    animal.riddenTraversalKey = undefined;
    animal.mountedFordRecoveryPoints = undefined;
    animal.mountedFordTraversalDepthMeters = undefined;

    const fleeing = animal.fearFraction >= condition.flightFearFraction;
    const forcedRest =
      !fleeing &&
      ((animal.restUntilTick > 0 && animal.staminaFraction < condition.resumeStaminaFraction) ||
        animal.staminaFraction <= condition.forcedRestStaminaFraction);
    if (forcedRest && animal.restUntilTick <= tick)
      animal.restUntilTick = tick + condition.minimumRestTicks;
    if (
      !fleeing &&
      tick >= animal.restUntilTick &&
      animal.staminaFraction >= condition.resumeStaminaFraction
    )
      animal.restUntilTick = 0;

    animal.activity = fleeing
      ? 'fleeing'
      : animal.restUntilTick > tick || !animal.waypoints.length
        ? 'resting'
        : 'roaming';
    this.updateDestination(animal, tick);

    const traversal = {
      ...profile.traversal,
      radiusMeters: animal.clearanceRadiusMeters,
    };
    const navigation = this.navigationForAnimal(animal, inputs.groundWetnessFraction);
    const start = { x: animal.positionMeters.x, z: animal.positionMeters.z };
    const target = this.routeTarget(animal, tick, navigation);
    const intendedGait =
      animal.activity === 'resting' || !target
        ? 'stand'
        : animal.activity === 'fleeing'
          ? freeMovementFastGait(profile)
          : animal.preferredGait;
    const requestedSpeed = intendedGait === 'stand' ? 0 : freeGaitSpeed(profile, intendedGait);
    let speedCap = requestedSpeed;
    let alignBeforeMovement = false;
    let probeSweep: TerrainSweep | undefined;
    if (target && requestedSpeed > 0) {
      const desiredFacing = travelFacing(start, target);
      const turnDelta = shortestTurn(animal.facingRadians, desiredFacing);
      const maximumTurn = profile.gait.maxTurnRadiansPerSecond / TICK_HZ;
      animal.facingRadians = normalizedFacing(
        animal.facingRadians + clamp(turnDelta, -maximumTurn, maximumTurn),
      );
      const probeAllowance = Math.min(distance(start, target), requestedSpeed / TICK_HZ);
      const probe = {
        from: start,
        to: {
          x: start.x + Math.sin(animal.facingRadians) * probeAllowance,
          z: start.z + Math.cos(animal.facingRadians) * probeAllowance,
        },
      };
      probeSweep = this.terrain.inspectSweep(probe, traversal, inputs.groundWetnessFraction);
      speedCap = probeSweep.traversable ? requestedSpeed * probeSweep.speedFactor : 0;
      if (freeMovementFastGait(profile) === 'pace') {
        const remaining = distance(start, target);
        const nextTarget = this.nextRouteTarget(animal);
        const nextTurn = nextTarget
          ? Math.abs(shortestTurn(desiredFacing, travelFacing(target, nextTarget)))
          : 0;
        const needsArrivalStop = nextTurn > 0.3;
        if (needsArrivalStop) {
          const brakingSpeed = Math.sqrt(
            Math.max(0, 2 * profile.gait.decelerationMetersPerSecondSquared * remaining),
          );
          speedCap = Math.min(speedCap, brakingSpeed);
        }
        alignBeforeMovement = Math.abs(turnDelta) > 0.08;
        if (alignBeforeMovement) speedCap = 0;
      }
    }
    const speedDelta =
      (speedCap >= animal.speedMetersPerSecond
        ? profile.gait.accelerationMetersPerSecondSquared
        : profile.gait.decelerationMetersPerSecondSquared) / TICK_HZ;
    const nextSpeed = alignBeforeMovement
      ? 0
      : speedCap >= animal.speedMetersPerSecond
        ? Math.min(speedCap, animal.speedMetersPerSecond + speedDelta)
        : Math.max(speedCap, animal.speedMetersPerSecond - speedDelta);

    let sweep: Segment = { from: start, to: start };
    let terrainSweep: TerrainSweep | undefined;
    if (target && nextSpeed > 0) {
      const remaining = distance(start, target);
      const probePlanarDistance = Math.min(remaining, requestedSpeed / TICK_HZ);
      const groundDistanceRatio =
        probeSweep && probePlanarDistance > 0
          ? probeSweep.groundDistanceMeters / probePlanarDistance
          : 1;
      const allowance = Math.min(remaining, nextSpeed / TICK_HZ / groundDistanceRatio);
      const to = {
        x: start.x + Math.sin(animal.facingRadians) * allowance,
        z: start.z + Math.cos(animal.facingRadians) * allowance,
      };
      sweep = { from: start, to };
      terrainSweep = this.terrain.inspectSweep(sweep, traversal, inputs.groundWetnessFraction);
    } else if (probeSweep) {
      terrainSweep = probeSweep;
    }

    const moved =
      distance(sweep.from, sweep.to) > 0 &&
      terrainSweep?.traversable === true &&
      this.staticSweepIsClear(animal, sweep, navigation) &&
      this.mixedSweepIsClear(entityId, animal, sweep, inputs, animalStarts, acceptedAnimalSweeps);
    if (moved) {
      acceptedAnimalSweeps.set(entityId, sweep);
      animal.positionMeters = Object.freeze(this.groundPosition(sweep.to));
      animal.speedMetersPerSecond = terrainSweep!.groundDistanceMeters * TICK_HZ;
      animal.gait = intendedGait;
      const fatigue =
        terrainSweep!.effortDistanceMeters *
        (intendedGait === freeMovementFastGait(profile)
          ? condition.trotFatiguePerEffortMeter
          : condition.walkFatiguePerEffortMeter);
      animal.staminaFraction = clamp(animal.staminaFraction - fatigue);
      this.consumeReachedRoutePoints(animal);
    } else {
      animal.speedMetersPerSecond = 0;
      animal.gait = 'stand';
      animal.staminaFraction = clamp(
        animal.staminaFraction + condition.recoveryPerSecond / TICK_HZ,
      );
    }

    const acceptedSweep = moved ? sweep : { from: start, to: start };
    this.applyFire(animal, entityId, inputs, acceptedSweep);
    if (animal.injuryFraction >= condition.incapacityInjuryFraction) {
      animal.activity = 'incapacitated';
      animal.gait = 'stand';
      animal.speedMetersPerSecond = 0;
      animal.routeMeters = [];
    }
  }

  private advanceRiddenAnimal(
    entityId: string,
    animal: InternalAnimal,
    riding: AnimalRidingInput,
    tick: number,
    inputs: AnimalAdvanceInputs,
    animalStarts: ReadonlyMap<string, GroundPointMeters>,
    acceptedAnimalSweeps: Map<string, Segment>,
  ): void {
    if (animal.profile.species !== 'horse' && riding.controlledActivity === undefined)
      throw new RangeError(`Animal ${entityId} is not eligible to be ridden.`);
    if (!Number.isFinite(riding.riderLoadKg) || riding.riderLoadKg < 0)
      throw new RangeError('Rider load must be finite and nonnegative.');
    if (
      riding.speedFactor !== undefined &&
      (!Number.isFinite(riding.speedFactor) || riding.speedFactor <= 0)
    )
      throw new RangeError('Animal control speed factor must be finite and positive.');
    if (
      riding.effortFactor !== undefined &&
      (!Number.isFinite(riding.effortFactor) || riding.effortFactor <= 0)
    )
      throw new RangeError('Animal control effort factor must be finite and positive.');
    if (riding.destinationMeters)
      assertFinitePoint(riding.destinationMeters, `Animal ${entityId} mounted destination`);
    if (riding.facingRadians !== undefined && !Number.isFinite(riding.facingRadians))
      throw new RangeError('Mounted facing must be finite.');

    const profile = animal.profile;
    const condition = profile.condition;
    const start = { x: animal.positionMeters.x, z: animal.positionMeters.z };
    const startFacingRadians = animal.facingRadians;
    let mountedDestination = riding.destinationMeters;
    let mountedFordRecoveryDepth: number | undefined;
    if (riding.traversalProfile) {
      animal.mountedFordRecoveryPoints ??= new Map();
      for (const depth of [0.76, 0.78, 0.84, 0.9]) {
        if (depth > riding.traversalProfile.maxWadingDepthMeters + 1e-6) continue;
        const tierProfile = {
          ...riding.traversalProfile,
          // A retreat can stop within the waypoint tolerance and must still fit at the lower depth.
          radiusMeters: riding.traversalProfile.radiusMeters + WAYPOINT_REACHED_METERS,
          maxWadingDepthMeters: depth,
        };
        if (
          this.terrain.inspectSweep(
            { from: start, to: start },
            tierProfile,
            inputs.groundWetnessFraction,
          ).traversable
        )
          animal.mountedFordRecoveryPoints.set(depth, copyPoint(start));
      }
      const qualifiedAtStart = this.terrain.inspectSweep(
        { from: start, to: start },
        riding.traversalProfile,
        inputs.groundWetnessFraction,
      ).traversable;
      if (qualifiedAtStart) {
        animal.mountedFordTraversalDepthMeters = riding.traversalProfile.maxWadingDepthMeters;
      } else {
        mountedDestination = animal.mountedFordRecoveryPoints.get(
          riding.traversalProfile.maxWadingDepthMeters,
        );
        if (mountedDestination) mountedFordRecoveryDepth = animal.mountedFordTraversalDepthMeters;
      }
    }
    const traversal = riding.traversalProfile
      ? {
          ...riding.traversalProfile,
          maxWadingDepthMeters: Math.max(
            riding.traversalProfile.maxWadingDepthMeters,
            mountedFordRecoveryDepth ?? 0,
          ),
        }
      : ({
          ...profile.traversal,
          maxWadingDepthMeters: Math.min(
            profile.traversal.maxWadingDepthMeters,
            INFANTRY_TRAVERSAL_PROFILE.maxWadingDepthMeters,
          ),
        } satisfies TerrainTraversalProfile);
    const routeTraversal = riding.draft?.traversalProfile ?? traversal;
    let navigation: TerrainNavigation;
    if (riding.draft) {
      navigation = this.draftNavigation.get(riding.draft.navigationKey)!;
      if (!navigation) {
        navigation = new TerrainNavigation(
          this.terrain,
          [...this.obstacles, ...riding.draft.routeObstacles],
          routeTraversal,
        );
        navigation.setGroundWetness(inputs.groundWetnessFraction);
        if (this.draftNavigation.size >= 12)
          this.draftNavigation.delete(this.draftNavigation.keys().next().value!);
        this.draftNavigation.set(riding.draft.navigationKey, navigation);
      }
    } else if (riding.controlledActivity !== undefined) {
      navigation = this.navigation.get(profile.profileId)!;
    } else if (riding.traversalProfile) {
      const traversalKey = JSON.stringify(traversal);
      navigation = this.mountedFordNavigation.get(traversalKey)!;
      if (!navigation) {
        navigation = new TerrainNavigation(this.terrain, this.obstacles, traversal);
        navigation.setGroundWetness(inputs.groundWetnessFraction);
        if (this.mountedFordNavigation.size >= 12)
          this.mountedFordNavigation.delete(this.mountedFordNavigation.keys().next().value!);
        this.mountedFordNavigation.set(traversalKey, navigation);
      }
      if (animal.riddenTraversalKey !== traversalKey) {
        animal.riddenTraversalKey = traversalKey;
        animal.routeMeters = [];
        animal.replanAfterTick = tick;
      }
    } else {
      if (!this.riddenNavigation) {
        this.riddenNavigation = new TerrainNavigation(this.terrain, this.obstacles, traversal);
        this.riddenNavigation.setGroundWetness(inputs.groundWetnessFraction);
      }
      navigation = this.riddenNavigation;
    }
    animal.activity =
      riding.controlledActivity ??
      (riding.holding ? 'resting' : riding.draft ? 'pulling' : 'ridden');
    this.updateRiddenDestination(
      animal,
      mountedDestination === riding.destinationMeters
        ? riding
        : { ...riding, destinationMeters: mountedDestination },
      tick,
    );
    if (
      animal.staminaFraction <= condition.forcedRestStaminaFraction &&
      animal.restUntilTick <= tick
    )
      animal.restUntilTick = tick + condition.minimumRestTicks;
    if (tick >= animal.restUntilTick && animal.staminaFraction >= condition.resumeStaminaFraction)
      animal.restUntilTick = 0;
    const resting = animal.restUntilTick > 0;
    const target = riding.holding ? undefined : this.routeTarget(animal, tick, navigation);
    if (
      !animal.routeDestinationMeters &&
      animal.speedMetersPerSecond === 0 &&
      riding.facingRadians !== undefined
    ) {
      const maximumTurn =
        Math.min(
          profile.gait.maxTurnRadiansPerSecond,
          riding.coupled?.maximumTurnRadiansPerSecond ?? Number.POSITIVE_INFINITY,
        ) / TICK_HZ;
      animal.facingRadians = normalizedFacing(
        animal.facingRadians +
          clamp(
            shortestTurn(animal.facingRadians, riding.facingRadians),
            -maximumTurn,
            maximumTurn,
          ),
      );
    }

    const baseSpeed =
      riding.gait === 'walk'
        ? profile.gait.walkMetersPerSecond
        : riding.gait === 'trot'
          ? profile.gait.trotMetersPerSecond
          : MOUNTED_CANTER_METERS_PER_SECOND;
    if (riding.draft && (!Number.isFinite(riding.draft.loadKg) || riding.draft.loadKg < 0))
      throw new RangeError('Draft load must be finite and nonnegative.');
    const totalLoadKg = riding.riderLoadKg + (riding.draft?.loadKg ?? 0);
    const loadFactor = 1 / (1 + totalLoadKg / RIDER_LOAD_SPEED_KG);
    const currentDraftTraction =
      riding.draft?.terrainSpeedFactor({ from: start, to: start }, animal.facingRadians) ?? 1;
    const injuryFactor = Math.max(
      0.45,
      1 - 0.5 * (animal.injuryFraction / condition.incapacityInjuryFraction),
    );
    const staminaFactor = animal.staminaFraction >= 0.4 ? 1 : 0.55 + animal.staminaFraction * 1.125;
    const requestedSpeed =
      target && !resting
        ? baseSpeed * loadFactor * injuryFactor * staminaFactor * (riding.speedFactor ?? 1)
        : 0;

    let speedCap = requestedSpeed;
    let probeSweep: TerrainSweep | undefined;
    if (target && requestedSpeed > 0) {
      const desiredFacing = travelFacing(start, target);
      const turnDelta = shortestTurn(animal.facingRadians, desiredFacing);
      const speedFraction = Math.min(1, animal.speedMetersPerSecond / Math.max(baseSpeed, 1e-9));
      const turnFactor = Math.max(0.45, 1 - speedFraction * 0.5) * loadFactor;
      const maximumTurn =
        Math.min(
          profile.gait.maxTurnRadiansPerSecond * turnFactor,
          riding.coupled?.maximumTurnRadiansPerSecond ?? Number.POSITIVE_INFINITY,
          riding.draft?.maximumTurnRadiansPerSecond ?? Number.POSITIVE_INFINITY,
        ) / TICK_HZ;
      animal.facingRadians = normalizedFacing(
        animal.facingRadians + clamp(turnDelta, -maximumTurn, maximumTurn),
      );

      const remaining = distance(start, target);
      const probeAllowance = Math.min(remaining, requestedSpeed / TICK_HZ);
      const probe = {
        from: start,
        to: {
          x: start.x + Math.sin(animal.facingRadians) * probeAllowance,
          z: start.z + Math.cos(animal.facingRadians) * probeAllowance,
        },
      };
      probeSweep = this.terrain.inspectSweep(probe, traversal, inputs.groundWetnessFraction);
      const draftTraction = riding.draft?.terrainSpeedFactor(probe, animal.facingRadians) ?? 1;
      const turnSpeedFactor = Math.max(0.25, Math.cos(Math.abs(turnDelta)));
      const braking =
        (riding.draft?.brakingMetersPerSecondSquared ??
          profile.gait.decelerationMetersPerSecondSquared) *
        (riding.draft ? loadFactor * draftTraction : riding.loadSensitiveBraking ? loadFactor : 1);
      const brakingSpeed = Math.sqrt(Math.max(0, 2 * braking * remaining));
      speedCap = probeSweep.traversable
        ? Math.min(
            requestedSpeed * probeSweep.speedFactor * draftTraction * turnSpeedFactor,
            brakingSpeed,
          )
        : 0;
    }

    const acceleration =
      profile.gait.accelerationMetersPerSecondSquared * loadFactor * currentDraftTraction;
    const deceleration = riding.draft
      ? riding.draft.brakingMetersPerSecondSquared * loadFactor * currentDraftTraction
      : riding.loadSensitiveBraking
        ? profile.gait.decelerationMetersPerSecondSquared * loadFactor
        : profile.gait.decelerationMetersPerSecondSquared / loadFactor;
    const speedDelta =
      (speedCap >= animal.speedMetersPerSecond ? acceleration : deceleration) / TICK_HZ;
    const nextSpeed =
      speedCap >= animal.speedMetersPerSecond
        ? Math.min(speedCap, animal.speedMetersPerSecond + speedDelta)
        : Math.max(speedCap, animal.speedMetersPerSecond - speedDelta);

    let sweep: Segment = { from: start, to: start };
    let terrainSweep: TerrainSweep | undefined;
    if (nextSpeed > 0) {
      const remaining = target ? distance(start, target) : Number.POSITIVE_INFINITY;
      const probePlanarDistance = Math.min(remaining, requestedSpeed / TICK_HZ);
      const groundDistanceRatio =
        probeSweep && probePlanarDistance > 0
          ? probeSweep.groundDistanceMeters / probePlanarDistance
          : 1;
      const allowance = Math.min(remaining, nextSpeed / TICK_HZ / groundDistanceRatio);
      sweep = {
        from: start,
        to: {
          x: start.x + Math.sin(animal.facingRadians) * allowance,
          z: start.z + Math.cos(animal.facingRadians) * allowance,
        },
      };
      terrainSweep = this.terrain.inspectSweep(sweep, traversal, inputs.groundWetnessFraction);
    } else if (probeSweep) {
      terrainSweep = probeSweep;
    }

    const coupledTurnCommitted =
      distance(sweep.from, sweep.to) === 0 &&
      animal.facingRadians !== startFacingRadians &&
      (riding.coupled?.canCommit(sweep, animal.facingRadians, inputs) ?? false);
    const moved =
      distance(sweep.from, sweep.to) > 0 &&
      terrainSweep?.traversable === true &&
      this.staticSweepIsClear(animal, sweep, riding.traversalProfile ? navigation : undefined) &&
      this.mixedSweepIsClear(
        entityId,
        animal,
        sweep,
        inputs,
        animalStarts,
        acceptedAnimalSweeps,
        riding.clearanceRadiusMeters,
        riding.ignoredWarriorId,
      ) &&
      (riding.coupled?.canCommit(sweep, animal.facingRadians, inputs) ?? true) &&
      (riding.draft?.canCommit(sweep, animal.facingRadians, inputs) ?? true);
    if (moved) {
      acceptedAnimalSweeps.set(entityId, sweep);
      animal.positionMeters = Object.freeze(this.groundPosition(sweep.to));
      animal.speedMetersPerSecond = terrainSweep!.groundDistanceMeters * TICK_HZ;
      riding.draft?.commit(
        animal.positionMeters,
        animal.facingRadians,
        animal.speedMetersPerSecond,
      );
      riding.coupled?.commit(
        animal.positionMeters,
        animal.facingRadians,
        animal.speedMetersPerSecond,
      );
      const activeGait = requestedSpeed > 0 || animal.gait === 'stand' ? riding.gait : animal.gait;
      animal.gait = activeGait;
      const gaitFatigue =
        activeGait === 'walk'
          ? condition.walkFatiguePerEffortMeter
          : condition.trotFatiguePerEffortMeter *
            (activeGait === 'canter' ? MOUNTED_CANTER_FATIGUE_FACTOR : 1);
      animal.staminaFraction = clamp(
        animal.staminaFraction -
          (terrainSweep!.effortDistanceMeters * gaitFatigue * (riding.effortFactor ?? 1)) /
            loadFactor,
      );
      this.consumeRiddenRoutePoints(animal);
    } else {
      animal.speedMetersPerSecond = 0;
      animal.gait = 'stand';
      animal.staminaFraction = clamp(
        animal.staminaFraction + condition.recoveryPerSecond / TICK_HZ,
      );
      if (target && nextSpeed > 0) {
        animal.routeMeters = [];
        animal.replanAfterTick = tick + ROUTE_RETRY_TICKS;
      }
      if (riding.draft) {
        animal.facingRadians = startFacingRadians;
        riding.draft.stop();
      }
      if (coupledTurnCommitted) {
        riding.coupled!.commit(animal.positionMeters, animal.facingRadians, 0);
      } else if (riding.coupled) {
        animal.facingRadians = startFacingRadians;
        riding.coupled.stop();
      }
    }

    this.applyFire(animal, entityId, inputs, moved ? sweep : { from: start, to: start });
    if (animal.injuryFraction >= condition.incapacityInjuryFraction) {
      animal.activity = 'incapacitated';
      animal.gait = 'stand';
      animal.speedMetersPerSecond = 0;
      animal.routeDestinationMeters = undefined;
      animal.routeMeters = [];
    }
  }

  private updateRiddenDestination(
    animal: InternalAnimal,
    riding: AnimalRidingInput,
    tick: number,
  ): void {
    const destination = riding.holding ? undefined : riding.destinationMeters;
    if (!destination) {
      animal.routeDestinationMeters = undefined;
      animal.routeMeters = [];
      animal.reachedRiddenDestinationMeters = undefined;
      return;
    }
    if (samePoint(animal.reachedRiddenDestinationMeters, destination)) return;
    if (samePoint(animal.routeDestinationMeters, destination)) return;
    animal.reachedRiddenDestinationMeters = undefined;
    animal.routeDestinationMeters = copyPoint(destination);
    animal.routeThreatPositionMeters = undefined;
    animal.routeMeters = [];
    animal.replanAfterTick = tick;
  }

  private consumeRiddenRoutePoints(animal: InternalAnimal): void {
    const current = animal.positionMeters;
    while (
      animal.routeMeters.length &&
      distance(current, animal.routeMeters[0]) <= WAYPOINT_REACHED_METERS
    )
      animal.routeMeters.shift();
    if (animal.routeMeters.length || !animal.routeDestinationMeters) return;
    if (distance(current, animal.routeDestinationMeters) <= WAYPOINT_REACHED_METERS) {
      animal.reachedRiddenDestinationMeters = copyPoint(animal.routeDestinationMeters);
      animal.routeDestinationMeters = undefined;
    }
  }

  private updateDestination(animal: InternalAnimal, tick: number): void {
    let destination: GroundPointMeters | undefined;
    if (animal.activity === 'fleeing' && animal.threatPositionMeters) {
      if (
        animal.routeDestinationMeters &&
        samePoint(animal.routeThreatPositionMeters, animal.threatPositionMeters)
      )
        return;
      const from = animal.positionMeters;
      const dx = from.x - animal.threatPositionMeters.x;
      const dz = from.z - animal.threatPositionMeters.z;
      const length = Math.hypot(dx, dz);
      const facing = length > 1e-9 ? Math.atan2(dx, dz) : animal.facingRadians + Math.PI;
      const radius = animal.clearanceRadiusMeters;
      destination = {
        x: clamp(
          from.x + Math.sin(facing) * FLIGHT_DISTANCE_METERS,
          this.terrain.bounds.minX + radius,
          this.terrain.bounds.maxX - radius,
        ),
        z: clamp(
          from.z + Math.cos(facing) * FLIGHT_DISTANCE_METERS,
          this.terrain.bounds.minZ + radius,
          this.terrain.bounds.maxZ - radius,
        ),
      };
      animal.routeThreatPositionMeters = copyPoint(animal.threatPositionMeters);
      if (distance(from, destination) <= WAYPOINT_REACHED_METERS) destination = undefined;
    } else {
      animal.routeThreatPositionMeters = undefined;
      if (animal.activity === 'roaming') {
        for (let visited = 0; visited < animal.waypoints.length; visited += 1) {
          const waypoint = animal.waypoints[animal.nextWaypointIndex];
          if (distance(animal.positionMeters, waypoint) > WAYPOINT_REACHED_METERS) {
            destination = waypoint;
            break;
          }
          animal.nextWaypointIndex = (animal.nextWaypointIndex + 1) % animal.waypoints.length;
        }
        if (!destination) animal.activity = 'resting';
      }
    }
    if (!destination) {
      animal.routeDestinationMeters = undefined;
      animal.routeMeters = [];
      return;
    }
    if (!samePoint(animal.routeDestinationMeters, destination)) {
      animal.routeDestinationMeters = copyPoint(destination);
      animal.routeMeters = [];
      animal.replanAfterTick = tick;
    }
  }

  private routeTarget(
    animal: InternalAnimal,
    tick: number,
    navigation = this.navigation.get(animal.profile.profileId)!,
  ): GroundPointMeters | undefined {
    const destination = animal.routeDestinationMeters;
    if (!destination) return undefined;
    if (!animal.routeMeters.length && tick >= animal.replanAfterTick) {
      const start = { x: animal.positionMeters.x, z: animal.positionMeters.z };
      const route = navigation.route(start, destination, [{ x: 0, z: 0 }]);
      animal.routeMeters = route?.slice(0, MAX_ROUTE_POINTS).map(copyPoint) ?? [];
      animal.replanAfterTick = route ? tick : tick + ROUTE_RETRY_TICKS;
    }
    return animal.routeMeters[0];
  }

  private nextRouteTarget(animal: InternalAnimal): GroundPointMeters | undefined {
    if (animal.routeMeters.length > 1) return animal.routeMeters[1];
    if (animal.activity !== 'roaming' || !animal.waypoints.length) return undefined;
    return animal.waypoints[(animal.nextWaypointIndex + 1) % animal.waypoints.length];
  }

  private consumeReachedRoutePoints(animal: InternalAnimal): void {
    const current = animal.positionMeters;
    while (
      animal.routeMeters.length &&
      distance(current, animal.routeMeters[0]) <= WAYPOINT_REACHED_METERS
    )
      animal.routeMeters.shift();
    if (animal.routeMeters.length || !animal.routeDestinationMeters) return;
    if (distance(current, animal.routeDestinationMeters) > WAYPOINT_REACHED_METERS) return;
    if (animal.activity === 'roaming' && animal.waypoints.length) {
      animal.nextWaypointIndex = (animal.nextWaypointIndex + 1) % animal.waypoints.length;
      animal.routeDestinationMeters = copyPoint(animal.waypoints[animal.nextWaypointIndex]);
      animal.replanAfterTick = this.lastTick + 1;
    } else {
      animal.routeDestinationMeters = undefined;
    }
  }

  private navigationForAnimal(
    animal: InternalAnimal,
    groundWetnessFraction: number,
  ): TerrainNavigation {
    if (animal.clearanceRadiusMeters === animal.profile.body.clearanceRadiusMeters)
      return this.navigation.get(animal.profile.profileId)!;
    const key = `${animal.profile.profileId}:${animal.clearanceRadiusMeters}`;
    let navigation = this.cargoNavigation.get(key);
    if (!navigation) {
      navigation = new TerrainNavigation(this.terrain, this.obstacles, {
        ...animal.profile.traversal,
        radiusMeters: animal.clearanceRadiusMeters,
      });
      this.cargoNavigation.set(key, navigation);
    }
    navigation.setGroundWetness(groundWetnessFraction);
    return navigation;
  }

  private staticSweepIsClear(
    animal: InternalAnimal,
    sweep: Segment,
    navigation = this.navigation.get(animal.profile.profileId)!,
  ): boolean {
    if (!navigation.sweepIsClear(sweep)) return false;
    const queries = this.staticQueries.get(animal.profile.profileId);
    if (!queries) return true;
    return queries.liftedSweepIsClear
      ? queries.liftedSweepIsClear(this.terrain.splitGroundSegment(sweep))
      : queries.sweepIsClear(sweep);
  }

  private mixedSweepIsClear(
    entityId: string,
    animal: InternalAnimal,
    sweep: Segment,
    inputs: AnimalAdvanceInputs,
    animalStarts: ReadonlyMap<string, GroundPointMeters>,
    acceptedAnimalSweeps: ReadonlyMap<string, Segment>,
    clearanceRadiusMeters?: number,
    ignoredWarriorId?: string,
  ): boolean {
    const radius = clearanceRadiusMeters ?? animal.profile.body.clearanceRadiusMeters;
    for (const [warriorId, start] of inputs.warriorStarts) {
      if (warriorId === ignoredWarriorId) continue;
      if (
        segmentsWithinDistance(sweep, { from: start, to: start }, radius + CHARACTER_RADIUS_METERS)
      )
        return false;
      const warriorSweep = inputs.warriorSweeps.get(warriorId);
      if (
        warriorSweep &&
        segmentsWithinDistance(
          sweep,
          warriorSweep,
          radius + CHARACTER_RADIUS_METERS + (warriorSweep.deviationMeters ?? 0),
        )
      )
        return false;
    }
    for (const [otherId, start] of animalStarts) {
      if (otherId === entityId) continue;
      const other = this.animals.get(otherId)!;
      const separation = radius + other.clearanceRadiusMeters;
      if (segmentsWithinDistance(sweep, { from: start, to: start }, separation)) return false;
      const otherSweep = acceptedAnimalSweeps.get(otherId);
      if (otherSweep && segmentsWithinDistance(sweep, otherSweep, separation)) return false;
    }
    return !(inputs.vehicleBlocksSweep?.(sweep, radius, entityId) ?? false);
  }

  private applyFire(
    animal: InternalAnimal,
    entityId: string,
    inputs: AnimalAdvanceInputs,
    sweep: Segment,
  ): void {
    const profile = animal.profile;
    const from = this.groundPosition(sweep.from);
    const to = this.groundPosition(sweep.to);
    const heat = sampleFireHeat(inputs.fire, from, to, this.obstacles);
    let pressure = heat.strengthFraction;
    let threat = heat.sourcePositionMeters
      ? { x: heat.sourcePositionMeters.x, z: heat.sourcePositionMeters.z }
      : undefined;
    const state = snapshot(animal, entityId);
    for (const flame of inputs.flames) {
      if (flame.kind !== 'flame') continue;
      const target = {
        x: flame.positionMeters.x,
        y: flame.positionMeters.y + flame.heightMeters * 0.8,
        z: flame.positionMeters.z,
      };
      const reach = flame.radiusMeters + 6;
      const range = Math.hypot(
        target.x - animal.positionMeters.x,
        target.y - (animal.positionMeters.y + profile.eyeHeightMeters),
        target.z - animal.positionMeters.z,
      );
      const visiblePressure = flame.strengthFraction * Math.max(0, 1 - range / reach);
      if (visiblePressure <= pressure) continue;
      if (!inputs.canSeePoint(state, profile, target, flameSmokeVolumeId(flame))) continue;
      pressure = visiblePressure;
      threat = { x: flame.positionMeters.x, z: flame.positionMeters.z };
    }
    animal.fearFraction = clamp(
      Math.max(animal.fearFraction - profile.condition.fearDecayPerSecond / TICK_HZ, pressure),
    );
    if (pressure > 0 && threat) animal.threatPositionMeters = threat;
    else if (animal.fearFraction <= profile.condition.calmFearFraction)
      animal.threatPositionMeters = undefined;
    if (heat.strengthFraction > profile.condition.heatInjuryThreshold) {
      animal.injuryFraction = clamp(
        animal.injuryFraction +
          ((heat.strengthFraction - profile.condition.heatInjuryThreshold) *
            profile.condition.heatInjuryPerSecond) /
            TICK_HZ,
      );
    }
  }

  private validateGroundedPosition(
    position: PositionMeters,
    profile: AnimalProfile,
    navigation: TerrainNavigation,
    label: string,
  ): void {
    if (
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      !Number.isFinite(position.z)
    )
      throw new RangeError(`Animal ${label} must contain finite coordinates.`);
    const sample = this.terrain.sample(position);
    if (!sample || Math.abs(position.y - sample.heightMeters) > POSITION_EPSILON_METERS)
      throw new RangeError(`Animal ${label} must be centered on terrain height.`);
    const point = { x: position.x, z: position.z };
    if (!navigation.sweepIsClear({ from: point, to: point }))
      throw new RangeError(`Animal ${label} is not valid for profile ${profile.profileId}.`);
    const queries = this.staticQueries.get(profile.profileId);
    if (
      queries &&
      !(queries.liftedSweepIsClear
        ? queries.liftedSweepIsClear(this.terrain.splitGroundSegment({ from: point, to: point }))
        : queries.sweepIsClear({ from: point, to: point }))
    )
      throw new RangeError(`Animal ${label} overlaps static geometry.`);
  }

  private validateAnimalOverlaps(): void {
    const entries = [...this.animals.entries()];
    for (let left = 0; left < entries.length; left += 1) {
      const [leftId, first] = entries[left];
      for (let right = left + 1; right < entries.length; right += 1) {
        const [rightId, second] = entries[right];
        if (
          distance(first.positionMeters, second.positionMeters) <
          first.profile.body.clearanceRadiusMeters + second.profile.body.clearanceRadiusMeters
        )
          throw new RangeError(`Animals ${leftId} and ${rightId} overlap at initialization.`);
      }
    }
  }

  private groundPosition(point: GroundPointMeters): PositionMeters {
    const sample = this.terrain.sample(point);
    if (!sample) throw new RangeError('Animal position lies outside terrain.');
    return { x: point.x, y: sample.heightMeters, z: point.z };
  }

  private refreshSnapshot(): void {
    this.snapshot = Object.freeze(
      [...this.animals.entries()].map(([entityId, animal]) => snapshot(animal, entityId)),
    );
  }
}
