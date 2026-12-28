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
import {
  ferryDeckEdgeToward,
  ferryDeckPosition,
  ferryHullSweepOverlaps,
} from './ferryRescueGeometry.js';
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
  rescuedManifest?: FerryManifest;
  rescueTransfer?: {
    readonly groupId: Identifier;
    readonly groupRevision: number;
    readonly reliefVesselId: Identifier;
    clearTicks: number;
  };
  rescueMode?: 'approach' | 'return';
  rescueRouteLegIndex?: number;
  readonly moored?: true;
  integrityFraction?: number;
  status?: 'intact' | 'destroyed' | 'disabled';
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
  readonly hasConsciousMember: boolean;
  readonly canOperate: boolean;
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
    ...(manifest.deckSlotIndices === undefined
      ? {}
      : { deckSlotIndices: Object.freeze([...manifest.deckSlotIndices]) as number[] }),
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
      : { integrityFraction: ferry.integrityFraction }),
    ...(ferry.status === undefined ? {} : { status: ferry.status }),
    ...(ferry.manifest === undefined ? {} : { manifest: copyManifest(ferry.manifest) }),
    ...(ferry.rescuedManifest === undefined
      ? {}
      : { rescuedManifest: copyManifest(ferry.rescuedManifest) }),
    ...(ferry.rescueTransfer === undefined
      ? {}
      : { rescueTransfer: Object.freeze({ ...ferry.rescueTransfer }) }),
  });
}

/** Fixed-tick authority for authored ferry corridors and whole-group transfers. */
export class FerrySystem {
  private readonly landings = new Map<Identifier, FerryLanding>();
  private readonly corridors = new Map<Identifier, FerryCorridor>();
  private readonly ferries = new Map<Identifier, InternalFerry>();
  private readonly rescue: WaterTransportDefinition['rescue'];
  private rescueReliefLandingId?: Identifier;
  private snapshot: readonly FerryReplayState[] = Object.freeze([]);

  constructor(
    definition: WaterTransportDefinition,
    private readonly terrain: TerrainModel,
    private readonly arena: ArenaBoundsMeters,
    private readonly obstacles: readonly ArenaObstacle[],
    private readonly requireConsciousRescueAuthority = false,
  ) {
    this.rescue = definition.rescue;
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
    this.validateRescueDefinition();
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
    return this.states.some(
      ({ manifest, rescuedManifest }) =>
        manifest?.memberIds.includes(entityId) || rescuedManifest?.memberIds.includes(entityId),
    );
  }

  hasEntityAboard(entityId: Identifier): boolean {
    return this.states.some(
      ({ manifest, rescuedManifest }) =>
        (manifest?.phase !== 'boarding' && manifest?.memberIds.includes(entityId)) ||
        (rescuedManifest?.phase !== 'boarding' && rescuedManifest?.memberIds.includes(entityId)),
    );
  }

  controlsGroup(groupId: Identifier): boolean {
    return this.states.some(
      ({ manifest, rescuedManifest }) =>
        manifest?.groupId === groupId || rescuedManifest?.groupId === groupId,
    );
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
    kind:
      | 'board-ferry'
      | 'cross-ferry'
      | 'disembark-ferry'
      | 'cancel-ferry'
      | 'approach-ferry-rescue'
      | 'return-ferry-rescue'
      | 'transfer-ferry-rescue',
    vesselId: Identifier,
    group: FerryGroupInput,
    landingId: Identifier | undefined,
    entities: ReadonlyMap<Identifier, LivingEntity>,
    cargoMassKilograms = 0,
    cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean,
    reliefVesselId?: Identifier,
  ): boolean {
    const ferry = this.ferries.get(vesselId);
    if (!ferry || ferry.factionId !== group.factionId || ferry.status === 'destroyed') return false;
    if (kind === 'approach-ferry-rescue') return this.canApproachRescue(ferry, vesselId, group);
    if (kind === 'return-ferry-rescue') return this.canReturnFromRescue(ferry, vesselId, group);
    if (kind === 'transfer-ferry-rescue')
      return this.canTransferRescue(
        ferry,
        vesselId,
        reliefVesselId,
        group,
        cargoMassKilograms,
        entities,
      );
    if (kind === 'board-ferry')
      return this.canBoard(ferry, group, entities, cargoMassKilograms, cargoBlocksTransfer);
    const controlledManifest =
      ferry.manifest?.groupId === group.groupId
        ? ferry.manifest
        : ferry.rescuedManifest?.groupId === group.groupId
          ? ferry.rescuedManifest
          : undefined;
    if (!controlledManifest) return false;
    if (kind === 'cancel-ferry')
      return (
        controlledManifest.phase === 'boarding' ||
        controlledManifest.phase === 'disembarking' ||
        controlledManifest.phase === 'awaiting-landing' ||
        ferry.rescueTransfer?.groupId === group.groupId
      );
    if (kind === 'disembark-ferry')
      return (
        ferry.phase === 'docked' &&
        controlledManifest.phase === 'aboard' &&
        (controlledManifest !== ferry.manifest || ferry.rescuedManifest === undefined)
      );
    if (ferry.moored) return false;
    const corridor = this.corridors.get(ferry.corridorId)!;
    return (
      ferry.phase === 'docked' &&
      ferry.manifest?.groupId === group.groupId &&
      ferry.manifest.groupRevision === group.groupRevision &&
      ferry.manifest?.phase === 'aboard' &&
      landingId !== undefined &&
      landingId !== ferry.landingId &&
      corridor.landingIds.includes(landingId)
    );
  }

