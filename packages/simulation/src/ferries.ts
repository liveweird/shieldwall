import {
  TICK_HZ,
  type ArenaBoundsMeters,
  type ArenaObstacle,
  type FerryContact,
  type FerryCorridor,
  type FerryInitialization,
  type FerryLanding,
  type FerryManifest,
  type FerryReplayState,
  type GroundPointMeters,
  type Identifier,
  type LivingEntity,
  type PositionMeters,
  type WaterTransportDefinition,
} from '../../contracts/src/index.js';
import { ferryProfile, type FerryProfile } from './ferryProfiles.js';
import { sampleFireHeat, type FireFrame } from './fire.js';
import { canFollowOrders } from './morale.js';
import type { VisualFrame } from './perception.js';
import {
  CHARACTER_RADIUS_METERS,
  STATIC_SAFETY_METERS,
  distanceSquared,
  insetBounds,
  pointInside,
  segmentEntersBounds,
  segmentsWithinDistance,
  type Segment,
} from './spatial.js';
import type { TerrainModel } from './terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from './terrainProfiles.js';

const EPSILON = 1e-9;

interface InternalFerry {
  readonly factionId: Identifier;
  readonly profile: FerryProfile;
  readonly corridorId: Identifier;
  positionMeters: PositionMeters;
  facingRadians: number;
  speedMetersPerSecond: number;
  phase: FerryReplayState['phase'];
  landingId?: Identifier;
  destinationLandingId?: Identifier;
  routeLegIndex?: number;
  routeTranslateAfterTick?: number;
  manifest?: FerryManifest;
  readonly moored?: true;
  integrityFraction?: number;
  status?: 'intact' | 'destroyed';
}

export interface FerryAdvanceInputs {
  readonly entities: ReadonlyMap<Identifier, LivingEntity>;
  readonly group: (groupId: Identifier) => FerryGroupInput | undefined;
  readonly cargoMassKilograms?: (vesselId: Identifier) => number;
  readonly cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean;
  readonly cargoBlocksHull?: (sweep: Segment, radiusMeters: number) => boolean;
}

export interface FerryAdvanceResult {
  readonly movementAuthorityChanged: boolean;
  readonly completedVesselIds: readonly Identifier[];
  readonly cancelledVesselIds: readonly Identifier[];
}

export interface FerryFireDamageResult {
  readonly newlyDestroyedVesselIds: readonly Identifier[];
  readonly movementAuthorityChanged: boolean;
}

export interface FerryGroupInput {
  readonly groupId: Identifier;
  readonly groupRevision: number;
  readonly factionId: Identifier;
  readonly memberIds: readonly Identifier[];
  readonly passengerMassKilograms: number;
}

function normalizedFacing(from: GroundPointMeters, to: GroundPointMeters): number {
  const raw = Math.atan2(to.x - from.x, to.z - from.z);
  return raw < 0 ? raw + Math.PI * 2 : raw;
}

function normalizedRadians(value: number): number {
  const fullTurn = Math.PI * 2;
  const normalized = value % fullTurn;
  return normalized < 0 ? normalized + fullTurn : normalized;
}

function shortestSignedAngle(from: number, to: number): number {
  const fullTurn = Math.PI * 2;
  return ((((to - from + Math.PI) % fullTurn) + fullTurn) % fullTurn) - Math.PI;
}

function copyManifest(manifest: FerryManifest): FerryManifest {
  return Object.freeze({
    groupId: manifest.groupId,
    groupRevision: manifest.groupRevision,
    memberIds: Object.freeze([...manifest.memberIds]) as string[],
    passengerMassKilograms: manifest.passengerMassKilograms,
    phase: manifest.phase,
    ...(manifest.completeTick === undefined ? {} : { completeTick: manifest.completeTick }),
  });
}

function snapshot(vesselId: Identifier, ferry: InternalFerry): FerryReplayState {
  return Object.freeze({
    vesselId,
    factionId: ferry.factionId,
    profileId: ferry.profile.profileId,
    corridorId: ferry.corridorId,
    positionMeters: Object.freeze({ ...ferry.positionMeters }),
    facingRadians: ferry.facingRadians,
    speedMetersPerSecond: ferry.speedMetersPerSecond,
    phase: ferry.phase,
    ...(ferry.landingId === undefined ? {} : { landingId: ferry.landingId }),
    ...(ferry.destinationLandingId === undefined
      ? {}
      : { destinationLandingId: ferry.destinationLandingId }),
    ...(ferry.routeLegIndex === undefined ? {} : { routeLegIndex: ferry.routeLegIndex }),
    ...(ferry.moored === undefined ? {} : { moored: ferry.moored }),
    ...(ferry.integrityFraction === undefined
      ? {}
      : { integrityFraction: ferry.integrityFraction, status: ferry.status! }),
    ...(ferry.manifest === undefined ? {} : { manifest: copyManifest(ferry.manifest) }),
  });
}

/** Fixed-tick authority for authored ferry corridors and whole-group transfers. */
export class FerrySystem {
  private readonly landings = new Map<Identifier, FerryLanding>();
  private readonly corridors = new Map<Identifier, FerryCorridor>();
  private readonly ferries = new Map<Identifier, InternalFerry>();
  private snapshot: readonly FerryReplayState[] = Object.freeze([]);

