import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  FerryCargoContact,
  FerryCargoDefinition,
  FerryCargoState,
  FerryReplayState,
  Identifier,
  LivingEntity,
  PositionMeters,
} from '../../contracts/src/index.js';
import { ferryProfile } from './ferryProfiles.js';
import { type FerryGroupInput, FerrySystem } from './ferries.js';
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

export interface FerryCargoAdvanceResult {
  readonly completedVesselIds: readonly Identifier[];
  readonly cancelledVesselIds: readonly Identifier[];
}

function passengerMassKilograms(ferry: FerryReplayState): number {
  return (
    (ferry.manifest?.passengerMassKilograms ?? 0) +
    (ferry.rescuedManifest?.passengerMassKilograms ?? 0)
  );
}

/** Fixed-tick authority for the single provisional supply crate and its transfers. */
export class FerryCargoSystem {
  private state: FerryCargoState;
  private readonly shoreSlots = new Map<Identifier, PositionMeters>();
  private readonly cargoRadiusMeters: number;

  constructor(
    definition: FerryCargoDefinition,
    private readonly ferries: FerrySystem,
    private readonly terrain: TerrainModel,
    arena: ArenaBoundsMeters,
    private readonly obstacles: readonly ArenaObstacle[],
  ) {
    this.cargoRadiusMeters = ferryProfile('shuttle-ferry-v1').cargoFootprintMeters / 2;
    const landings = new Map(
      ferries.publicLandings.map((landing) => [landing.landingId, landing] as const),
    );
    if (definition.shoreSlots.length !== landings.size)
      throw new RangeError('Ferry cargo requires one authored shore slot per landing.');
    for (const slot of definition.shoreSlots) {
      const landing = landings.get(slot.landingId);
      if (!landing || this.shoreSlots.has(slot.landingId))
        throw new RangeError('Ferry cargo shore slots must name each ferry landing once.');
      const sample = terrain.sample(slot.positionMeters);
      if (
        !sample ||
        !pointInside(
          insetBounds(arena, [{ x: 0, z: 0 }], this.cargoRadiusMeters),
          slot.positionMeters,
        ) ||
        Math.abs(sample.heightMeters - slot.positionMeters.y) > EPSILON ||
        sample.waterDepthMeters > 0 ||
        !terrain.inspectSweep(
          { from: slot.positionMeters, to: slot.positionMeters },
          INFANTRY_TRAVERSAL_PROFILE,
        ).traversable
      )
        throw new RangeError(`Ferry cargo slot ${slot.landingId} must lie on dry terrain.`);
      if (
        obstacles.some(({ boundsMeters }) =>
          pointInside(
            {
              minX: boundsMeters.minX - this.cargoRadiusMeters - STATIC_SAFETY_METERS,
              maxX: boundsMeters.maxX + this.cargoRadiusMeters + STATIC_SAFETY_METERS,
              minZ: boundsMeters.minZ - this.cargoRadiusMeters - STATIC_SAFETY_METERS,
              maxZ: boundsMeters.maxZ + this.cargoRadiusMeters + STATIC_SAFETY_METERS,
            },
            slot.positionMeters,
          ),
        )
      )
        throw new RangeError(`Ferry cargo slot ${slot.landingId} overlaps an obstacle.`);
      const profile = ferryProfile('shuttle-ferry-v1');
      if (
        distanceSquared(slot.positionMeters, landing.berthPositionMeters) >
        profile.maximumBerthToShoreMeters ** 2
      )
        throw new RangeError(`Ferry cargo slot ${slot.landingId} lies beyond transfer reach.`);
      const deltaX = slot.positionMeters.x - landing.berthPositionMeters.x;
      const deltaZ = slot.positionMeters.z - landing.berthPositionMeters.z;
      const lateral =
        Math.cos(landing.facingRadians) * deltaX - Math.sin(landing.facingRadians) * deltaZ;
      const forward =
        Math.sin(landing.facingRadians) * deltaX + Math.cos(landing.facingRadians) * deltaZ;
      if (
        Math.abs(lateral) <=
          profile.body.widthMeters / 2 + this.cargoRadiusMeters + STATIC_SAFETY_METERS &&
        Math.abs(forward) <=
          profile.body.lengthMeters / 2 + this.cargoRadiusMeters + STATIC_SAFETY_METERS
      )
        throw new RangeError(`Ferry cargo slot ${slot.landingId} overlaps the docked hull.`);
      if (
        landing.shoreSlotsMeters.some(
          (passengerSlot) =>
            distanceSquared(passengerSlot, slot.positionMeters) <
            (this.cargoRadiusMeters + CHARACTER_RADIUS_METERS) ** 2 - EPSILON,
        )
      )
        throw new RangeError(`Ferry cargo slot ${slot.landingId} overlaps a passenger slot.`);
      this.shoreSlots.set(slot.landingId, structuredClone(slot.positionMeters));
    }
    if (!this.shoreSlots.has(definition.initialLandingId))
      throw new RangeError('Ferry cargo initial landing must name an authored shore slot.');
    this.state = Object.freeze({
      cargoId: definition.cargoId,
      factionId: definition.factionId,
      massKilograms: definition.massKilograms,
      location: Object.freeze({ kind: 'shore', landingId: definition.initialLandingId }),
    });
  }

