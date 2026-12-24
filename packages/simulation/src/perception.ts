import type {
  ArenaObstacle,
  EnemyContact,
  LivingEntity,
  PositionMeters,
} from '../../contracts/src/index.js';
import { obstacleContact } from './meleeGeometry.js';

const MAXIMUM_VISUAL_RANGE_METERS = 80;
const EYE_HEIGHT_METERS = 1.62;
const STANDING_SAMPLE_HEIGHTS_METERS = [1.62, 1.18] as const;
const FALLEN_SAMPLE_HEIGHT_METERS = 0.24;
const FACING_EPSILON = 1e-12;
const ENDPOINT_CONTACT_EPSILON = 1e-9;

export interface VisibilityGeometry {
  blocksVision(from: PositionMeters, to: PositionMeters): boolean;
}

export interface VisualFrame {
  readonly tick: number;
  canSeeEntity(observerId: string, subjectId: string): boolean;
  contactFor(observerId: string, subjectId: string): EnemyContact | undefined;
  contactsFor(observerId: string): readonly EnemyContact[];
  contactsForFaction(factionId: string): readonly EnemyContact[];
  factionSeesPoint(factionId: string, point: PositionMeters): boolean;
  factionSeesEntity(factionId: string, subjectId: string): boolean;
}

interface SightObserver {
  readonly entityId: string;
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

function withinSightBroadPhase(observer: SightObserver, target: PositionMeters): boolean {
  const dx = target.x - observer.positionMeters.x;
  const dz = target.z - observer.positionMeters.z;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared > MAXIMUM_VISUAL_RANGE_METERS ** 2) return false;
  if (distanceSquared <= FACING_EPSILON) return true;
  const forwardX = Math.sin(observer.facingRadians);
  const forwardZ = Math.cos(observer.facingRadians);
  return forwardX * dx + forwardZ * dz >= -FACING_EPSILON;
}

function canSeeSubject(
  observer: SightObserver,
  subject: SightSubject,
  geometry: VisibilityGeometry,
): boolean {
  if (!observer.conscious || observer.entityId === subject.entityId) return false;
  if (!withinSightBroadPhase(observer, subject.positionMeters)) return false;
  const eye = {
    x: observer.positionMeters.x,
    y: observer.positionMeters.y + EYE_HEIGHT_METERS,
    z: observer.positionMeters.z,
  };
  return subjectSamples(subject).some((sample) => !geometry.blocksVision(eye, sample));
}

function canSeePoint(
  observer: SightObserver,
  point: PositionMeters,
  geometry: VisibilityGeometry,
): boolean {
  if (!observer.conscious || !withinSightBroadPhase(observer, point)) return false;
  const eye = {
    x: observer.positionMeters.x,
    y: observer.positionMeters.y + EYE_HEIGHT_METERS,
    z: observer.positionMeters.z,
  };
  return !geometry.blocksVision(eye, point);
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

/** CPU-safe sight estimate using only an owned observer and faction knowledge. */
export function canSeeContact(
  observer: LivingEntity,
  contact: EnemyContact,
  geometry: VisibilityGeometry,
): boolean {
  return canSeeSubject(
    observerPose(observer),
    {
      entityId: contact.entityId,
      positionMeters: contact.positionMeters,
      fallen: contact.meleeState?.phase === 'incapacitated',
    },
    geometry,
  );
}

function contactAtTick(entity: LivingEntity, tick: number): EnemyContact {
  return deepFreeze({
    entityId: entity.entityId,
    observedTick: tick,
    visibility: 'visible',
    positionMeters: clone(entity.positionMeters),
    facingRadians: entity.facingRadians,
    ...(entity.equipment ? { equipment: clone(entity.equipment) } : {}),
    ...(entity.meleeState ? { meleeState: clone(entity.meleeState) } : {}),
    ...(entity.shieldBraced === undefined ? {} : { shieldBraced: entity.shieldBraced }),
    ...(entity.moraleState ? { moraleStatus: entity.moraleState.status } : {}),
    ...(entity.weaponState ? { weaponState: clone(entity.weaponState) } : {}),
    ...(entity.rangedState ? { rangedState: clone(entity.rangedState) } : {}),
  });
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
): VisualFrame {
  const snapshot: FrameEntity[] = entities
    .map((entity) => ({
      entityId: entity.entityId,
      factionId: entity.factionId,
      positionMeters: clone(entity.positionMeters),
      facingRadians: entity.facingRadians,
      conscious: entity.condition?.incapacitated !== true,
      fallen: entity.condition?.incapacitated === true,
      contact: contactAtTick(entity, tick),
    }))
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
    const visible = canSeeSubject(observer, subject, geometry);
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
    const contacts = Object.freeze(
      snapshot
        .filter(
          (subject) =>
            subject.factionId !== factionId &&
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
    factionSeesPoint(factionId, point) {
      return (byFaction.get(factionId) ?? []).some((observer) =>
        canSeePoint(observer, point, geometry),
      );
    },
    factionSeesEntity(factionId, subjectId) {
      if (!factionCache.has(factionId)) factionContacts(factionId);
      return factionVisibleIds.get(factionId)?.has(subjectId) ?? false;
    },
  };
}

/** Persistent faction knowledge; reads only classify a detached stored snapshot. */
export class PerceptionMemory {
  private readonly contactsByFaction = new Map<string, Map<string, EnemyContact>>();

  capture(frame: VisualFrame, entities: readonly LivingEntity[]): void {
    const factionIds = [...new Set(entities.map(({ factionId }) => factionId))].sort(
      compareIdentifiers,
    );
    for (const factionId of factionIds) {
      const memory = this.contactsByFaction.get(factionId) ?? new Map<string, EnemyContact>();
      for (const contact of frame.contactsForFaction(factionId)) {
        memory.set(contact.entityId, clone(contact));
      }
      this.contactsByFaction.set(factionId, memory);
    }
  }

  observe(factionId: string, frame: VisualFrame): EnemyContact[] {
    return [...(this.contactsByFaction.get(factionId)?.values() ?? [])]
      .sort((a, b) => compareIdentifiers(a.entityId, b.entityId))
      .map((contact) => ({
        ...clone(contact),
        visibility: frame.factionSeesEntity(factionId, contact.entityId)
          ? ('visible' as const)
          : ('last-seen' as const),
      }));
  }
}