  execute(
    kind:
      | 'board-ferry'
      | 'cross-ferry'
      | 'disembark-ferry'
      | 'cancel-ferry'
      | 'approach-ferry-rescue'
      | 'return-ferry-rescue'
      | 'transfer-ferry-rescue',
    vesselId: Identifier,
    group: FerryGroupInput,
    landingId: Identifier | undefined,
    tick: number,
    reliefVesselId?: Identifier,
  ): void {
    const ferry = this.ferries.get(vesselId)!;
    if (kind === 'board-ferry') {
      ferry.manifest = copyManifest({
        groupId: group.groupId,
        groupRevision: group.groupRevision,
        memberIds: [...group.memberIds],
        passengerMassKilograms: group.passengerMassKilograms,
        ...(this.rescue ? { deckSlotIndices: group.memberIds.map((_, index) => index) } : {}),
        phase: 'boarding',
        completeTick: tick + ferry.profile.transferTicks,
      });
    } else if (kind === 'approach-ferry-rescue') {
      ferry.phase = 'crossing';
      ferry.landingId = undefined;
      ferry.destinationLandingId = this.originalReliefLandingId();
      ferry.rescueMode = 'approach';
      ferry.rescueRouteLegIndex = 0;
    } else if (kind === 'return-ferry-rescue') {
      ferry.phase = 'crossing';
      ferry.destinationLandingId = this.originalReliefLandingId();
      ferry.rescueMode = 'return';
      ferry.rescueRouteLegIndex = 0;
    } else if (kind === 'transfer-ferry-rescue') {
      ferry.rescueTransfer = {
        groupId: group.groupId,
        groupRevision: group.groupRevision,
        reliefVesselId: reliefVesselId!,
        clearTicks: 0,
      };
    } else if (kind === 'cross-ferry') {
      ferry.phase = 'crossing';
      ferry.landingId = undefined;
      ferry.destinationLandingId = landingId!;
      if (this.corridors.get(ferry.corridorId)!.waypointsMeters?.length) {
        ferry.routeLegIndex = 1;
        ferry.routeTranslateAfterTick = undefined;
      }
    } else if (kind === 'disembark-ferry') {
      const property = ferry.manifest?.groupId === group.groupId ? 'manifest' : 'rescuedManifest';
      const manifest = ferry[property]!;
      ferry[property] = copyManifest({
        ...manifest,
        phase: 'disembarking',
        completeTick: tick + ferry.profile.transferTicks,
      });
    } else {
      this.cancelTransfer(vesselId, group.groupId);
    }
    this.refreshSnapshot();
  }

