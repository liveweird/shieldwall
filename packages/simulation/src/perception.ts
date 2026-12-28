import type {
  ArenaObstacle,
  EnemyContact,
  LivingEntity,
  PositionMeters,
} from '../../contracts/src/index.js';
import { MAXIMUM_AMBIENT_SIGHT_METERS } from './environment.js';
import { obstacleContact } from './meleeGeometry.js';
import type { TerrainModel } from './terrain.js';

const EYE_HEIGHT_METERS = 1.62;
const STANDING_SAMPLE_HEIGHTS_METERS = [1.62, 1.18] as const;
const FALLEN_SAMPLE_HEIGHT_METERS = 0.24;
const FACING_EPSILON = 1e-12;
const ENDPOINT_CONTACT_EPSILON = 1e-9;

export interface VisibilityGeometry {
  blocksVision(from: PositionMeters, to: PositionMeters): boolean;
}

/** Local, immutable sight conditions layered onto the known terrain geometry. */
export interface DynamicSightConditions {
  sightRangeAt(subject: PositionMeters, ambientRangeMeters: number): number;
  blocksVision(from: PositionMeters, to: PositionMeters, ignoredVolumeId?: string): boolean;
}

export interface VisualFrame {
  readonly tick: number;
  canSeeEntity(observerId: string, subjectId: string): boolean;
  contactFor(observerId: string, subjectId: string): EnemyContact | undefined;
  contactsFor(observerId: string): readonly EnemyContact[];
  /** Detached, deeply immutable snapshots of the visible union. */
  contactsForFaction(factionId: string): readonly EnemyContact[];
  observerSeesPoint(observerId: string, point: PositionMeters, ignoredVolumeId?: string): boolean;
  factionSeesPoint(factionId: string, point: PositionMeters, ignoredVolumeId?: string): boolean;
  factionSeesPoints(factionId: string, points: readonly PositionMeters[]): boolean;
  factionSeesEntity(factionId: string, subjectId: string): boolean;
}

interface SightObserver {
  readonly entityId: string;
  readonly positionMeters: PositionMeters;
  readonly facingRadians: number;
  readonly forwardX?: number;
  readonly forwardZ?: number;
  readonly conscious: boolean;
}

export interface StandingSightObserver {
  readonly positionMeters: PositionMeters;
  readonly facingRadians: number;
  readonly conscious: boolean;
}

interface SightSubject {
  readonly entityId: string;
  readonly positionMeters: PositionMeters;
  readonly fallen: boolean;
}

interface FrameEntity extends SightObserver, SightSubject {
  readonly factionId: string;
  readonly contact: EnemyContact;
  readonly positionKey: string;
}

interface SightPairEntry {
  readonly subjectPosition: string;
  readonly fallen: boolean;
  clear?: boolean;
  openRays?: number;
}

interface HorizontalBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Reuse exact terrain ray results while the two sampled poses and geometry are unchanged. */
export class TerrainSightCache {
  private geometry?: VisibilityGeometry;
  private readonly byObserver = new Map<
    string,
    { position: string; subjects: Map<string, SightPairEntry> }
  >();

  canSee(
    observer: FrameEntity,
    subject: FrameEntity,
    geometry: VisibilityGeometry,
    sightRangeMeters: number,
    dynamicSight?: DynamicSightConditions,
  ): boolean {
    if (!observer.conscious || observer.entityId === subject.entityId) return false;
    const range =
      dynamicSight?.sightRangeAt(subject.positionMeters, sightRangeMeters) ?? sightRangeMeters;
    if (!withinSightBroadPhase(observer, subject.positionMeters, range)) return false;
    if (this.geometry !== geometry) {
      this.geometry = geometry;
      this.byObserver.clear();
    }
    let observerCache = this.byObserver.get(observer.entityId);
    if (observerCache?.position !== observer.positionKey) {
      observerCache = { position: observer.positionKey, subjects: new Map() };
      this.byObserver.set(observer.entityId, observerCache);
    }
    let cached = observerCache.subjects.get(subject.entityId);
    if (cached?.subjectPosition !== subject.positionKey || cached.fallen !== subject.fallen) {
      cached = { subjectPosition: subject.positionKey, fallen: subject.fallen };
      observerCache.subjects.set(subject.entityId, cached);
    }
    if (!dynamicSight) {
      cached.clear ??= hasClearSightline(observer, subject, geometry);
      return cached.clear;
    }
    const eye = eyePosition(observer);
    const samples = subjectSamples(subject);
    cached.openRays ??= samples.reduce(
      (mask, sample, index) => (geometry.blocksVision(eye, sample) ? mask : mask | (1 << index)),
      0,
    );
    const openRays = cached.openRays;
    return samples.some(
      (sample, index) => (openRays & (1 << index)) !== 0 && !dynamicSight.blocksVision(eye, sample),
    );
  }
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  for (const nested of Object.values(value)) deepFreeze(nested);
  return Object.freeze(value);
}

