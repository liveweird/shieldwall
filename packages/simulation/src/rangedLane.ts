import type {
  ArenaObstacle,
  EnemyContact,
  LivingEntity,
  PositionMeters,
} from '../../contracts/src/index.js';
import {
  fallenBodyContact,
  firstBodyContact,
  horizontalDistance,
  obstacleContact,
  shieldContact,
  shieldCoverageRadius,
  type Segment3,
} from './meleeGeometry.js';
import { RANGED_PROFILE } from './rangedProfiles.js';
import type { TerrainModel } from './terrain.js';

function facingToward(archer: PositionMeters, target: PositionMeters): number {
  const raw = Math.atan2(target.x - archer.x, target.z - archer.z);
  return raw < 0 ? raw + Math.PI * 2 : raw;
}

/** Straight nominal lane used for screening. The projectile system resolves actual flight. */
export function nominalArrowLane(
  archer: PositionMeters,
  target: PositionMeters,
  facingRadians = facingToward(archer, target),
): Segment3 {
  return {
    from: {
      x: archer.x + Math.sin(facingRadians) * 0.45,
      y: archer.y + 1.25,
      z: archer.z + Math.cos(facingRadians) * 0.45,
    },
    to: { x: target.x, y: target.y + 1.18, z: target.z },
  };
}

export function friendlyBlocksArrowLane(
  lane: Segment3,
  archer: LivingEntity,
  entities: readonly LivingEntity[],
): boolean {
  return entities.some(
    (entity) =>
      entity.factionId === archer.factionId &&
      entity.entityId !== archer.entityId &&
      (entity.condition?.incapacitated
        ? fallenBodyContact(lane, entity) !== undefined
        : firstBodyContact(lane, entity) !== undefined ||
          shieldContact(lane, entity, shieldCoverageRadius(entity)) !== undefined),
  );
}

export function staticBlocksArrowLane(
  lane: Segment3,
  obstacles: readonly ArenaObstacle[],
  terrain?: TerrainModel,
): boolean {
  return (
    obstacles.some((obstacle) => obstacleContact(lane, obstacle) !== undefined) ||
    terrain?.firstGroundContact(lane) !== undefined ||
    terrain?.firstWaterContact(lane) !== undefined
  );
}

/** Candidate quality before personal sight and lane checks, with stable equal-shot ordering. */
export function rankArrowTargets(
  archer: PositionMeters,
  contacts: readonly EnemyContact[],
): { target: EnemyContact; distance: number }[] {
  const eligible: { target: EnemyContact; distance: number }[] = [];
  contacts.forEach((target) => {
    if (target.visibility !== 'visible' || target.meleeState?.phase === 'incapacitated') return;
    const distance = horizontalDistance(archer, target.positionMeters);
    if (
      distance >= RANGED_PROFILE.minimumAimRangeMeters &&
      distance <= RANGED_PROFILE.maximumAimRangeMeters
    ) {
      eligible.push({ target, distance });
    }
  });
  eligible.sort((left, right) => {
    const recency = right.target.observedTick - left.target.observedTick;
    if (recency !== 0) return recency;
    const distance = left.distance - right.distance;
    if (Math.abs(distance) > 1e-9) return distance;
    const leftId = left.target.entityId;
    const rightId = right.target.entityId;
    return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
  });
  return eligible;
}

/** Prefer recent, then near, personally visible contacts with a known-clear static lane. */
export function preferredClearArrowTarget(
  archer: PositionMeters,
  contacts: readonly EnemyContact[],
  canSee: (target: EnemyContact) => boolean,
  obstacles: readonly ArenaObstacle[],
  terrain?: TerrainModel,
): EnemyContact | undefined {
  return rankArrowTargets(archer, contacts).find(
    ({ target }) =>
      canSee(target) &&
      !staticBlocksArrowLane(nominalArrowLane(archer, target.positionMeters), obstacles, terrain),
  )?.target;
}