  constructor(
    definition: WaterTransportDefinition,
    private readonly terrain: TerrainModel,
    private readonly arena: ArenaBoundsMeters,
    private readonly obstacles: readonly ArenaObstacle[],
  ) {
    for (const landing of definition.landings) {
      if (this.landings.has(landing.landingId))
        throw new RangeError(`Ferry landing IDs must be unique; ${landing.landingId} is repeated.`);
      this.validateLanding(landing);
      this.landings.set(landing.landingId, structuredClone(landing));
    }
    for (const corridor of definition.corridors) {
      if (this.corridors.has(corridor.corridorId))
        throw new RangeError(
          `Ferry corridor IDs must be unique; ${corridor.corridorId} is repeated.`,
        );
      if (corridor.landingIds.some((id) => !this.landings.has(id)))
        throw new RangeError(
          `Ferry corridor ${corridor.corridorId} references an unknown landing.`,
        );
      this.validateCorridor(corridor, ferryProfile('shuttle-ferry-v1'));
      this.corridors.set(corridor.corridorId, structuredClone(corridor));
    }
    for (const initial of definition.vessels) this.addFerry(initial);
    this.refreshSnapshot();
  }

  get states(): readonly FerryReplayState[] {
    return this.snapshot;
  }

  get publicLandings(): FerryLanding[] {
    return [...this.landings.values()].map((landing) => structuredClone(landing));
  }

  get publicCorridors(): FerryCorridor[] {
    return [...this.corridors.values()].map((corridor) => structuredClone(corridor));
  }

  controlsEntity(entityId: Identifier): boolean {
    return this.states.some(({ manifest }) => manifest?.memberIds.includes(entityId));
  }

  hasEntityAboard(entityId: Identifier): boolean {
    return this.states.some(
      ({ manifest }) => manifest?.phase !== 'boarding' && manifest?.memberIds.includes(entityId),
    );
  }

  controlsGroup(groupId: Identifier): boolean {
    return this.states.some(({ manifest }) => manifest?.groupId === groupId);
  }

  blocksSweep(sweep: Segment, radiusMeters: number): boolean {
    return this.states.some((ferry) =>
      segmentsWithinDistance(
        sweep,
        { from: ferry.positionMeters, to: ferry.positionMeters },
        radiusMeters +
          Math.hypot(
            ferryProfile(ferry.profileId).body.lengthMeters,
            ferryProfile(ferry.profileId).body.widthMeters,
          ) /
            2,
      ),
    );
  }

  commandAvailable(
    kind: 'board-ferry' | 'cross-ferry' | 'disembark-ferry' | 'cancel-ferry',
    vesselId: Identifier,
    group: FerryGroupInput,
    landingId: Identifier | undefined,
    entities: ReadonlyMap<Identifier, LivingEntity>,
    cargoMassKilograms = 0,
    cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean,
  ): boolean {
    const ferry = this.ferries.get(vesselId);
    if (!ferry || ferry.factionId !== group.factionId || ferry.status === 'destroyed') return false;
    if (kind === 'board-ferry')
      return this.canBoard(ferry, group, entities, cargoMassKilograms, cargoBlocksTransfer);
    if (ferry.manifest?.groupId !== group.groupId) return false;
    if (kind === 'cancel-ferry')
      return (
        ferry.manifest.phase === 'boarding' ||
        ferry.manifest.phase === 'disembarking' ||
        ferry.manifest.phase === 'awaiting-landing'
      );
    if (kind === 'disembark-ferry')
      return ferry.phase === 'docked' && ferry.manifest.phase === 'aboard';
    if (ferry.moored) return false;
    const corridor = this.corridors.get(ferry.corridorId)!;
    return (
      ferry.phase === 'docked' &&
      ferry.manifest.phase === 'aboard' &&
      landingId !== undefined &&
      landingId !== ferry.landingId &&
      corridor.landingIds.includes(landingId)
    );
  }

  execute(
    kind: 'board-ferry' | 'cross-ferry' | 'disembark-ferry' | 'cancel-ferry',
    vesselId: Identifier,
    group: FerryGroupInput,
    landingId: Identifier | undefined,
    tick: number,
  ): void {
    const ferry = this.ferries.get(vesselId)!;
    if (kind === 'board-ferry') {
      ferry.manifest = copyManifest({
        groupId: group.groupId,
        groupRevision: group.groupRevision,
        memberIds: [...group.memberIds],
        passengerMassKilograms: group.passengerMassKilograms,
        phase: 'boarding',
        completeTick: tick + ferry.profile.transferTicks,
      });
    } else if (kind === 'cross-ferry') {
      ferry.phase = 'crossing';
      ferry.landingId = undefined;
      ferry.destinationLandingId = landingId!;
      if (this.corridors.get(ferry.corridorId)!.waypointsMeters?.length) {
        ferry.routeLegIndex = 1;
        ferry.routeTranslateAfterTick = undefined;
      }
    } else if (kind === 'disembark-ferry') {
      ferry.manifest = copyManifest({
        ...ferry.manifest!,
        phase: 'disembarking',
        completeTick: tick + ferry.profile.transferTicks,
      });
    } else {
      this.cancelTransfer(vesselId);
    }
    this.refreshSnapshot();
  }