function subjectSamples(subject: SightSubject): readonly PositionMeters[] {
  const { x, y, z } = subject.positionMeters;
  return subject.fallen
    ? [{ x, y: y + FALLEN_SAMPLE_HEIGHT_METERS, z }]
    : STANDING_SAMPLE_HEIGHTS_METERS.map((height) => ({ x, y: y + height, z }));
}

function withinSightBroadPhase(
  observer: SightObserver,
  target: PositionMeters,
  sightRangeMeters: number,
): boolean {
  const dx = target.x - observer.positionMeters.x;
  const dz = target.z - observer.positionMeters.z;
  const distanceSquared = dx * dx + dz * dz;
  if (sightRangeMeters <= 0 || distanceSquared > sightRangeMeters ** 2) return false;
  if (distanceSquared <= FACING_EPSILON) return true;
  const forwardX = observer.forwardX ?? Math.sin(observer.facingRadians);
  const forwardZ = observer.forwardZ ?? Math.cos(observer.facingRadians);
  return forwardX * dx + forwardZ * dz >= -FACING_EPSILON;
}

function consciousObserverBounds(
  observers: readonly SightObserver[],
): HorizontalBounds | undefined {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let found = false;
  for (const observer of observers) {
    if (!observer.conscious) continue;
    found = true;
    minX = Math.min(minX, observer.positionMeters.x);
    maxX = Math.max(maxX, observer.positionMeters.x);
    minZ = Math.min(minZ, observer.positionMeters.z);
    maxZ = Math.max(maxZ, observer.positionMeters.z);
  }
  return found ? { minX, maxX, minZ, maxZ } : undefined;
}

function withinFactionSightBounds(
  bounds: HorizontalBounds | undefined,
  target: PositionMeters,
  sightRangeMeters: number,
): boolean {
  if (!bounds) return false;
  const dx =
    target.x < bounds.minX
      ? bounds.minX - target.x
      : target.x > bounds.maxX
        ? target.x - bounds.maxX
        : 0;
  const dz =
    target.z < bounds.minZ
      ? bounds.minZ - target.z
      : target.z > bounds.maxZ
        ? target.z - bounds.maxZ
        : 0;
  const distanceSquared = dx * dx + dz * dz;
  return !(distanceSquared > sightRangeMeters ** 2);
}

function canSeeSubject(
  observer: SightObserver,
  subject: SightSubject,
  geometry: VisibilityGeometry,
  sightRangeMeters: number,
  dynamicSight?: DynamicSightConditions,
): boolean {
  if (!observer.conscious || observer.entityId === subject.entityId) return false;
  const range =
    dynamicSight?.sightRangeAt(subject.positionMeters, sightRangeMeters) ?? sightRangeMeters;
  if (!withinSightBroadPhase(observer, subject.positionMeters, range)) return false;
  return hasClearSightline(observer, subject, geometry, dynamicSight);
}

/** Shared human eye, standing head/torso samples, range and 180-degree facing evaluation. */
export function canSeeStandingTarget(
  observer: StandingSightObserver,
  targetGroundPosition: PositionMeters,
  geometry: VisibilityGeometry,
  sightRangeMeters = MAXIMUM_AMBIENT_SIGHT_METERS,
  dynamicSight?: DynamicSightConditions,
): boolean {
  return canSeeSubject(
    { entityId: '', ...observer },
    { entityId: 'standing-target', positionMeters: targetGroundPosition, fallen: false },
    geometry,
    Math.min(MAXIMUM_AMBIENT_SIGHT_METERS, sightRangeMeters),
    dynamicSight,
  );
}