  get current(): FerryCargoState {
    return structuredClone(this.state);
  }

  controlsGroup(groupId: Identifier): boolean {
    return this.state.transfer?.groupId === groupId;
  }

  controlsVessel(vesselId: Identifier): boolean {
    return this.state.transfer?.vesselId === vesselId;
  }

  massForVessel(vesselId: Identifier): number {
    return this.state.location.kind === 'aboard' && this.state.location.vesselId === vesselId
      ? this.state.massKilograms
      : this.state.transfer?.action === 'load' && this.state.transfer.vesselId === vesselId
        ? this.state.massKilograms
        : 0;
  }

  positionMeters(): PositionMeters {
    if (this.state.location.kind === 'shore')
      return structuredClone(this.shoreSlots.get(this.state.location.landingId)!);
    return this.ferries.cargoBayPosition(this.state.location.vesselId)!;
  }

  blocksSweep(sweep: Segment, radiusMeters: number): boolean {
    if (this.state.location.kind !== 'shore') return false;
    return this.blocksTransferSweep(sweep, radiusMeters);
  }

  blocksTransferSweep(sweep: Segment, radiusMeters: number): boolean {
    const position = this.positionMeters();
    return segmentsWithinDistance(
      sweep,
      { from: position, to: position },
      radiusMeters + this.cargoRadiusMeters,
    );
  }

  commandAvailable(
    action: 'load' | 'unload',
    vesselId: Identifier,
    cargoId: Identifier,
    group: FerryGroupInput,
    entities: ReadonlyMap<Identifier, LivingEntity>,
  ): boolean {
    if (cargoId !== this.state.cargoId || this.state.transfer) return false;
    const ferry = this.ferry(vesselId);
    const manifest = ferry?.manifest;
    if (
      !ferry ||
      ferry.status === 'destroyed' ||
      ferry.factionId !== group.factionId ||
      ferry.factionId !== this.state.factionId ||
      ferry.phase !== 'docked' ||
      ferry.landingId === undefined ||
      manifest?.phase !== 'aboard' ||
      manifest.groupId !== group.groupId ||
      manifest.groupRevision !== group.groupRevision
    )
      return false;
    if (action === 'load') {
      if (
        this.state.location.kind !== 'shore' ||
        this.state.location.landingId !== ferry.landingId ||
        passengerMassKilograms(ferry) + this.state.massKilograms >
          ferryProfile(ferry.profileId).capacityMassKilograms + EPSILON
      )
        return false;
      return this.pathIsClear(vesselId, ferry.landingId, group.memberIds, entities);
    }
    return this.state.location.kind === 'aboard' && this.state.location.vesselId === vesselId;
  }

  execute(
    action: 'load' | 'unload',
    vesselId: Identifier,
    group: FerryGroupInput,
    tick: number,
  ): void {
    const ferry = this.ferry(vesselId)!;
    this.state = Object.freeze({
      ...this.state,
      transfer: Object.freeze({
        action,
        phase: 'transferring',
        vesselId,
        landingId: ferry.landingId!,
        groupId: group.groupId,
        groupRevision: group.groupRevision,
        completeTick: tick + ferryProfile(ferry.profileId).transferTicks,
      }),
    });
  }

  cancelTransfer(vesselId: Identifier): boolean {
    if (this.state.transfer?.vesselId !== vesselId) return false;
    this.clearTransfer();
    return true;
  }

