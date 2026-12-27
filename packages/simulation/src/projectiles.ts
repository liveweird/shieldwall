import {
  TICK_HZ,
  type ArenaBoundsMeters,
  type ArenaObstacle,
  type LivingEntity,
  type ObservedProjectile,
  type PositionMeters,
  type RangedEvent,
  type VelocityMetersPerSecond,
  type WoundRegion,
} from '../../contracts/src/index.js';
import type { DamageProposal } from './combatDamage.js';
import { ballisticStep } from './ballistics.js';
import { getArrowProfile } from './equipment.js';
import {
  bodyContainsPoint,
  fallenBodyContact,
  firstAnimalBodyContact,
  firstBodyContact,
  obstacleContact,
  shieldContact,
  shieldCoverageRadius,
  type Segment3,
} from './meleeGeometry.js';
import type { MountedCombatContext, MountedHorseCombatant } from './mountedCombat.js';
import { RANGED_PROFILE } from './rangedProfiles.js';
import type { TerrainModel } from './terrain.js';

const EVENT_LIMIT = 128;
const CONTACT_EPSILON = 1e-9;
type ImpactResult = Extract<RangedEvent, { kind: 'impact' }>['result'];

export interface ArrowLaunch extends Pick<
  ObservedProjectile,
  'projectileId' | 'arrowProfileId' | 'positionMeters' | 'velocityMetersPerSecond'
> {
  readonly releasedTick: number;
  readonly shooterId: string;
  readonly factionId: string;
  readonly sequence: number;
}

interface ActiveArrow extends ArrowLaunch {
  clearedShooter: boolean;
}

interface FlightContact {
  readonly fraction: number;
  readonly result: ImpactResult;
  readonly priority: number;
  readonly objectId: string;
  readonly target?: LivingEntity;
  readonly horse?: MountedHorseCombatant;
  readonly region?: WoundRegion;
}