function eyePosition(observer: SightObserver): PositionMeters {
  return {
    x: observer.positionMeters.x,
    y: observer.positionMeters.y + EYE_HEIGHT_METERS,
    z: observer.positionMeters.z,
  };
}

function hasClearSightline(
  observer: SightObserver,
  subject: SightSubject,
  geometry: VisibilityGeometry,
  dynamicSight?: DynamicSightConditions,
): boolean {
  const eye = eyePosition(observer);
  return subjectSamples(subject).some(
    (sample) => !geometry.blocksVision(eye, sample) && !dynamicSight?.blocksVision(eye, sample),
  );
}

function canSeePoint(
  observer: SightObserver,
  point: PositionMeters,
  geometry: VisibilityGeometry,
  sightRangeMeters: number,
  dynamicSight?: DynamicSightConditions,
  ignoredVolumeId?: string,
): boolean {
  const range = dynamicSight?.sightRangeAt(point, sightRangeMeters) ?? sightRangeMeters;
  if (!observer.conscious || !withinSightBroadPhase(observer, point, range)) return false;
  return pointSightIsClear(eyePosition(observer), point, geometry, dynamicSight, ignoredVolumeId);
}

export function pointSightIsClear(
  eye: PositionMeters,
  point: PositionMeters,
  geometry: VisibilityGeometry,
  dynamicSight?: DynamicSightConditions,
  ignoredVolumeId?: string,
): boolean {
  return (
    !dynamicSight?.blocksVision(eye, point, ignoredVolumeId) && !geometry.blocksVision(eye, point)
  );
}

function observerPose(entity: LivingEntity): SightObserver {
  return {
    entityId: entity.entityId,
    positionMeters: entity.positionMeters,
    facingRadians: entity.facingRadians,
    conscious: entity.condition?.incapacitated !== true,
  };
}

/** Static obstacle data is copied so later scenario edits cannot alter sight. */
export function createObstacleVisibilityGeometry(
  obstacles: readonly ArenaObstacle[],
): VisibilityGeometry {
  const snapshot = [...clone(obstacles)].sort((a, b) =>
    compareIdentifiers(a.obstacleId, b.obstacleId),
  );
  return {
    blocksVision(from, to) {
      return snapshot.some((obstacle) => {
        const contact = obstacleContact({ from, to }, obstacle);
        return contact !== undefined && contact.distanceFraction < 1 - ENDPOINT_CONTACT_EPSILON;
      });
    },
  };
}

/** Compose authored solids with actual elevation and configured understory concealment. */
export function createBattleVisibilityGeometry(
  obstacles: readonly ArenaObstacle[],
  terrain?: TerrainModel,
): VisibilityGeometry {
  const solids = createObstacleVisibilityGeometry(obstacles);
  if (!terrain) return solids;
  return {
    blocksVision(from, to) {
      if (solids.blocksVision(from, to)) return true;
      const segment = { from, to };
      const ground = terrain.firstGroundContact(segment);
      return (
        (ground !== undefined && ground.distanceFraction < 1 - ENDPOINT_CONTACT_EPSILON) ||
        terrain.vegetationOpticalDepth(segment) >= 1
      );
    },
  };
}

/** CPU-safe sight estimate using only an owned observer and faction knowledge. */
export function canSeeContact(
  observer: LivingEntity,
  contact: EnemyContact,
  geometry: VisibilityGeometry,
  sightRangeMeters = MAXIMUM_AMBIENT_SIGHT_METERS,
  dynamicSight?: DynamicSightConditions,
): boolean {
  return canSeeSubject(
    observerPose(observer),
    {
      entityId: contact.entityId,
      positionMeters: contact.positionMeters,
      fallen: contact.meleeState?.phase === 'incapacitated',
    },
    geometry,
    sightRangeMeters,
    dynamicSight,
  );
}