  cancelTransfer(vesselId: Identifier): void {
    const ferry = this.ferries.get(vesselId);
    if (!ferry?.manifest) return;
    if (ferry.manifest.phase === 'boarding') ferry.manifest = undefined;
    else if (ferry.manifest.phase === 'disembarking' || ferry.manifest.phase === 'awaiting-landing')
      ferry.manifest = copyManifest({
        ...ferry.manifest,
        phase: 'aboard',
        completeTick: undefined,
      });
    else if (ferry.phase === 'crossing') {
      ferry.phase = 'blocked';
      ferry.speedMetersPerSecond = 0;
    }
    this.refreshSnapshot();
  }

  cargoBayPosition(vesselId: Identifier): PositionMeters | undefined {
    const ferry = this.ferries.get(vesselId);
    if (!ferry) return undefined;
    return {
      x:
        ferry.positionMeters.x +
        Math.cos(ferry.facingRadians) * ferry.profile.cargoBayLateralMeters +
        Math.sin(ferry.facingRadians) * ferry.profile.cargoBayForwardMeters,
      y: ferry.positionMeters.y + ferry.profile.deckElevationMeters,
      z:
        ferry.positionMeters.z +
        -Math.sin(ferry.facingRadians) * ferry.profile.cargoBayLateralMeters +
        Math.cos(ferry.facingRadians) * ferry.profile.cargoBayForwardMeters,
    };
  }

  advanceFireDamage(tick: number, frame: FireFrame): FerryFireDamageResult {
    if (frame.tick !== tick)
      throw new RangeError(`Ferry fire frame tick ${frame.tick} does not match tick ${tick}.`);
    const newlyDestroyedVesselIds: Identifier[] = [];
    let movementAuthorityChanged = false;
    let changed = false;
    for (const [vesselId, ferry] of this.ferries) {
      if (ferry.integrityFraction === undefined || ferry.status === 'destroyed') continue;
      const heat = Math.max(
        ...this.hullFireSamplePoints(ferry).map(
          (point) => sampleFireHeat(frame, point, point, this.obstacles).strengthFraction,
        ),
      );
      if (heat <= 0) continue;
      ferry.integrityFraction = Math.max(
        0,
        ferry.integrityFraction - (heat * ferry.profile.fireDamagePerSecond) / TICK_HZ,
      );
      changed = true;
      if (ferry.integrityFraction > 0) continue;
      ferry.integrityFraction = 0;
      ferry.status = 'destroyed';
      ferry.speedMetersPerSecond = 0;
      if (ferry.manifest?.phase === 'boarding') {
        ferry.manifest = undefined;
        movementAuthorityChanged = true;
      } else if (ferry.manifest) {
        ferry.manifest = copyManifest({
          ...ferry.manifest,
          phase: 'awaiting-landing',
          completeTick: undefined,
        });
      }
      newlyDestroyedVesselIds.push(vesselId);
    }
    if (changed) this.refreshSnapshot();
    return { newlyDestroyedVesselIds, movementAuthorityChanged };
  }

  advance(tick: number, inputs: FerryAdvanceInputs): FerryAdvanceResult {
    let movementAuthorityChanged = false;
    const completedVesselIds: Identifier[] = [];
    const cancelledVesselIds: Identifier[] = [];
    for (const [vesselId, ferry] of this.ferries) {
      const manifest = ferry.manifest;
      if (manifest?.phase === 'boarding' && manifest.completeTick === tick) {
        const group = inputs.group(manifest.groupId);
        if (
          !group ||
          !this.boardingReservationIsValid(
            ferry,
            manifest,
            group,
            inputs.entities,
            inputs.cargoMassKilograms?.(vesselId) ?? 0,
            inputs.cargoBlocksTransfer,
          )
        ) {
          ferry.manifest = undefined;
          cancelledVesselIds.push(vesselId);
        } else {
          ferry.manifest = copyManifest({
            ...manifest,
            passengerMassKilograms: group.passengerMassKilograms,
            phase: 'aboard',
            completeTick: undefined,
          });
          completedVesselIds.push(vesselId);
        }
        movementAuthorityChanged = true;
      }
      if (
        (ferry.phase === 'crossing' || ferry.phase === 'blocked') &&
        this.advanceCrossing(ferry, inputs, tick)
      )
        completedVesselIds.push(vesselId);
      const current = ferry.manifest;
      if (
        current?.phase === 'disembarking' &&
        current.completeTick !== undefined &&
        current.completeTick <= tick
      ) {
        if (this.shoreIsClear(ferry, inputs.entities, inputs.cargoBlocksTransfer)) {
          this.completeDisembark(ferry, inputs.entities);
          completedVesselIds.push(vesselId);
        } else
          ferry.manifest = copyManifest({
            ...current,
            phase: 'awaiting-landing',
            completeTick: undefined,
          });
      } else if (
        current?.phase === 'awaiting-landing' &&
        this.shoreIsClear(ferry, inputs.entities, inputs.cargoBlocksTransfer)
      ) {
        this.completeDisembark(ferry, inputs.entities);
        completedVesselIds.push(vesselId);
      }
      if (ferry.manifest && ferry.manifest.phase !== 'boarding')
        this.positionPassengers(ferry, inputs.entities);
      if (current && !ferry.manifest) movementAuthorityChanged = true;
    }
    this.refreshSnapshot();
    return { movementAuthorityChanged, completedVesselIds, cancelledVesselIds };
  }

