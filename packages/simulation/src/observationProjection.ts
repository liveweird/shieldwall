import type {
  LivingEntity,
  MeleeEvent,
  ObservedProjectile,
  RangedEvent,
} from '../../contracts/src/index.js';
import type { VisualFrame } from './perception.js';

const MELEE_EVENT_LIMIT = 64;
const RANGED_EVENT_LIMIT = 128;
const VISIBLE_PROJECTILE_LIMIT = 512;

interface RetainedMeleeEvent {
  readonly key: string;
  readonly event: MeleeEvent;
}

interface RetainedRangedEvent {
  readonly globalEventId: string;
  readonly globalProjectileId: string;
  readonly event: RangedEvent;
}

interface FactionProjection {
  readonly ownEntityIds: Set<string>;
  readonly melee: RetainedMeleeEvent[];
  readonly ranged: RetainedRangedEvent[];
  readonly projectileAliases: Map<string, string>;
  readonly eventAliases: Map<string, string>;
  readonly firstObservedTicks: Map<string, number>;
  readonly observedReleaseTicks: Map<string, number>;
  nextProjectileAlias: number;
  nextEventAlias: number;
  projectiles: ObservedProjectile[];
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareNumbers(left: number, right: number): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function meleeKey(event: MeleeEvent): string {
  const point = event.contactPositionMeters;
  return [
    event.tick,
    event.attackerId,
    event.targetId,
    event.result,
    event.region ?? '',
    point?.x ?? '',
    point?.y ?? '',
    point?.z ?? '',
  ].join('\u0000');
}

function compareMelee(left: MeleeEvent, right: MeleeEvent): number {
  return (
    left.tick - right.tick ||
    compareIdentifiers(left.attackerId, right.attackerId) ||
    compareIdentifiers(left.targetId, right.targetId) ||
    compareIdentifiers(meleeKey(left), meleeKey(right))
  );
}

function compareRanged(left: RangedEvent, right: RangedEvent): number {
  return (
    left.tick - right.tick ||
    (left.kind === right.kind ? 0 : left.kind === 'release' ? -1 : 1) ||
    compareNumbers(left.positionMeters.x, right.positionMeters.x) ||
    compareNumbers(left.positionMeters.y, right.positionMeters.y) ||
    compareNumbers(left.positionMeters.z, right.positionMeters.z) ||
    compareIdentifiers(
      left.kind === 'impact' ? left.result : '',
      right.kind === 'impact' ? right.result : '',
    )
  );
}

function compareProjectiles(left: ObservedProjectile, right: ObservedProjectile): number {
  return (
    compareNumbers(left.positionMeters.x, right.positionMeters.x) ||
    compareNumbers(left.positionMeters.y, right.positionMeters.y) ||
    compareNumbers(left.positionMeters.z, right.positionMeters.z) ||
    compareNumbers(left.velocityMetersPerSecond.x, right.velocityMetersPerSecond.x) ||
    compareNumbers(left.velocityMetersPerSecond.y, right.velocityMetersPerSecond.y) ||
    compareNumbers(left.velocityMetersPerSecond.z, right.velocityMetersPerSecond.z) ||
    compareIdentifiers(left.arrowProfileId, right.arrowProfileId)
  );
}

function trimToLimit<T>(items: T[], limit: number): void {
  if (items.length > limit) items.splice(0, items.length - limit);
}

function stateFor(states: Map<string, FactionProjection>, factionId: string): FactionProjection {
  let state = states.get(factionId);
  if (!state) {
    state = {
      ownEntityIds: new Set(),
      melee: [],
      ranged: [],
      projectileAliases: new Map(),
      eventAliases: new Map(),
      firstObservedTicks: new Map(),
      observedReleaseTicks: new Map(),
      nextProjectileAlias: 1,
      nextEventAlias: 1,
      projectiles: [],
    };
    states.set(factionId, state);
  }
  return state;
}

/**
 * Projects transient combat facts at capture time. Session event sinks may pass
 * every newly created event even when authoritative diagnostic rings overflow;
 * hidden events neither allocate aliases nor consume faction ring capacity.
 */
export class ObservationProjection {
  private readonly factions = new Map<string, FactionProjection>();
  private liveProjectileIds = new Set<string>();