function contactAtTick(entity: LivingEntity, tick: number): EnemyContact {
  // Keep nested copies case-specific; equipment.ranged is the only one in this contract.
  return {
    entityId: entity.entityId,
    observedTick: tick,
    visibility: 'visible',
    positionMeters: { ...entity.positionMeters },
    facingRadians: entity.facingRadians,
    ...(entity.equipment
      ? {
          equipment: {
            ...entity.equipment,
            ...(entity.equipment.ranged ? { ranged: { ...entity.equipment.ranged } } : {}),
          },
        }
      : {}),
    ...(entity.meleeState ? { meleeState: { ...entity.meleeState } } : {}),
    ...(entity.shieldBraced === undefined ? {} : { shieldBraced: entity.shieldBraced }),
    ...(entity.moraleState ? { moraleStatus: entity.moraleState.status } : {}),
    ...(entity.weaponState ? { weaponState: { ...entity.weaponState } } : {}),
    ...(entity.rangedState ? { rangedState: { ...entity.rangedState } } : {}),
  };
}

/**
 * A frame freezes only sight poses and public contact fields—not wounds,
 * ammunition, or other private state. Faction unions test each enemy once and
 * stop at the first seer; range/FOV broad-phase always precedes obstacle rays.
 */
export function createVisualFrame(
  tick: number,
  entities: readonly LivingEntity[],
  geometry: VisibilityGeometry,
  terrainCache?: TerrainSightCache,
  sightRangeMeters = MAXIMUM_AMBIENT_SIGHT_METERS,
  dynamicSight?: DynamicSightConditions,
): VisualFrame {
  const snapshot: FrameEntity[] = entities
    .map((entity) => {
      const contact = deepFreeze(contactAtTick(entity, tick));
      return {
        entityId: entity.entityId,
        factionId: entity.factionId,
        positionMeters: contact.positionMeters,
        facingRadians: entity.facingRadians,
        forwardX: Math.sin(entity.facingRadians),
        forwardZ: Math.cos(entity.facingRadians),
        conscious: entity.condition?.incapacitated !== true,
        fallen: entity.condition?.incapacitated === true,
        contact,
        positionKey: terrainCache
          ? `${entity.positionMeters.x},${entity.positionMeters.y},${entity.positionMeters.z}`
          : '',
      };
    })
    .sort((a, b) => compareIdentifiers(a.entityId, b.entityId));
  const byId = new Map(snapshot.map((entity) => [entity.entityId, entity]));
  const byFaction = new Map<string, FrameEntity[]>();
  for (const entity of snapshot) {
    const members = byFaction.get(entity.factionId) ?? [];
    members.push(entity);
    byFaction.set(entity.factionId, members);
  }

  const personalCache = new Map<string, readonly EnemyContact[]>();
  const factionCache = new Map<string, readonly EnemyContact[]>();
  const factionVisibleIds = new Map<string, ReadonlySet<string>>();
  const pairVisibility = new Map<string, Map<string, boolean>>();
  const seesEntity = (observer: FrameEntity, subject: FrameEntity): boolean => {
    let observerCache = pairVisibility.get(observer.entityId);
    if (!observerCache) {
      observerCache = new Map();
      pairVisibility.set(observer.entityId, observerCache);
    }
    const cached = observerCache.get(subject.entityId);
    if (cached !== undefined) return cached;
    const visible = terrainCache
      ? terrainCache.canSee(observer, subject, geometry, sightRangeMeters, dynamicSight)
      : canSeeSubject(observer, subject, geometry, sightRangeMeters, dynamicSight);
    observerCache.set(subject.entityId, visible);
    return visible;
  };

  const personalContacts = (observerId: string): readonly EnemyContact[] => {
    const cached = personalCache.get(observerId);
    if (cached) return cached;
    const observer = byId.get(observerId);
    const contacts = Object.freeze(
      observer?.conscious
        ? snapshot
            .filter(
              (subject) =>
                subject.factionId !== observer.factionId && seesEntity(observer, subject),
            )
            .map(({ contact }) => contact)
        : [],
    );
    personalCache.set(observerId, contacts);
    return contacts;
  };

  const factionContacts = (factionId: string): readonly EnemyContact[] => {
    const cached = factionCache.get(factionId);
    if (cached) return cached;
    const observers = byFaction.get(factionId) ?? [];
    const observerBounds = dynamicSight ? undefined : consciousObserverBounds(observers);
    const contacts = Object.freeze(
      snapshot
        .filter(
          (subject) =>
            subject.factionId !== factionId &&
            (dynamicSight !== undefined ||
              withinFactionSightBounds(observerBounds, subject.positionMeters, sightRangeMeters)) &&
            observers.some((observer) => seesEntity(observer, subject)),
        )
        .map(({ contact }) => contact),
    );
    factionCache.set(factionId, contacts);
    factionVisibleIds.set(factionId, new Set(contacts.map(({ entityId }) => entityId)));
    return contacts;
  };

  return {
    tick,
    canSeeEntity(observerId, subjectId) {
      const observer = byId.get(observerId);
      const subject = byId.get(subjectId);
      return observer !== undefined && subject !== undefined && seesEntity(observer, subject);
    },
    contactFor(observerId, subjectId) {
      const observer = byId.get(observerId);
      const subject = byId.get(subjectId);
      return observer &&
        subject &&
        observer.factionId !== subject.factionId &&
        seesEntity(observer, subject)
        ? subject.contact
        : undefined;
    },
    contactsFor(observerId) {
      return personalContacts(observerId);
    },
    contactsForFaction(factionId) {
      return factionContacts(factionId);
    },
    observerSeesPoint(observerId, point, ignoredVolumeId) {
      const observer = byId.get(observerId);
      return (
        observer !== undefined &&
        canSeePoint(observer, point, geometry, sightRangeMeters, dynamicSight, ignoredVolumeId)
      );
    },
    factionSeesPoint(factionId, point, ignoredVolumeId) {
      return (byFaction.get(factionId) ?? []).some((observer) =>
        canSeePoint(observer, point, geometry, sightRangeMeters, dynamicSight, ignoredVolumeId),
      );
    },
    factionSeesPoints(factionId, points) {
      return (
        points.length > 0 &&
        (byFaction.get(factionId) ?? []).some((observer) =>
          points.every((point) =>
            canSeePoint(observer, point, geometry, sightRangeMeters, dynamicSight),
          ),
        )
      );
    },
    factionSeesEntity(factionId, subjectId) {
      if (!factionCache.has(factionId)) factionContacts(factionId);
      return factionVisibleIds.get(factionId)?.has(subjectId) ?? false;
    },
  };
}