  private addFerry(initial: FerryInitialization): void {
    if (this.ferries.has(initial.vesselId))
      throw new RangeError(`Ferry vessel IDs must be unique; ${initial.vesselId} is repeated.`);
    const corridor = this.corridors.get(initial.corridorId);
    if (!corridor || !corridor.landingIds.includes(initial.landingId))
      throw new RangeError(`Ferry ${initial.vesselId} references an invalid corridor or landing.`);
    const landing = this.landings.get(initial.landingId)!;
    const profile = ferryProfile(initial.profileId);
    this.ferries.set(initial.vesselId, {
      factionId: initial.factionId,
      profile,
      corridorId: initial.corridorId,
      positionMeters: Object.freeze({ ...landing.berthPositionMeters }),
      facingRadians: landing.facingRadians,
      speedMetersPerSecond: 0,
      phase: 'docked',
      landingId: landing.landingId,
      ...(initial.moored === undefined ? {} : { moored: initial.moored }),
      ...(initial.initialIntegrityFraction === undefined
        ? {}
        : {
            integrityFraction: initial.initialIntegrityFraction,
            status: 'intact' as const,
          }),
    });
  }

  private hullFireSamplePoints(ferry: InternalFerry): PositionMeters[] {
    const halfLength = ferry.profile.body.lengthMeters / 2;
    const halfWidth = ferry.profile.body.widthMeters / 2;
    const offsets = [
      [0, 0],
      [-halfWidth, -halfLength],
      [halfWidth, -halfLength],
      [-halfWidth, halfLength],
      [halfWidth, halfLength],
      [0, -halfLength],
      [0, halfLength],
      [-halfWidth, 0],
      [halfWidth, 0],
    ] as const;
    return offsets.map(([lateral, forward]) => ({
      x:
        ferry.positionMeters.x +
        Math.cos(ferry.facingRadians) * lateral +
        Math.sin(ferry.facingRadians) * forward,
      y: ferry.positionMeters.y,
      z:
        ferry.positionMeters.z -
        Math.sin(ferry.facingRadians) * lateral +
        Math.cos(ferry.facingRadians) * forward,
    }));
  }

  private validateLanding(landing: FerryLanding): void {
    const berth = this.terrain.sample(landing.berthPositionMeters);
    if (
      !berth ||
      berth.waterSurfaceMeters === undefined ||
      Math.abs(berth.waterSurfaceMeters - landing.berthPositionMeters.y) > EPSILON
    )
      throw new RangeError(
        `Ferry landing ${landing.landingId} berth must lie on the water surface.`,
      );
    const safeInfantryBounds = insetBounds(this.arena, [{ x: 0, z: 0 }]);
    const maximumReach = ferryProfile('shuttle-ferry-v1').maximumBerthToShoreMeters;
    for (const [index, slot] of landing.shoreSlotsMeters.entries()) {
      const sample = this.terrain.sample(slot);
      if (
        !sample ||
        !pointInside(safeInfantryBounds, slot) ||
        Math.abs(sample.heightMeters - slot.y) > EPSILON ||
        sample.waterDepthMeters > 0 ||
        !this.terrain.inspectSweep({ from: slot, to: slot }, INFANTRY_TRAVERSAL_PROFILE).traversable
      )
        throw new RangeError(
          `Ferry landing ${landing.landingId} shore slots must lie on dry terrain.`,
        );
      if (
        this.obstacles.some(({ boundsMeters }) =>
          pointInside(
            {
              minX: boundsMeters.minX - CHARACTER_RADIUS_METERS - STATIC_SAFETY_METERS,
              maxX: boundsMeters.maxX + CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS,
              minZ: boundsMeters.minZ - CHARACTER_RADIUS_METERS - STATIC_SAFETY_METERS,
              maxZ: boundsMeters.maxZ + CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS,
            },
            slot,
          ),
        )
      )
        throw new RangeError(`Ferry landing ${landing.landingId} shore slot overlaps an obstacle.`);
      if (distanceSquared(slot, landing.berthPositionMeters) > maximumReach ** 2)
        throw new RangeError(
          `Ferry landing ${landing.landingId} has a shore slot beyond transfer reach.`,
        );
      if (
        landing.shoreSlotsMeters
          .slice(0, index)
          .some(
            (other) => distanceSquared(slot, other) < (2 * CHARACTER_RADIUS_METERS) ** 2 - EPSILON,
          )
      )
        throw new RangeError(`Ferry landing ${landing.landingId} has overlapping shore slots.`);
    }
  }