function compareId(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function interpolate(from: PositionMeters, to: PositionMeters, fraction: number): PositionMeters {
  return {
    x: from.x + (to.x - from.x) * fraction,
    y: from.y + (to.y - from.y) * fraction,
    z: from.z + (to.z - from.z) * fraction,
  };
}

function nearer(current: FlightContact | undefined, candidate: FlightContact): FlightContact {
  if (!current) return candidate;
  const delta = candidate.fraction - current.fraction;
  if (Math.abs(delta) > CONTACT_EPSILON) return delta < 0 ? candidate : current;
  return candidate.priority < current.priority ||
    (candidate.priority === current.priority && compareId(candidate.objectId, current.objectId) < 0)
    ? candidate
    : current;
}

function arenaExit(segment: Segment3, bounds: ArenaBoundsMeters): number | undefined {
  const { from, to } = segment;
  if (from.x < bounds.minX || from.x > bounds.maxX || from.z < bounds.minZ || from.z > bounds.maxZ)
    return 0;
  const crossings: number[] = [];
  if (to.x < bounds.minX) crossings.push((bounds.minX - from.x) / (to.x - from.x));
  if (to.x > bounds.maxX) crossings.push((bounds.maxX - from.x) / (to.x - from.x));
  if (to.z < bounds.minZ) crossings.push((bounds.minZ - from.z) / (to.z - from.z));
  if (to.z > bounds.maxZ) crossings.push((bounds.maxZ - from.z) / (to.z - from.z));
  return crossings.length ? Math.min(...crossings) : undefined;
}

function firstWorldContact(
  arrow: ActiveArrow,
  segment: Segment3,
  entities: readonly LivingEntity[],
  startPositions: ReadonlyMap<string, PositionMeters>,
  obstacles: readonly ArenaObstacle[],
  bounds: ArenaBoundsMeters,
  substepStart: number,
  substepEnd: number,
  terrain?: TerrainModel,
  mounted?: MountedCombatContext,
): FlightContact | undefined {
  let first: FlightContact | undefined;
  const ground = terrain
    ? terrain.firstGroundContact(segment)?.distanceFraction
    : segment.from.y <= 0
      ? 0
      : segment.to.y <= 0
        ? segment.from.y / (segment.from.y - segment.to.y)
        : undefined;
  if (ground !== undefined)
    first = nearer(first, {
      fraction: ground,
      result: 'ground-hit',
      priority: 0,
      objectId: 'ground',
    });
  const water = terrain?.firstWaterContact(segment);
  if (water)
    first = nearer(first, {
      fraction: water.distanceFraction,
      result: 'terrain-hit',
      priority: 0,
      objectId: 'water',
    });
  const exit = arenaExit(segment, bounds);
  if (exit !== undefined)
    first = nearer(first, {
      fraction: exit,
      result: 'out-of-bounds',
      priority: 0,
      objectId: 'arena',
    });
  for (const obstacle of obstacles) {
    const contact = obstacleContact(segment, obstacle);
    if (contact)
      first = nearer(first, {
        fraction: contact.distanceFraction,
        result: 'terrain-hit',
        priority: 0,
        objectId: obstacle.obstacleId,
      });
  }
  for (const entity of entities) {
    const start = startPositions.get(entity.entityId) ?? entity.positionMeters;
    const extent = 1.6;
    const outsideSweep =
      Math.max(start.x, entity.positionMeters.x) <
        Math.min(segment.from.x, segment.to.x) - extent ||
      Math.min(start.x, entity.positionMeters.x) >
        Math.max(segment.from.x, segment.to.x) + extent ||
      Math.max(start.z, entity.positionMeters.z) <
        Math.min(segment.from.z, segment.to.z) - extent ||
      Math.min(start.z, entity.positionMeters.z) > Math.max(segment.from.z, segment.to.z) + extent;
    if (outsideSweep) {
      if (entity.entityId === arrow.shooterId) arrow.clearedShooter = true;
      continue;
    }
    const atStart = interpolate(start, entity.positionMeters, substepStart);
    const atEnd = interpolate(start, entity.positionMeters, substepEnd);
    const pose = { ...entity, positionMeters: atStart };
    if (entity.entityId === arrow.shooterId && !arrow.clearedShooter) {
      if (bodyContainsPoint(segment.from, pose)) continue;
      arrow.clearedShooter = true;
    }
    // Translate the arrow endpoint into the body's frame for the same interval.
    const relative: Segment3 = {
      from: segment.from,
      to: {
        x: segment.to.x - (atEnd.x - atStart.x),
        y: segment.to.y - (atEnd.y - atStart.y),
        z: segment.to.z - (atEnd.z - atStart.z),
      },
    };
    if (
      atStart.x < Math.min(relative.from.x, relative.to.x) - extent ||
      atStart.x > Math.max(relative.from.x, relative.to.x) + extent ||
      atStart.z < Math.min(relative.from.z, relative.to.z) - extent ||
      atStart.z > Math.max(relative.from.z, relative.to.z) + extent
    )
      continue;
    if (entity.condition?.incapacitated) {
      const contact = fallenBodyContact(relative, pose);
      if (contact)
        first = nearer(first, {
          fraction: contact.distanceFraction,
          result: 'corpse-hit',
          priority: 2,
          objectId: entity.entityId,
          target: entity,
        });
      continue;
    }
    const coverage = shieldCoverageRadius(pose);
    const shield = coverage > 0 ? shieldContact(relative, pose, coverage) : undefined;
    if (shield)
      first = nearer(first, {
        fraction: shield.distanceFraction,
        result: 'shield-block',
        priority: 1,
        objectId: entity.entityId,
        target: entity,
      });
    const body = firstBodyContact(relative, pose);
    if (body)
      first = nearer(first, {
        fraction: body.distanceFraction,
        result: 'body-hit',
        priority: 3,
        objectId: entity.entityId,
        target: entity,
        region: body.region,
      });
  }
  for (const horse of mounted?.horses ?? []) {
    if (horse.riderEntityId === arrow.shooterId) continue;
    const state = horse.state;
    const start = horse.startPositionMeters ?? state.positionMeters;
    const atStart = interpolate(start, state.positionMeters, substepStart);
    const atEnd = interpolate(start, state.positionMeters, substepEnd);
    const pose = { ...state, positionMeters: atStart };
    const relative: Segment3 = {
      from: segment.from,
      to: {
        x: segment.to.x - (atEnd.x - atStart.x),
        y: segment.to.y - (atEnd.y - atStart.y),
        z: segment.to.z - (atEnd.z - atStart.z),
      },
    };
    const body = firstAnimalBodyContact(relative, pose);
    if (body)
      first = nearer(first, {
        fraction: body.distanceFraction,
        result: state.activity === 'incapacitated' ? 'corpse-hit' : 'body-hit',
        priority: state.activity === 'incapacitated' ? 2 : 3,
        objectId: state.entityId,
        horse,
        region: body.region,
      });
  }
  return first;
}

/** The active arrow store is authoritative; presentation observes detached poses. */
export class ProjectileSystem {
  private readonly arrows = new Map<string, ActiveArrow>();
  private readonly usedIds = new Set<string>();
  private readonly events: RangedEvent[] = [];
  private lastTick = 0;

  constructor(private readonly onEvent?: (event: RangedEvent) => void) {}

  launch(launches: readonly ArrowLaunch[]): void {
    const sorted = [...launches].sort((a, b) => compareId(a.projectileId, b.projectileId));
    const incomingIds = new Set<string>();
    for (const launch of sorted) {
      if (this.usedIds.has(launch.projectileId) || incomingIds.has(launch.projectileId))
        throw new Error(`Duplicate projectile ${launch.projectileId}.`);
      if (!getArrowProfile(launch.arrowProfileId))
        throw new Error(`Unknown arrow profile ${launch.arrowProfileId}.`);
      incomingIds.add(launch.projectileId);
    }
    for (const launch of sorted) {
      this.usedIds.add(launch.projectileId);
      this.arrows.set(launch.projectileId, { ...structuredClone(launch), clearedShooter: false });
      this.pushEvent({
        kind: 'release',
        eventId: `${launch.projectileId}-release`,
        projectileId: launch.projectileId,
        tick: launch.releasedTick,
        positionMeters: { ...launch.positionMeters },
        shooterId: launch.shooterId,
      });
    }
  }

  observe(): ObservedProjectile[] {
    return [...this.arrows.values()]
      .sort((a, b) => compareId(a.projectileId, b.projectileId))
      .map((arrow) => ({
        projectileId: arrow.projectileId,
        arrowProfileId: arrow.arrowProfileId,
        releasedTick: arrow.releasedTick,
        positionMeters: { ...arrow.positionMeters },
        velocityMetersPerSecond: { ...arrow.velocityMetersPerSecond },
      }));
  }

  recentEvents(): readonly RangedEvent[] {
    return structuredClone(this.events);
  }

  advance(
    tick: number,
    entities: readonly LivingEntity[],
    startPositions: ReadonlyMap<string, PositionMeters>,
    obstacles: readonly ArenaObstacle[],
    bounds: ArenaBoundsMeters,
    terrain?: TerrainModel,
    mounted?: MountedCombatContext,
  ): DamageProposal[] {
    if (tick === this.lastTick) return [];
    if (tick !== this.lastTick + 1)
      throw new RangeError('Projectile flight requires consecutive ticks.');
    this.lastTick = tick;
    const damage: DamageProposal[] = [];
    const substeps = RANGED_PROFILE.flightSubsteps;
    for (const arrow of [...this.arrows.values()].sort((a, b) =>
      compareId(a.projectileId, b.projectileId),
    )) {
      if (arrow.releasedTick >= tick) continue;
      if (tick - arrow.releasedTick > RANGED_PROFILE.arrowLifetimeTicks) {
        this.finish(arrow, tick, arrow.positionMeters, {
          fraction: 0,
          result: 'expired',
          priority: 0,
          objectId: 'lifetime',
        });
        continue;
      }
      for (let step = 0; step < substeps; step += 1) {
        const next = ballisticStep(
          arrow.positionMeters,
          arrow.velocityMetersPerSecond,
          1 / (TICK_HZ * substeps),
        );
        const contact = firstWorldContact(
          arrow,
          { from: arrow.positionMeters, to: next.position },
          entities,
          startPositions,
          obstacles,
          bounds,
          step / substeps,
          (step + 1) / substeps,
          terrain,
          mounted,
        );
        if (contact) {
          const position = interpolate(arrow.positionMeters, next.position, contact.fraction);
          const velocity = interpolate(
            arrow.velocityMetersPerSecond,
            next.velocity,
            contact.fraction,
          );
          if (contact.result === 'body-hit' && contact.target && contact.region) {
            damage.push(this.wound(arrow, contact.target, contact.region, velocity));
          }
          if (contact.result === 'body-hit' && contact.horse) {
            const profile = getArrowProfile(arrow.arrowProfileId)!;
            const energy =
              0.5 * profile.massKilograms * (velocity.x ** 2 + velocity.y ** 2 + velocity.z ** 2);
            mounted?.onHorseHit({
              sourceKind: 'arrow',
              sourceId: arrow.projectileId,
              attackerId: arrow.shooterId,
              horseEntityId: contact.horse.state.entityId,
              severity: Math.max(0.08, Math.min(0.85, energy / 80)),
              contactPositionMeters: position,
            });
          }
          this.finish(arrow, tick, position, contact);
          break;
        }
        arrow.positionMeters = next.position;
        arrow.velocityMetersPerSecond = next.velocity;
      }
    }
    return damage;
  }

  private wound(
    arrow: ActiveArrow,
    target: LivingEntity,
    region: WoundRegion,
    velocity: VelocityMetersPerSecond,
  ): DamageProposal {
    const profile = getArrowProfile(arrow.arrowProfileId)!;
    const energy =
      0.5 * profile.massKilograms * (velocity.x ** 2 + velocity.y ** 2 + velocity.z ** 2);
    return {
      sourceKind: 'arrow',
      sourceId: arrow.projectileId,
      attackerId: arrow.shooterId,
      targetId: target.entityId,
      sequence: arrow.sequence,
      region,
      kind: 'puncture',
      severity: Math.max(0.08, Math.min(0.85, energy / 80)),
    };
  }

  private finish(
    arrow: ActiveArrow,
    tick: number,
    position: PositionMeters,
    contact: FlightContact,
  ): void {
    this.arrows.delete(arrow.projectileId);
    this.pushEvent({
      kind: 'impact',
      eventId: `${arrow.projectileId}-impact`,
      projectileId: arrow.projectileId,
      tick,
      positionMeters: { ...position },
      result: contact.result,
      ...(contact.target ? { targetId: contact.target.entityId } : {}),
      ...(contact.horse ? { targetId: contact.horse.state.entityId } : {}),
      ...(contact.region ? { region: contact.region } : {}),
      ...(contact.result === 'body-hit' && contact.target
        ? { friendlyFire: contact.target.factionId === arrow.factionId }
        : {}),
      ...(contact.result === 'body-hit' && contact.horse
        ? { friendlyFire: contact.horse.factionId === arrow.factionId }
        : {}),
    });
  }

  private pushEvent(event: RangedEvent): void {
    this.onEvent?.(event);
    this.events.push(event);
    if (this.events.length > EVENT_LIMIT) this.events.splice(0, this.events.length - EVENT_LIMIT);
  }
}