/** Persistent faction knowledge backed by immutable contact snapshots. */
export class PerceptionMemory {
  private readonly contactsByFaction = new Map<string, Map<string, EnemyContact>>();

  capture(frame: VisualFrame, entities: readonly LivingEntity[]): void {
    const factionIds = [...new Set(entities.map(({ factionId }) => factionId))].sort(
      compareIdentifiers,
    );
    for (const factionId of factionIds) {
      const memory = this.contactsByFaction.get(factionId) ?? new Map<string, EnemyContact>();
      for (const contact of frame.contactsForFaction(factionId)) {
        memory.set(contact.entityId, contact);
      }
      this.contactsByFaction.set(factionId, memory);
    }
  }

  observe(factionId: string, frame: VisualFrame): EnemyContact[] {
    return this.projectObservation(factionId, frame, true);
  }

  /** @internal Shares frozen contact fields for synchronous readers and callers that detach them. */
  observeShared(factionId: string, frame: VisualFrame): EnemyContact[] {
    return this.projectObservation(factionId, frame, false);
  }

  private projectObservation(
    factionId: string,
    frame: VisualFrame,
    detachContacts: boolean,
  ): EnemyContact[] {
    return [...(this.contactsByFaction.get(factionId)?.values() ?? [])]
      .sort((a, b) => compareIdentifiers(a.entityId, b.entityId))
      .map((contact) => ({
        ...(detachContacts ? clone(contact) : contact),
        visibility: frame.factionSeesEntity(factionId, contact.entityId)
          ? ('visible' as const)
          : ('last-seen' as const),
      }));
  }
}