  private validateCorridor(corridor: FerryCorridor, profile: FerryProfile): void {
    const [from, to] = corridor.landingIds.map((id) => this.landings.get(id)!);
    if (corridor.waypointsMeters?.length) {
      const waypoints = corridor.waypointsMeters;
      for (const [index, waypoint] of waypoints.entries()) {
        const sample = this.terrain.sample(waypoint);
        if (
          !sample ||
          sample.waterSurfaceMeters === undefined ||
          Math.abs(sample.waterSurfaceMeters - waypoint.y) > EPSILON
        )
          throw new RangeError(
            `Ferry corridor ${corridor.corridorId} waypoint ${index + 1} must lie on the water surface.`,
          );
        if (
          [from.berthPositionMeters, to.berthPositionMeters].some(
            (berth) => distanceSquared(waypoint, berth) <= EPSILON,
          )
        )
          throw new RangeError(
            `Ferry corridor ${corridor.corridorId} has an interior waypoint at a berth.`,
          );
      }
      const points = [from.berthPositionMeters, ...waypoints, to.berthPositionMeters];
      if (
        points.some(
          (point, index) => index > 0 && distanceSquared(points[index - 1], point) <= EPSILON,
        )
      )
        throw new RangeError(
          `Ferry corridor ${corridor.corridorId} has coincident successive route points.`,
        );
      if (points.some((point) => !this.turnAreaIsStaticallyClear(point, profile)))
        throw new RangeError(
          `Ferry corridor ${corridor.corridorId} lacks safe full-turn clearance.`,
        );
      for (let index = 1; index < points.length; index += 1) {
        const sweep = { from: points[index - 1], to: points[index] };
        if (!this.hullSweepIsClear(sweep, normalizedFacing(sweep.from, sweep.to), profile))
          throw new RangeError(
            `Ferry corridor ${corridor.corridorId} route leg ${index} lacks safe hull clearance.`,
          );
      }
      return;
    }
    const sweep = { from: from.berthPositionMeters, to: to.berthPositionMeters };
    const heading = normalizedFacing(sweep.from, sweep.to);
    if (
      distanceSquared(sweep.from, sweep.to) <= EPSILON ||
      [from, to].some(({ facingRadians }) => Math.abs(Math.sin(facingRadians - heading)) > EPSILON)
    )
      throw new RangeError(
        `Ferry corridor ${corridor.corridorId} requires distinct, aligned berths.`,
      );
    if (!this.hullSweepIsClear(sweep, heading, profile))
      throw new RangeError(`Ferry corridor ${corridor.corridorId} lacks safe hull clearance.`);
  }

  private canBoard(
    ferry: InternalFerry,
    group: FerryGroupInput,
    entities: ReadonlyMap<Identifier, LivingEntity>,
    cargoMassKilograms: number,
    cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean,
  ): boolean {
    if (ferry.phase !== 'docked' || ferry.manifest || ferry.landingId === undefined) return false;
    const corridor = this.corridors.get(ferry.corridorId)!;
    if (
      group.memberIds.length > ferry.profile.capacityPassengers ||
      corridor.landingIds.some(
        (id) => group.memberIds.length > this.landings.get(id)!.shoreSlotsMeters.length,
      ) ||
      group.passengerMassKilograms + cargoMassKilograms >
        ferry.profile.capacityMassKilograms + EPSILON
    )
      return false;
    return this.boardingAreaIsClear(ferry, group.memberIds, entities, cargoBlocksTransfer);
  }

  private boardingReservationIsValid(
    ferry: InternalFerry,
    manifest: FerryManifest,
    group: FerryGroupInput,
    entities: ReadonlyMap<Identifier, LivingEntity>,
    cargoMassKilograms: number,
    cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean,
  ): boolean {
    if (
      group.groupRevision !== manifest.groupRevision ||
      group.memberIds.length !== manifest.memberIds.length ||
      !group.memberIds.every((id, index) => id === manifest.memberIds[index]) ||
      group.passengerMassKilograms + cargoMassKilograms >
        ferry.profile.capacityMassKilograms + EPSILON
    )
      return false;
    return this.boardingAreaIsClear(ferry, group.memberIds, entities, cargoBlocksTransfer);
  }

  private boardingAreaIsClear(
    ferry: InternalFerry,
    memberIds: readonly Identifier[],
    entities: ReadonlyMap<Identifier, LivingEntity>,
    cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean,
  ): boolean {
    const landing = this.landings.get(ferry.landingId!)!;
    const passengers = new Set(memberIds);
    return memberIds.every((id, index) => {
      const member = entities.get(id);
      const slot = landing.shoreSlotsMeters[index];
      return (
        member !== undefined &&
        canFollowOrders(member) &&
        slot !== undefined &&
        distanceSquared(member.positionMeters, slot) <=
          ferry.profile.stagingDistanceMeters ** 2 + EPSILON &&
        this.transferPathIsClear(
          { from: member.positionMeters, to: this.deckPosition(ferry, index) },
          passengers,
          entities,
          cargoBlocksTransfer,
        )
      );
    });
  }