  capture(
    _tick: number,
    frame: VisualFrame,
    entities: readonly LivingEntity[],
    meleeEvents: readonly MeleeEvent[],
    rangedEvents: readonly RangedEvent[],
    knowsAnimal?: (factionId: string, animalId: string) => boolean,
  ): void {
    const factionIds = [...new Set(entities.map(({ factionId }) => factionId))].sort(
      compareIdentifiers,
    );
    for (const factionId of factionIds) {
      const state = stateFor(this.factions, factionId);
      state.ownEntityIds.clear();
      for (const entity of entities) {
        if (entity.factionId === factionId) state.ownEntityIds.add(entity.entityId);
      }
      this.captureMelee(factionId, state, frame, meleeEvents, knowsAnimal);
      this.captureRanged(factionId, state, frame, rangedEvents, knowsAnimal);
    }
  }

  observeMelee(factionId: string): MeleeEvent[] {
    return clone(this.factions.get(factionId)?.melee.map(({ event }) => event) ?? []);
  }

  observeRanged(factionId: string): RangedEvent[] {
    return clone(this.factions.get(factionId)?.ranged.map(({ event }) => event) ?? []);
  }

  /**
   * The input is the complete authoritative live-arrow set. Aliases therefore
   * survive temporarily hidden flight, while storage can be reclaimed after an
   * arrow is no longer live and no retained event refers to it.
   */
  publishProjectiles(frame: VisualFrame, projectiles: readonly ObservedProjectile[]): void {
    this.liveProjectileIds = new Set(projectiles.map(({ projectileId }) => projectileId));

    for (const [factionId, state] of [...this.factions].sort(([a], [b]) =>
      compareIdentifiers(a, b),
    )) {
      state.projectiles = projectiles
        .filter((projectile) => frame.factionSeesPoint(factionId, projectile.positionMeters))
        .sort(compareProjectiles)
        .slice(0, VISIBLE_PROJECTILE_LIMIT)
        .map((projectile) => {
          const alias = this.projectileAlias(state, projectile.projectileId);
          const firstObservedTick =
            state.firstObservedTicks.get(projectile.projectileId) ?? frame.tick;
          state.firstObservedTicks.set(projectile.projectileId, firstObservedTick);
          const releasedTick = state.observedReleaseTicks.get(projectile.projectileId);
          return {
            projectileId: alias,
            arrowProfileId: projectile.arrowProfileId,
            ...(releasedTick === undefined ? {} : { releasedTick }),
            observedTick: frame.tick,
            firstObservedTick,
            positionMeters: clone(projectile.positionMeters),
            velocityMetersPerSecond: clone(projectile.velocityMetersPerSecond),
          };
        });
      this.collectAliases(state);
    }
  }

  observeProjectiles(factionId: string): ObservedProjectile[] {
    return clone(this.factions.get(factionId)?.projectiles ?? []);
  }

  private captureMelee(
    factionId: string,
    state: FactionProjection,
    frame: VisualFrame,
    events: readonly MeleeEvent[],
    knowsAnimal?: (factionId: string, animalId: string) => boolean,
  ): void {
    const retainedKeys = new Set(state.melee.map(({ key }) => key));
    for (const event of [...events].sort(compareMelee)) {
      const key = meleeKey(event);
      if (retainedKeys.has(key)) continue;
      if (
        !this.knownEntity(factionId, state, frame, event.attackerId) &&
        !knowsAnimal?.(factionId, event.attackerId)
      )
        continue;
      if (
        !this.knownEntity(factionId, state, frame, event.targetId) &&
        !knowsAnimal?.(factionId, event.targetId)
      )
        continue;
      if (
        event.contactPositionMeters &&
        !frame.factionSeesPoint(factionId, event.contactPositionMeters)
      )
        continue;
      const projected = clone(event);
      if (projected.mountedCharge && !state.ownEntityIds.has(event.attackerId))
        delete projected.mountedCharge;
      state.melee.push({ key, event: projected });
      retainedKeys.add(key);
      trimToLimit(state.melee, MELEE_EVENT_LIMIT);
    }
  }