  advance(
    tick: number,
    entities: ReadonlyMap<Identifier, LivingEntity>,
    group: (groupId: Identifier) => FerryGroupInput | undefined,
  ): FerryCargoAdvanceResult {
    const transfer = this.state.transfer;
    if (!transfer) return { completedVesselIds: [], cancelledVesselIds: [] };
    const input = group(transfer.groupId);
    if (!input || !this.reservationIsValid(transfer.vesselId, transfer.groupRevision, input)) {
      this.cancelTransfer(transfer.vesselId);
      return { completedVesselIds: [], cancelledVesselIds: [transfer.vesselId] };
    }
    if (transfer.phase === 'transferring' && transfer.completeTick! > tick)
      return { completedVesselIds: [], cancelledVesselIds: [] };
    if (
      transfer.action === 'unload' &&
      !this.pathIsClear(transfer.vesselId, transfer.landingId, input.memberIds, entities)
    ) {
      if (transfer.phase !== 'awaiting-shore')
        this.state = Object.freeze({
          ...this.state,
          transfer: Object.freeze({
            ...transfer,
            phase: 'awaiting-shore',
            completeTick: undefined,
          }),
        });
      return { completedVesselIds: [], cancelledVesselIds: [] };
    }
    const ferry = this.ferry(transfer.vesselId)!;
    if (
      transfer.action === 'load' &&
      (!this.pathIsClear(transfer.vesselId, transfer.landingId, input.memberIds, entities) ||
        passengerMassKilograms(ferry) + this.state.massKilograms >
          ferryProfile(ferry.profileId).capacityMassKilograms + EPSILON)
    ) {
      this.cancelTransfer(transfer.vesselId);
      return { completedVesselIds: [], cancelledVesselIds: [transfer.vesselId] };
    }
    const location =
      transfer.action === 'load'
        ? ({ kind: 'aboard', vesselId: transfer.vesselId } as const)
        : ({ kind: 'shore', landingId: transfer.landingId } as const);
    this.state = Object.freeze({ ...this.state, location: Object.freeze(location) });
    this.clearTransfer();
    return { completedVesselIds: [transfer.vesselId], cancelledVesselIds: [] };
  }

  private reservationIsValid(
    vesselId: Identifier,
    revision: number,
    group: FerryGroupInput,
  ): boolean {
    const ferry = this.ferry(vesselId);
    return (
      ferry?.phase === 'docked' &&
      ferry.status !== 'destroyed' &&
      ferry.manifest?.phase === 'aboard' &&
      ferry.manifest.groupId === group.groupId &&
      ferry.manifest.groupRevision === revision &&
      group.groupRevision === revision
    );
  }

  private clearTransfer(): void {
    const next = structuredClone(this.state);
    delete next.transfer;
    this.state = Object.freeze(next);
  }

  private pathIsClear(
    vesselId: Identifier,
    landingId: Identifier,
    memberIds: readonly Identifier[],
    entities: ReadonlyMap<Identifier, LivingEntity>,
  ): boolean {
    const shore = this.shoreSlots.get(landingId)!;
    const bay = this.ferries.cargoBayPosition(vesselId)!;
    const path = { from: shore, to: bay };
    if (!this.sweepClearsSolids(path, this.cargoRadiusMeters)) return false;
    const operators = new Set(memberIds);
    return [...entities.values()].every(
      (entity) =>
        operators.has(entity.entityId) ||
        !segmentsWithinDistance(
          path,
          { from: entity.positionMeters, to: entity.positionMeters },
          this.cargoRadiusMeters + CHARACTER_RADIUS_METERS,
        ),
    );
  }

  private sweepClearsSolids(sweep: Segment, radiusMeters: number): boolean {
    const margin = radiusMeters + STATIC_SAFETY_METERS;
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

  private ferry(vesselId: Identifier): FerryReplayState | undefined {
    return this.ferries.states.find((ferry) => ferry.vesselId === vesselId);
  }
}

/** Projects the owned cargo continuously and retains the last visible enemy pose. */
export class FerryCargoContactMemory {
  private readonly contacts = new Map<Identifier, FerryCargoContact>();

  capture(factionIds: Iterable<Identifier>, frame: VisualFrame, cargo: FerryCargoSystem): void {
    const state = cargo.current;
    const positionMeters = cargo.positionMeters();
    for (const factionId of factionIds) {
      const own = state.factionId === factionId;
      const visible = own || frame.factionSeesPoint(factionId, positionMeters);
      if (visible)
        this.contacts.set(factionId, {
          cargoId: state.cargoId,
          factionId: state.factionId,
          positionMeters,
          observedTick: frame.tick,
          visibility: 'visible',
          ...(own ? { ownState: state } : {}),
        });
      else {
        const previous = this.contacts.get(factionId);
        if (previous?.visibility === 'visible') {
          const lastKnown = { ...previous, visibility: 'last-known' as const };
          delete lastKnown.ownState;
          this.contacts.set(factionId, lastKnown);
        }
      }
    }
  }

  contactsForFaction(factionId: Identifier): FerryCargoContact[] {
    const contact = this.contacts.get(factionId);
    return contact ? [structuredClone(contact)] : [];
  }
}