  private advanceCrossing(ferry: InternalFerry, inputs: FerryAdvanceInputs, tick: number): boolean {
    return this.corridors.get(ferry.corridorId)!.waypointsMeters?.length
      ? this.advanceRoutedCrossing(ferry, inputs, tick)
      : this.advanceDirectCrossing(ferry, inputs);
  }

  private advanceDirectCrossing(ferry: InternalFerry, inputs: FerryAdvanceInputs): boolean {
    const target = this.landings.get(ferry.destinationLandingId!)!;
    const distance = Math.hypot(
      target.berthPositionMeters.x - ferry.positionMeters.x,
      target.berthPositionMeters.z - ferry.positionMeters.z,
    );
    const fraction =
      distance <= EPSILON
        ? 1
        : Math.min(1, ferry.profile.speedMetersPerSecond / TICK_HZ / distance);
    const next = {
      x:
        ferry.positionMeters.x + (target.berthPositionMeters.x - ferry.positionMeters.x) * fraction,
      y:
        ferry.positionMeters.y + (target.berthPositionMeters.y - ferry.positionMeters.y) * fraction,
      z:
        ferry.positionMeters.z + (target.berthPositionMeters.z - ferry.positionMeters.z) * fraction,
    };
    const sweep = { from: ferry.positionMeters, to: next };
    const passengers = new Set(ferry.manifest?.memberIds ?? []);
    const radius = Math.hypot(ferry.profile.body.lengthMeters, ferry.profile.body.widthMeters) / 2;
    const occupied = [...inputs.entities.values()].some(
      (entity) =>
        !passengers.has(entity.entityId) &&
        segmentsWithinDistance(
          sweep,
          { from: entity.positionMeters, to: entity.positionMeters },
          radius + CHARACTER_RADIUS_METERS,
        ),
    );
    if (occupied || !this.hullSweepIsClear(sweep, ferry.facingRadians, ferry.profile)) {
      ferry.phase = 'blocked';
      ferry.speedMetersPerSecond = 0;
      return false;
    }
    ferry.positionMeters = Object.freeze(next);
    ferry.phase = 'crossing';
    ferry.speedMetersPerSecond = ferry.profile.speedMetersPerSecond;
    if (fraction < 1) return false;
    ferry.positionMeters = Object.freeze({ ...target.berthPositionMeters });
    ferry.speedMetersPerSecond = 0;
    ferry.phase = 'docked';
    ferry.landingId = target.landingId;
    ferry.destinationLandingId = undefined;
    return true;
  }

  private advanceRoutedCrossing(
    ferry: InternalFerry,
    inputs: FerryAdvanceInputs,
    tick: number,
  ): boolean {
    const targetLanding = this.landings.get(ferry.destinationLandingId!)!;
    const targets = this.directedRouteTargets(ferry.corridorId, targetLanding.landingId);
    const legIndex = ferry.routeLegIndex!;
    const target = targets[legIndex - 1];
    const atTarget = distanceSquared(ferry.positionMeters, target) <= EPSILON;
    if (atTarget && legIndex === targets.length) {
      if (!this.turnAreaIsClear(ferry.positionMeters, ferry, inputs)) {
        ferry.phase = 'blocked';
        ferry.speedMetersPerSecond = 0;
        return false;
      }
      if (!this.rotateToward(ferry, targetLanding.facingRadians, tick)) return false;
      ferry.positionMeters = Object.freeze({ ...targetLanding.berthPositionMeters });
      ferry.speedMetersPerSecond = 0;
      ferry.phase = 'docked';
      ferry.landingId = targetLanding.landingId;
      ferry.destinationLandingId = undefined;
      ferry.routeLegIndex = undefined;
      ferry.routeTranslateAfterTick = undefined;
      return true;
    }

    const heading = normalizedFacing(ferry.positionMeters, target);
    if (ferry.routeTranslateAfterTick === undefined) {
      if (!this.turnAreaIsClear(ferry.positionMeters, ferry, inputs)) {
        ferry.phase = 'blocked';
        ferry.speedMetersPerSecond = 0;
        return false;
      }
      this.rotateToward(ferry, heading, tick);
      return false;
    }
    if (tick <= ferry.routeTranslateAfterTick) return false;

    const distance = Math.hypot(
      target.x - ferry.positionMeters.x,
      target.z - ferry.positionMeters.z,
    );
    const fraction = Math.min(1, ferry.profile.speedMetersPerSecond / TICK_HZ / distance);
    const next = {
      x: ferry.positionMeters.x + (target.x - ferry.positionMeters.x) * fraction,
      y: ferry.positionMeters.y + (target.y - ferry.positionMeters.y) * fraction,
      z: ferry.positionMeters.z + (target.z - ferry.positionMeters.z) * fraction,
    };
    const sweep = { from: ferry.positionMeters, to: next };
    if (
      !this.translationIsClear(sweep, ferry, inputs) ||
      (fraction === 1 && !this.turnAreaIsClear(target, ferry, inputs))
    ) {
      ferry.phase = 'blocked';
      ferry.speedMetersPerSecond = 0;
      return false;
    }
    ferry.positionMeters = Object.freeze(next);
    ferry.phase = 'crossing';
    ferry.speedMetersPerSecond = ferry.profile.speedMetersPerSecond;
    if (fraction < 1) return false;
    ferry.positionMeters = Object.freeze({ ...target });
    ferry.speedMetersPerSecond = 0;
    ferry.routeTranslateAfterTick = undefined;
    if (legIndex < targets.length) ferry.routeLegIndex = legIndex + 1;
    return false;
  }