  cancelTransfer(vesselId: Identifier, groupId?: Identifier): void {
    const ferry = this.ferries.get(vesselId);
    if (!ferry) return;
    if (this.requireConsciousRescueAuthority && ferry.rescueMode) {
      ferry.rescueMode = undefined;
      ferry.rescueRouteLegIndex = undefined;
      ferry.destinationLandingId = undefined;
      ferry.speedMetersPerSecond = 0;
      ferry.phase = 'blocked';
      this.refreshSnapshot();
      return;
    }
    if (ferry.rescueTransfer) {
      ferry.rescueTransfer = undefined;
      this.refreshSnapshot();
      return;
    }
    const property =
      groupId !== undefined && ferry.rescuedManifest?.groupId === groupId
        ? 'rescuedManifest'
        : 'manifest';
    const manifest = ferry[property];
    if (!manifest) return;
    if (manifest.phase === 'boarding') ferry[property] = undefined;
    else if (manifest.phase === 'disembarking' || manifest.phase === 'awaiting-landing')
      ferry[property] = copyManifest({
        ...manifest,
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

  advanceRescueLoss(tick: number): {
    readonly newlyDisabledVesselIds: readonly Identifier[];
    readonly movementAuthorityChanged: false;
  } {
    if (!this.rescue || this.rescue.lossTick === undefined || tick < this.rescue.lossTick)
      return { newlyDisabledVesselIds: [], movementAuthorityChanged: false };
    const ferry = this.ferries.get(this.rescue.disabledVesselId)!;
    if (ferry.status === 'disabled')
      return { newlyDisabledVesselIds: [], movementAuthorityChanged: false };
    if (
      (ferry.phase !== 'crossing' && ferry.phase !== 'blocked') ||
      !ferry.manifest ||
      ferry.manifest.phase !== 'aboard' ||
      Math.abs(shortestSignedAngle(ferry.facingRadians, this.rescue.facingRadians)) > EPSILON ||
      distanceSquared(ferry.positionMeters, this.rescue.stationMeters) >
        (ferry.profile.speedMetersPerSecond / TICK_HZ / 2 + EPSILON) ** 2
    )
      return { newlyDisabledVesselIds: [], movementAuthorityChanged: false };
    ferry.speedMetersPerSecond = 0;
    ferry.phase = 'disabled';
    ferry.status = 'disabled';
    ferry.landingId = undefined;
    ferry.destinationLandingId = undefined;
    ferry.routeLegIndex = undefined;
    ferry.routeTranslateAfterTick = undefined;
    this.refreshSnapshot();
    return {
      newlyDisabledVesselIds: [this.rescue.disabledVesselId],
      movementAuthorityChanged: false,
    };
  }

  advance(tick: number, inputs: FerryAdvanceInputs): FerryAdvanceResult {
    let movementAuthorityChanged = false;
    const completedVesselIds: Identifier[] = [];
    const cancelledVesselIds: Identifier[] = [];
    if (this.requireConsciousRescueAuthority && this.rescue) {
      const relief = this.ferries.get(this.rescue.reliefVesselId)!;
      const operator = relief.manifest ? inputs.group(relief.manifest.groupId) : undefined;
      if (relief.manifest && !operator?.canOperate) {
        const source = this.ferries.get(this.rescue.disabledVesselId)!;
        if (source.rescueTransfer) {
          source.rescueTransfer = undefined;
          cancelledVesselIds.push(this.rescue.disabledVesselId);
        }
        if (relief.rescueMode) {
          relief.rescueMode = undefined;
          relief.rescueRouteLegIndex = undefined;
          relief.destinationLandingId = undefined;
          relief.speedMetersPerSecond = 0;
          relief.phase = 'blocked';
          cancelledVesselIds.push(this.rescue.reliefVesselId);
        }
      }
    }
    for (const [vesselId, ferry] of this.ferries) {
      if (ferry.rescueTransfer) {
        const result = this.advanceRescueTransfer(ferry, vesselId, inputs);
        if (result === 'completed') completedVesselIds.push(vesselId);
        else if (result === 'cancelled') cancelledVesselIds.push(vesselId);
      }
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
      if (ferry.rescueMode) {
        if (this.advanceRescueVoyage(ferry, vesselId, inputs)) completedVesselIds.push(vesselId);
      } else if (
        (ferry.phase === 'crossing' || ferry.phase === 'blocked') &&
        ferry.destinationLandingId !== undefined &&
        this.advanceCrossing(ferry, vesselId, inputs, tick)
      )
        completedVesselIds.push(vesselId);
      for (const property of ['manifest', 'rescuedManifest'] as const) {
        const current = ferry[property];
        if (
          current?.phase === 'disembarking' &&
          current.completeTick !== undefined &&
          current.completeTick <= tick
        ) {
          if (this.shoreIsClear(ferry, current, inputs.entities, inputs.cargoBlocksTransfer)) {
            this.completeDisembark(ferry, property, inputs.entities);
            completedVesselIds.push(vesselId);
          } else
            ferry[property] = copyManifest({
              ...current,
              phase: 'awaiting-landing',
              completeTick: undefined,
            });
        } else if (
          current?.phase === 'awaiting-landing' &&
          this.shoreIsClear(ferry, current, inputs.entities, inputs.cargoBlocksTransfer)
        ) {
          this.completeDisembark(ferry, property, inputs.entities);
          completedVesselIds.push(vesselId);
        }
        const positioned = ferry[property];
        if (positioned && positioned.phase !== 'boarding')
          this.positionPassengers(ferry, positioned, inputs.entities);
        if (current && !ferry[property]) movementAuthorityChanged = true;
      }
    }
    this.refreshSnapshot();
    return { movementAuthorityChanged, completedVesselIds, cancelledVesselIds };
  }

  private validateRescueDefinition(): void {
    if (!this.rescue) return;
    const disabled = this.ferries.get(this.rescue.disabledVesselId);
    const relief = this.ferries.get(this.rescue.reliefVesselId);
    if (!disabled || !relief || disabled === relief)
      throw new RangeError('Ferry rescue must reference two distinct vessels.');
    if (disabled.factionId !== relief.factionId)
      throw new RangeError('Ferry rescue vessels must share one faction authority.');
    this.rescueReliefLandingId = relief.landingId;
    const reliefLanding = this.landings.get(relief.landingId!)!;
    if (
      Math.abs(shortestSignedAngle(reliefLanding.facingRadians, this.rescue.facingRadians)) >
      EPSILON
    )
      throw new RangeError('Ferry rescue relief berth and alongside pose must share one heading.');
    const rescueRoute = [
      reliefLanding.berthPositionMeters,
      ...(this.rescue.approachWaypointsMeters ?? []),
      this.rescue.reliefPositionMeters,
    ];
    if (
      rescueRoute.some(
        (point, index) =>
          index > 0 &&
          (distanceSquared(rescueRoute[index - 1], point) <= EPSILON ||
            Math.abs(
              Math.sin(
                normalizedFacing(rescueRoute[index - 1], point) - this.rescue!.facingRadians,
              ),
            ) > EPSILON),
      )
    )
      throw new RangeError('Ferry rescue approach legs must follow the fixed hull heading.');
    for (const [label, point] of [
      ['station', this.rescue.stationMeters],
      ['relief position', this.rescue.reliefPositionMeters],
      ...((this.rescue.approachWaypointsMeters ?? []).map(
        (point, index) => [`approach waypoint ${index + 1}`, point] as const,
      ) as readonly (readonly [string, PositionMeters])[]),
    ] as readonly (readonly [string, PositionMeters])[]) {
      const sample = this.terrain.sample(point);
      if (
        !sample ||
        sample.waterSurfaceMeters === undefined ||
        Math.abs(sample.waterSurfaceMeters - point.y) > EPSILON ||
        !this.turnAreaIsStaticallyClear(point, relief.profile)
      )
        throw new RangeError(`Ferry rescue ${label} must have safe deep-water clearance.`);
    }
    if (
      this.hullsOverlap(
        this.rescue.stationMeters,
        this.rescue.facingRadians,
        disabled.profile,
        this.rescue.reliefPositionMeters,
        this.rescue.facingRadians,
        relief.profile,
      )
    )
      throw new RangeError('Ferry rescue alongside poses overlap.');
    if (
      Math.abs(
        this.rescue.stationMeters.y +
          disabled.profile.deckElevationMeters -
          (this.rescue.reliefPositionMeters.y + relief.profile.deckElevationMeters),
      ) > EPSILON
    )
      throw new RangeError('Ferry rescue alongside deck edges must be level.');
    const initial = [...this.ferries.values()];
    for (let left = 0; left < initial.length; left += 1)
      for (let right = left + 1; right < initial.length; right += 1)
        if (
          this.hullsOverlap(
            initial[left].positionMeters,
            initial[left].facingRadians,
            initial[left].profile,
            initial[right].positionMeters,
            initial[right].facingRadians,
            initial[right].profile,
          )
        )
          throw new RangeError('Ferry rescue vessels overlap in their initial poses.');
  }

  private canApproachRescue(
    ferry: InternalFerry,
    vesselId: Identifier,
    group: FerryGroupInput,
  ): boolean {
    if (
      !this.rescue ||
      vesselId !== this.rescue.reliefVesselId ||
      (this.requireConsciousRescueAuthority && !group.canOperate)
    )
      return false;
    const disabled = this.ferries.get(this.rescue.disabledVesselId)!;
    return (
      disabled.status === 'disabled' &&
      disabled.phase === 'disabled' &&
      disabled.manifest?.phase === 'aboard' &&
      ferry.phase === 'docked' &&
      ferry.landingId === this.rescueReliefLandingId &&
      ferry.manifest?.groupId === group.groupId &&
      ferry.manifest.groupRevision === group.groupRevision &&
      ferry.manifest.phase === 'aboard' &&
      !ferry.rescuedManifest
    );
  }

  private canReturnFromRescue(
    ferry: InternalFerry,
    vesselId: Identifier,
    group: FerryGroupInput,
  ): boolean {
    return (
      !!this.rescue &&
      (!this.requireConsciousRescueAuthority || group.canOperate) &&
      vesselId === this.rescue.reliefVesselId &&
      ferry.phase === 'alongside' &&
      ferry.manifest?.groupId === group.groupId &&
      ferry.manifest.groupRevision === group.groupRevision &&
      ferry.manifest.phase === 'aboard' &&
      ferry.rescuedManifest?.phase === 'aboard'
    );
  }

  private canTransferRescue(
    ferry: InternalFerry,
    vesselId: Identifier,
    reliefVesselId: Identifier | undefined,
    group: FerryGroupInput,
    reliefCargoMassKilograms: number,
    entities: ReadonlyMap<Identifier, LivingEntity>,
  ): boolean {
    if (
      !this.rescue ||
      vesselId !== this.rescue.disabledVesselId ||
      reliefVesselId !== this.rescue.reliefVesselId ||
      ferry.status !== 'disabled' ||
      ferry.phase !== 'disabled' ||
      ferry.rescueTransfer ||
      ferry.manifest?.groupId !== group.groupId ||
      ferry.manifest.groupRevision !== group.groupRevision ||
      ferry.manifest.memberIds.length !== group.memberIds.length ||
      group.memberIds.some((id, index) => id !== ferry.manifest!.memberIds[index]) ||
      ferry.manifest.phase !== 'aboard'
    )
      return false;
    if (this.requireConsciousRescueAuthority && !group.hasConsciousMember) return false;
    const relief = this.ferries.get(reliefVesselId)!;
    const operator = relief.manifest;
    return (
      relief.factionId === ferry.factionId &&
      group.factionId === ferry.factionId &&
      relief.status === 'intact' &&
      relief.phase === 'alongside' &&
      this.rescuePosesAreAligned(ferry, relief) &&
      operator?.phase === 'aboard' &&
      (!this.requireConsciousRescueAuthority ||
        operator.memberIds.some((id) => canFollowOrders(entities.get(id)!))) &&
      !relief.rescuedManifest &&
      operator.memberIds.length + group.memberIds.length <= relief.profile.capacityPassengers &&
      operator.passengerMassKilograms + group.passengerMassKilograms + reliefCargoMassKilograms <=
        relief.profile.capacityMassKilograms + EPSILON
    );
  }

  private advanceRescueTransfer(
    source: InternalFerry,
    sourceVesselId: Identifier,
    inputs: FerryAdvanceInputs,
  ): 'waiting' | 'completed' | 'cancelled' {
    const transfer = source.rescueTransfer!;
    const relief = this.ferries.get(transfer.reliefVesselId);
    const group = inputs.group(transfer.groupId);
    const reliefGroup = relief?.manifest ? inputs.group(relief.manifest.groupId) : undefined;
    const cargoMass = inputs.cargoMassKilograms?.(transfer.reliefVesselId) ?? 0;
    if (
      !this.rescue ||
      sourceVesselId !== this.rescue.disabledVesselId ||
      transfer.reliefVesselId !== this.rescue.reliefVesselId ||
      source.status !== 'disabled' ||
      source.phase !== 'disabled' ||
      group?.factionId !== source.factionId ||
      source.manifest?.groupId !== transfer.groupId ||
      source.manifest.groupRevision !== transfer.groupRevision ||
      !group ||
      group.groupRevision !== transfer.groupRevision ||
      group.memberIds.length !== source.manifest.memberIds.length ||
      group.memberIds.some((id, index) => id !== source.manifest!.memberIds[index]) ||
      !relief ||
      relief.status !== 'intact' ||
      relief.phase !== 'alongside' ||
      !this.rescuePosesAreAligned(source, relief) ||
      !relief.manifest ||
      relief.manifest.phase !== 'aboard' ||
      !reliefGroup ||
      reliefGroup.groupRevision !== relief.manifest.groupRevision ||
      reliefGroup.memberIds.length !== relief.manifest.memberIds.length ||
      reliefGroup.memberIds.some((id, index) => id !== relief.manifest!.memberIds[index]) ||
      (this.requireConsciousRescueAuthority &&
        (!group.hasConsciousMember || !reliefGroup.canOperate)) ||
      relief.rescuedManifest ||
      relief.manifest.memberIds.length + source.manifest.memberIds.length >
        relief.profile.capacityPassengers ||
      reliefGroup.passengerMassKilograms + group.passengerMassKilograms + cargoMass >
        relief.profile.capacityMassKilograms + EPSILON
    ) {
      source.rescueTransfer = undefined;
      return 'cancelled';
    }
    if (!this.rescueTransferPathsAreClear(source, relief, inputs)) {
      return 'waiting';
    }
    transfer.clearTicks += 1;
    if (transfer.clearTicks < source.profile.transferTicks) return 'waiting';
    const rescued = source.manifest;
    const firstSlot = relief.manifest.memberIds.length;
    relief.rescuedManifest = copyManifest({
      ...rescued,
      passengerMassKilograms: group.passengerMassKilograms,
      phase: 'aboard',
      completeTick: undefined,
      deckSlotIndices: rescued.memberIds.map((_, index) => firstSlot + index),
    });
    this.positionPassengers(relief, relief.rescuedManifest, inputs.entities);
    source.manifest = undefined;
    source.rescueTransfer = undefined;
    return 'completed';
  }

  private rescueTransferPathsAreClear(
    source: InternalFerry,
    relief: InternalFerry,
    inputs: FerryAdvanceInputs,
  ): boolean {
    const sourceManifest = source.manifest!;
    const ignored = new Set(sourceManifest.memberIds);
    const firstSlot = relief.manifest!.memberIds.length;
    const sourceEdge = ferryDeckEdgeToward(
      source.positionMeters,
      source.facingRadians,
      source.profile,
      relief.positionMeters,
    );
    const reliefEdge = ferryDeckEdgeToward(
      relief.positionMeters,
      relief.facingRadians,
      relief.profile,
      source.positionMeters,
    );
    return sourceManifest.memberIds.every((id, index) => {
      const points = [
        inputs.entities.get(id)!.positionMeters,
        sourceEdge,
        reliefEdge,
        this.deckPosition(relief, firstSlot + index),
      ];
      return points
        .slice(1)
        .every((point, pathIndex) =>
          this.transferPathIsClear(
            { from: points[pathIndex], to: point },
            ignored,
            inputs.entities,
            inputs.cargoBlocksTransfer,
          ),
        );
    });
  }

  private rescuePosesAreAligned(source: InternalFerry, relief: InternalFerry): boolean {
    return (
      !!this.rescue &&
      distanceSquared(source.positionMeters, this.rescue.stationMeters) <= 0.1 ** 2 + EPSILON &&
      distanceSquared(relief.positionMeters, this.rescue.reliefPositionMeters) <= EPSILON &&
      Math.abs(shortestSignedAngle(source.facingRadians, this.rescue.facingRadians)) <= EPSILON &&
      Math.abs(shortestSignedAngle(relief.facingRadians, this.rescue.facingRadians)) <= EPSILON &&
      !this.hullsOverlap(
        source.positionMeters,
        source.facingRadians,
        source.profile,
        relief.positionMeters,
        relief.facingRadians,
        relief.profile,
      )
    );
  }

  private originalReliefLandingId(): Identifier {
    return this.rescueReliefLandingId!;
  }

  private advanceRescueVoyage(
    ferry: InternalFerry,
    vesselId: Identifier,
    inputs: FerryAdvanceInputs,
  ): boolean {
    const mode = ferry.rescueMode!;
    const landing = this.landings.get(ferry.destinationLandingId!)!;
    const approach = [
      ...(this.rescue!.approachWaypointsMeters ?? []),
      this.rescue!.reliefPositionMeters,
    ];
    const targets =
      mode === 'approach'
        ? approach
        : [
            ...(this.rescue!.approachWaypointsMeters ?? []).slice().reverse(),
            landing.berthPositionMeters,
          ];
    const index = ferry.rescueRouteLegIndex ?? 0;
    const target = targets[index];
    const distance = Math.hypot(
      target.x - ferry.positionMeters.x,
      target.z - ferry.positionMeters.z,
    );
    const fraction =
      distance <= EPSILON
        ? 1
        : Math.min(1, ferry.profile.speedMetersPerSecond / TICK_HZ / distance);
    const next = {
      x: ferry.positionMeters.x + (target.x - ferry.positionMeters.x) * fraction,
      y: ferry.positionMeters.y + (target.y - ferry.positionMeters.y) * fraction,
      z: ferry.positionMeters.z + (target.z - ferry.positionMeters.z) * fraction,
    };
    if (
      !this.rescueTranslationIsClear(
        { from: ferry.positionMeters, to: next },
        ferry,
        vesselId,
        inputs,
      )
    ) {
      ferry.phase = 'blocked';
      ferry.speedMetersPerSecond = 0;
      return false;
    }
    ferry.positionMeters = Object.freeze(next);
    ferry.facingRadians = normalizedRadians(this.rescue!.facingRadians);
    ferry.phase = 'crossing';
    ferry.speedMetersPerSecond = ferry.profile.speedMetersPerSecond;
    if (fraction < 1) return false;
    if (index + 1 < targets.length) {
      ferry.rescueRouteLegIndex = index + 1;
      return false;
    }
    ferry.speedMetersPerSecond = 0;
    ferry.rescueMode = undefined;
    ferry.rescueRouteLegIndex = undefined;
    if (mode === 'approach') {
      ferry.phase = 'alongside';
      ferry.destinationLandingId = undefined;
    } else {
      ferry.phase = 'docked';
      ferry.positionMeters = Object.freeze({ ...landing.berthPositionMeters });
      ferry.facingRadians = landing.facingRadians;
      ferry.landingId = landing.landingId;
      ferry.destinationLandingId = undefined;
    }
    return true;
  }

  private rescueTranslationIsClear(
    sweep: { from: PositionMeters; to: PositionMeters },
    ferry: InternalFerry,
    vesselId: Identifier,
    inputs: FerryAdvanceInputs,
  ): boolean {
    const passengers = this.aboardPassengerIds();
    const radius = Math.hypot(ferry.profile.body.lengthMeters, ferry.profile.body.widthMeters) / 2;
    if (
      [...inputs.entities.values()].some(
        (entity) =>
          !passengers.has(entity.entityId) &&
          segmentsWithinDistance(
            sweep,
            { from: entity.positionMeters, to: entity.positionMeters },
            radius + CHARACTER_RADIUS_METERS,
          ),
      ) ||
      (inputs.cargoBlocksHull?.(sweep, radius) ?? false) ||
      !this.hullSweepIsClear(sweep, ferry.facingRadians, ferry.profile)
    )
      return false;
    for (const [otherId, other] of this.ferries) {
      if (otherId === vesselId) continue;
      if (
        ferryHullSweepOverlaps(
          sweep.from,
          sweep.to,
          ferry.facingRadians,
          ferry.profile,
          other.positionMeters,
          other.facingRadians,
          other.profile,
          STATIC_SAFETY_METERS,
        )
      )
        return false;
    }
    return true;
  }

  private aboardPassengerIds(): Set<Identifier> {
    const passengerIds = new Set<Identifier>();
    for (const ferry of this.ferries.values())
      for (const manifest of [ferry.manifest, ferry.rescuedManifest])
        if (manifest && manifest.phase !== 'boarding')
          for (const memberId of manifest.memberIds) passengerIds.add(memberId);
    return passengerIds;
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
        ? this.rescue
          ? { status: 'intact' as const }
          : {}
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

  private advanceCrossing(
    ferry: InternalFerry,
    vesselId: Identifier,
    inputs: FerryAdvanceInputs,
    tick: number,
  ): boolean {
    return this.corridors.get(ferry.corridorId)!.waypointsMeters?.length
      ? this.advanceRoutedCrossing(ferry, inputs, tick)
      : this.advanceDirectCrossing(ferry, vesselId, inputs);
  }

  private advanceDirectCrossing(
    ferry: InternalFerry,
    vesselId: Identifier,
    inputs: FerryAdvanceInputs,
  ): boolean {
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
    const passengers = this.rescue
      ? this.aboardPassengerIds()
      : new Set(ferry.manifest?.memberIds ?? []);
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
    const hullOccupied =
      !!this.rescue &&
      [...this.ferries.entries()].some(
        ([otherVesselId, other]) =>
          otherVesselId !== vesselId &&
          ferryHullSweepOverlaps(
            sweep.from,
            sweep.to,
            ferry.facingRadians,
            ferry.profile,
            other.positionMeters,
            other.facingRadians,
            other.profile,
            STATIC_SAFETY_METERS,
          ),
      );
    if (
      occupied ||
      hullOccupied ||
      !this.hullSweepIsClear(sweep, ferry.facingRadians, ferry.profile)
    ) {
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
    manifest: FerryManifest,
    entities: ReadonlyMap<Identifier, LivingEntity>,
    cargoBlocksTransfer?: (sweep: Segment, radiusMeters: number) => boolean,
  ): boolean {
    const landing = this.landings.get(ferry.landingId!)!;
    const memberIds = manifest.memberIds;
    const passengers = new Set([
      ...memberIds,
      ...(ferry.manifest?.memberIds ?? []),
      ...(ferry.rescuedManifest?.memberIds ?? []),
    ]);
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
    property: 'manifest' | 'rescuedManifest',
    entities: ReadonlyMap<Identifier, LivingEntity>,
  ): void {
    const landing = this.landings.get(ferry.landingId!)!;
    ferry[property]!.memberIds.forEach((id, index) => {
      const entity = entities.get(id)!;
      entity.positionMeters = { ...landing.shoreSlotsMeters[index] };
      entity.facingRadians = landing.facingRadians;
    });
    ferry[property] = undefined;
  }

  private positionPassengers(
    ferry: InternalFerry,
    manifest: FerryManifest,
    entities: ReadonlyMap<Identifier, LivingEntity>,
  ): void {
    for (const [index, id] of manifest.memberIds.entries()) {
      const entity = entities.get(id)!;
      entity.positionMeters = this.deckPosition(ferry, manifest.deckSlotIndices?.[index] ?? index);
      entity.facingRadians = ferry.facingRadians;
    }
  }

  private deckPosition(ferry: InternalFerry, index: number): PositionMeters {
    return ferryDeckPosition(ferry.positionMeters, ferry.facingRadians, ferry.profile, index);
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

  private hullsOverlap(
    leftPosition: PositionMeters,
    leftFacing: number,
    leftProfile: FerryProfile,
    rightPosition: PositionMeters,
    rightFacing: number,
    rightProfile: FerryProfile,
  ): boolean {
    const delta = {
      x: rightPosition.x - leftPosition.x,
      z: rightPosition.z - leftPosition.z,
    };
    const axes = [
      { x: Math.sin(leftFacing), z: Math.cos(leftFacing) },
      { x: Math.cos(leftFacing), z: -Math.sin(leftFacing) },
      { x: Math.sin(rightFacing), z: Math.cos(rightFacing) },
      { x: Math.cos(rightFacing), z: -Math.sin(rightFacing) },
    ];
    const halfExtent = (profile: FerryProfile, facing: number, axis: GroundPointMeters) =>
      (profile.body.lengthMeters / 2) *
        Math.abs(axis.x * Math.sin(facing) + axis.z * Math.cos(facing)) +
      (profile.body.widthMeters / 2) *
        Math.abs(axis.x * Math.cos(facing) - axis.z * Math.sin(facing));
    return axes.every(
      (axis) =>
        Math.abs(delta.x * axis.x + delta.z * axis.z) <
        halfExtent(leftProfile, leftFacing, axis) +
          halfExtent(rightProfile, rightFacing, axis) +
          STATIC_SAFETY_METERS -
          EPSILON,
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