  private captureRanged(
    factionId: string,
    state: FactionProjection,
    frame: VisualFrame,
    events: readonly RangedEvent[],
    knowsAnimal?: (factionId: string, animalId: string) => boolean,
  ): void {
    const retainedIds = new Set(state.ranged.map(({ globalEventId }) => globalEventId));
    const observable = events
      .filter((event) => !retainedIds.has(event.eventId))
      .filter(
        (event) =>
          event.kind !== 'impact' ||
          (event.result !== 'expired' && event.result !== 'out-of-bounds'),
      )
      .filter((event) => frame.factionSeesPoint(factionId, event.positionMeters))
      .sort(
        (left, right) =>
          compareRanged(left, right) ||
          compareIdentifiers(
            state.projectileAliases.get(left.projectileId) ?? '',
            state.projectileAliases.get(right.projectileId) ?? '',
          ),
      );
    for (const event of observable) {
      if (!state.firstObservedTicks.has(event.projectileId)) {
        state.firstObservedTicks.set(event.projectileId, event.tick);
      }

      const eventId = this.eventAlias(state, event.eventId);
      const projectileId = this.projectileAlias(state, event.projectileId);
      let projected: RangedEvent;
      if (event.kind === 'release') {
        state.observedReleaseTicks.set(event.projectileId, event.tick);
        projected = {
          kind: 'release',
          eventId,
          projectileId,
          tick: event.tick,
          positionMeters: clone(event.positionMeters),
          ...(event.shooterId && this.knownEntity(factionId, state, frame, event.shooterId)
            ? { shooterId: event.shooterId }
            : {}),
        };
      } else {
        const targetKnown =
          event.targetId !== undefined &&
          (this.knownEntity(factionId, state, frame, event.targetId) ||
            knowsAnimal?.(factionId, event.targetId));
        projected = {
          kind: 'impact',
          eventId,
          projectileId,
          tick: event.tick,
          positionMeters: clone(event.positionMeters),
          result: event.result,
          ...(targetKnown ? { targetId: event.targetId } : {}),
          ...(targetKnown && event.region ? { region: event.region } : {}),
          // friendlyFire is intentionally absent even when both factions are known.
        };
      }
      state.ranged.push({
        globalEventId: event.eventId,
        globalProjectileId: event.projectileId,
        event: projected,
      });
      retainedIds.add(event.eventId);
      trimToLimit(state.ranged, RANGED_EVENT_LIMIT);
    }
  }

  private knownEntity(
    factionId: string,
    state: FactionProjection,
    frame: VisualFrame,
    entityId: string,
  ): boolean {
    return state.ownEntityIds.has(entityId) || frame.factionSeesEntity(factionId, entityId);
  }

  private projectileAlias(state: FactionProjection, globalId: string): string {
    let alias = state.projectileAliases.get(globalId);
    if (!alias) {
      alias = `observed-projectile-${state.nextProjectileAlias}`;
      state.nextProjectileAlias += 1;
      state.projectileAliases.set(globalId, alias);
    }
    return alias;
  }

  private eventAlias(state: FactionProjection, globalId: string): string {
    let alias = state.eventAliases.get(globalId);
    if (!alias) {
      alias = `observed-event-${state.nextEventAlias}`;
      state.nextEventAlias += 1;
      state.eventAliases.set(globalId, alias);
    }
    return alias;
  }

  private collectAliases(state: FactionProjection): void {
    const retainedEventIds = new Set(state.ranged.map(({ globalEventId }) => globalEventId));
    const retainedProjectileIds = new Set(
      state.ranged.map(({ globalProjectileId }) => globalProjectileId),
    );
    for (const eventId of state.eventAliases.keys()) {
      if (!retainedEventIds.has(eventId)) state.eventAliases.delete(eventId);
    }
    for (const projectileId of state.projectileAliases.keys()) {
      if (!retainedProjectileIds.has(projectileId) && !this.liveProjectileIds.has(projectileId)) {
        state.projectileAliases.delete(projectileId);
        state.firstObservedTicks.delete(projectileId);
        state.observedReleaseTicks.delete(projectileId);
      }
    }
  }
}