  private rotateToward(ferry: InternalFerry, targetFacing: number, tick: number): boolean {
    const difference = shortestSignedAngle(ferry.facingRadians, targetFacing);
    const allowance = ferry.profile.turnRadiansPerSecond / TICK_HZ;
    ferry.phase = 'crossing';
    ferry.speedMetersPerSecond = 0;
    if (Math.abs(difference) <= allowance + EPSILON) {
      ferry.facingRadians = normalizedRadians(targetFacing);
      ferry.routeTranslateAfterTick = tick;
      return true;
    }
    ferry.facingRadians = normalizedRadians(
      ferry.facingRadians + Math.sign(difference) * allowance,
    );
    return false;
  }

  private directedRouteTargets(
    corridorId: Identifier,
    destinationLandingId: Identifier,
  ): PositionMeters[] {
    const corridor = this.corridors.get(corridorId)!;
    const forward = destinationLandingId === corridor.landingIds[1];
    const waypoints = forward
      ? corridor.waypointsMeters!
      : [...corridor.waypointsMeters!].reverse();
    return [
      ...waypoints.map((point) => structuredClone(point)),
      structuredClone(this.landings.get(destinationLandingId)!.berthPositionMeters),
    ];
  }

  private translationIsClear(
    sweep: { from: PositionMeters; to: PositionMeters },
    ferry: InternalFerry,
    inputs: FerryAdvanceInputs,
  ): boolean {
    const passengers = new Set(ferry.manifest?.memberIds ?? []);
    const radius = Math.hypot(ferry.profile.body.lengthMeters, ferry.profile.body.widthMeters) / 2;
    const occupied = [...inputs.entities.values()].some(
      (entity) =>
        !passengers.has(entity.entityId) &&
        segmentsWithinDistance(
          sweep,
          { from: entity.positionMeters, to: entity.positionMeters },
          radius + CHARACTER_RADIUS_METERS,
        ),
    );
    return (
      !occupied &&
      !(inputs.cargoBlocksHull?.(sweep, radius) ?? false) &&
      this.hullSweepIsClear(sweep, ferry.facingRadians, ferry.profile)
    );
  }

  private turnAreaIsClear(
    position: PositionMeters,
    ferry: InternalFerry,
    inputs: FerryAdvanceInputs,
  ): boolean {
    const radius = Math.hypot(ferry.profile.body.lengthMeters, ferry.profile.body.widthMeters) / 2;
    const passengers = new Set(ferry.manifest?.memberIds ?? []);
    return (
      this.turnAreaIsStaticallyClear(position, ferry.profile) &&
      [...inputs.entities.values()].every(
        (entity) =>
          passengers.has(entity.entityId) ||
          Math.abs(entity.positionMeters.x - position.x) > radius + CHARACTER_RADIUS_METERS ||
          Math.abs(entity.positionMeters.z - position.z) > radius + CHARACTER_RADIUS_METERS,
      ) &&
      !(inputs.cargoBlocksHull?.({ from: position, to: position }, radius) ?? false)
    );
  }

  private shoreIsClear(
    ferry: InternalFerry,
    entities: ReadonlyMap<Identifier, LivingEntity>,
    cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean,
  ): boolean {
    const landing = this.landings.get(ferry.landingId!)!;
    const memberIds = ferry.manifest!.memberIds;
    const passengers = new Set(memberIds);
    return memberIds.every((id, index) => {
      const slot = landing.shoreSlotsMeters[index];
      return (
        slot !== undefined &&
        this.transferPathIsClear(
          { from: entities.get(id)!.positionMeters, to: slot },
          passengers,
          entities,
          cargoBlocksTransfer,
        )
      );
    });
  }

  private transferPathIsClear(
    path: Segment,
    passengers: ReadonlySet<Identifier>,
    entities: ReadonlyMap<Identifier, LivingEntity>,
    cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean,
  ): boolean {
    if (!this.sweepClearsSolids(path, CHARACTER_RADIUS_METERS)) return false;
    if (cargoBlocksTransfer?.(path, CHARACTER_RADIUS_METERS)) return false;
    for (const entity of entities.values()) {
      if (
        !passengers.has(entity.entityId) &&
        segmentsWithinDistance(
          path,
          { from: entity.positionMeters, to: entity.positionMeters },
          2 * CHARACTER_RADIUS_METERS,
        )
      )
        return false;
    }
    return true;
  }

  private completeDisembark(
    ferry: InternalFerry,
    entities: ReadonlyMap<Identifier, LivingEntity>,
  ): void {
    const landing = this.landings.get(ferry.landingId!)!;
    ferry.manifest!.memberIds.forEach((id, index) => {
      const entity = entities.get(id)!;
      entity.positionMeters = { ...landing.shoreSlotsMeters[index] };
      entity.facingRadians = landing.facingRadians;
    });
    ferry.manifest = undefined;
  }

