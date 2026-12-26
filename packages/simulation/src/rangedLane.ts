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

/** Prefer recent, then near, personally visible contacts with a known-clear static lane. */
export function preferredClearArrowTarget(
  archer: PositionMeters,
  contacts: readonly EnemyContact[],
  canSee: (target: EnemyContact) => boolean,
  obstacles: readonly ArenaObstacle[],
  terrain?: TerrainModel,
): EnemyContact | undefined {
  return contacts
    .filter((target) => {
      const distance = horizontalDistance(archer, target.positionMeters);
      return (
        target.visibility === 'visible' &&
        target.meleeState?.phase !== 'incapacitated' &&
        distance >= RANGED_PROFILE.minimumAimRangeMeters &&
        distance <= RANGED_PROFILE.maximumAimRangeMeters
      );
    })
    .sort((left, right) => {
      const recency = right.observedTick - left.observedTick;
      if (recency !== 0) return recency;
      const distance =
        horizontalDistance(archer, left.positionMeters) -
        horizontalDistance(archer, right.positionMeters);
      if (Math.abs(distance) > 1e-9) return distance;
      return left.entityId < right.entityId ? -1 : left.entityId > right.entityId ? 1 : 0;
    })
    .find(
      (target) =>
        canSee(target) &&
        !staticBlocksArrowLane(nominalArrowLane(archer, target.positionMeters), obstacles, terrain),
    );
}