  private positionPassengers(
    ferry: InternalFerry,
    entities: ReadonlyMap<Identifier, LivingEntity>,
  ): void {
    const manifest = ferry.manifest!;
    for (const [index, id] of manifest.memberIds.entries()) {
      const entity = entities.get(id)!;
      entity.positionMeters = this.deckPosition(ferry, index);
      entity.facingRadians = ferry.facingRadians;
    }
  }

  private deckPosition(ferry: InternalFerry, index: number): PositionMeters {
    const lateral = ((index % 2) - 0.5) * 0.8;
    const longitudinal = (Math.floor(index / 2) - 0.5) * 1.05;
    return {
      x:
        ferry.positionMeters.x +
        Math.cos(ferry.facingRadians) * lateral +
        Math.sin(ferry.facingRadians) * longitudinal,
      y: ferry.positionMeters.y + ferry.profile.deckElevationMeters,
      z:
        ferry.positionMeters.z -
        Math.sin(ferry.facingRadians) * lateral +
        Math.cos(ferry.facingRadians) * longitudinal,
    };
  }

  private hullSweepIsClear(
    sweep: { from: PositionMeters; to: PositionMeters },
    facing: number,
    profile: FerryProfile,
  ): boolean {
    const radius = Math.hypot(profile.body.lengthMeters, profile.body.widthMeters) / 2;
    return (
      this.sweepClearsSolids(sweep, radius) &&
      this.terrain.waterSupportsVesselSweep(
        sweep,
        profile.body,
        facing,
        profile.minimumWaterDepthMeters,
      )
    );
  }

  private turnAreaIsStaticallyClear(position: PositionMeters, profile: FerryProfile): boolean {
    const radius = Math.hypot(profile.body.lengthMeters, profile.body.widthMeters) / 2;
    const margin = radius + STATIC_SAFETY_METERS;
    return (
      this.obstacles.every(
        ({ boundsMeters }) =>
          !pointInside(
            {
              minX: boundsMeters.minX - margin,
              maxX: boundsMeters.maxX + margin,
              minZ: boundsMeters.minZ - margin,
              maxZ: boundsMeters.maxZ + margin,
            },
            position,
          ),
      ) &&
      this.terrain.waterSupportsVesselSweep(
        { from: position, to: position },
        { lengthMeters: radius * 2, widthMeters: radius * 2 },
        0,
        profile.minimumWaterDepthMeters,
      )
    );
  }

  private sweepClearsSolids(sweep: Segment, radius: number): boolean {
    const margin = radius + STATIC_SAFETY_METERS;
    return this.obstacles.every(
      ({ boundsMeters }) =>
        !segmentEntersBounds(sweep, {
          minX: boundsMeters.minX - margin,
          maxX: boundsMeters.maxX + margin,
          minZ: boundsMeters.minZ - margin,
          maxZ: boundsMeters.maxZ + margin,
        }),
    );
  }

  private refreshSnapshot(): void {
    this.snapshot = Object.freeze(
      [...this.ferries.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([vesselId, ferry]) => snapshot(vesselId, ferry)),
    );
  }
}

/** Projects owned ferries continuously and retains the last visible enemy pose. */
export class FerryContactMemory {
  private readonly contacts = new Map<Identifier, Map<Identifier, FerryContact>>();

  capture(
    factionIds: Iterable<Identifier>,
    frame: VisualFrame,
    ferries: readonly FerryReplayState[],
  ): void {
    for (const factionId of factionIds) {
      const memory = this.contacts.get(factionId) ?? new Map<Identifier, FerryContact>();
      for (const ferry of ferries) {
        const own = ferry.factionId === factionId;
        const visible =
          own ||
          frame.factionSeesPoint(factionId, {
            ...ferry.positionMeters,
            y: ferry.positionMeters.y + ferryProfile(ferry.profileId).body.heightMeters,
          });
        if (visible) {
          memory.set(ferry.vesselId, {
            vesselId: ferry.vesselId,
            factionId: ferry.factionId,
            profileId: ferry.profileId,
            positionMeters: { ...ferry.positionMeters },
            facingRadians: ferry.facingRadians,
            speedMetersPerSecond: ferry.speedMetersPerSecond,
            observedTick: frame.tick,
            visibility: 'visible',
            ...(ferry.status === undefined ? {} : { status: ferry.status }),
            ...(own ? { ownState: structuredClone(ferry) } : {}),
          });
        } else {
          const previous = memory.get(ferry.vesselId);
          if (previous?.visibility === 'visible') {
            const lastKnown = { ...previous, visibility: 'last-known' as const };
            delete lastKnown.ownState;
            memory.set(ferry.vesselId, lastKnown);
          }
        }
      }
      this.contacts.set(factionId, memory);
    }
  }

  contactsForFaction(factionId: Identifier): FerryContact[] {
    return [...(this.contacts.get(factionId)?.values() ?? [])].sort((a, b) =>
      a.vesselId.localeCompare(b.vesselId),
    );
  }
}
