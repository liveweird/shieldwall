import type { Capsule, World } from '@dimforge/rapier3d-compat';

import { TICK_HZ, type ArenaBoundsMeters, type ArenaObstacle } from '../../contracts/src/index.js';
import { requireInitializedRapier } from './rapier.js';
import {
  CHARACTER_RADIUS_METERS,
  pointInside,
  type Segment,
  type SpatialQueryDiagnostics,
  type StaticSpatialFactory,
  type StaticSpatialQueries,
} from './spatial.js';

const CHARACTER_HEIGHT_METERS = 1.8;
const IDENTITY_ROTATION = { x: 0, y: 0, z: 0, w: 1 };

/** Static, flat-arena collision queries. The world is immutable after initialization. */
export class RapierStaticSpatialQueries implements StaticSpatialQueries {
  private world: World | undefined;
  private readonly capsule: Capsule;
  private readonly allowed: ArenaBoundsMeters;
  private shapeCasts = 0;
  private overlapChecks = 0;

  constructor(arena: ArenaBoundsMeters, obstacles: readonly ArenaObstacle[]) {
    const rapier = requireInitializedRapier();
    this.allowed = {
      minX: arena.minX + CHARACTER_RADIUS_METERS,
      maxX: arena.maxX - CHARACTER_RADIUS_METERS,
      minZ: arena.minZ + CHARACTER_RADIUS_METERS,
      maxZ: arena.maxZ - CHARACTER_RADIUS_METERS,
    };
    this.capsule = new rapier.Capsule(
      CHARACTER_HEIGHT_METERS / 2 - CHARACTER_RADIUS_METERS,
      CHARACTER_RADIUS_METERS,
    );
    const world = new rapier.World({ x: 0, y: 0, z: 0 });
    try {
      for (const { boundsMeters: bounds, heightMeters: height } of obstacles) {
        world.createCollider(
          rapier.ColliderDesc.cuboid(
            (bounds.maxX - bounds.minX) / 2,
            height / 2,
            (bounds.maxZ - bounds.minZ) / 2,
          ).setTranslation(
            (bounds.minX + bounds.maxX) / 2,
            height / 2,
            (bounds.minZ + bounds.maxZ) / 2,
          ),
        );
      }
      // Build the static broad phase. No dynamic bodies or gameplay time progress here.
      world.timestep = 1 / TICK_HZ;
      world.step();
      this.world = world;
    } catch (error) {
      world.free();
      throw error;
    }
  }

  sweepIsClear(sweep: Segment): boolean {
    const world = this.world;
    if (!world) throw new Error('Rapier spatial queries have been disposed.');
    if (!pointInside(this.allowed, sweep.from) || !pointInside(this.allowed, sweep.to))
      return false;
    const position = { x: sweep.from.x, y: CHARACTER_HEIGHT_METERS / 2, z: sweep.from.z };
    const displacement = { x: sweep.to.x - sweep.from.x, y: 0, z: sweep.to.z - sweep.from.z };
    if (displacement.x === 0 && displacement.z === 0) {
      return this.positionIsClear(world, position);
    }
    this.shapeCasts += 1;
    return (
      world.castShape(position, IDENTITY_ROTATION, displacement, this.capsule, 0, 1, true) ===
        null &&
      this.positionIsClear(world, position) &&
      this.positionIsClear(world, { x: sweep.to.x, y: position.y, z: sweep.to.z })
    );
  }

  private positionIsClear(world: World, position: { x: number; y: number; z: number }): boolean {
    this.overlapChecks += 1;
    return world.intersectionWithShape(position, IDENTITY_ROTATION, this.capsule) === null;
  }

  diagnostics(): SpatialQueryDiagnostics {
    return { backend: 'rapier', shapeCasts: this.shapeCasts, overlapChecks: this.overlapChecks };
  }

  dispose(): void {
    this.world?.free();
    this.world = undefined;
  }
}

export const createRapierSpatialQueries: StaticSpatialFactory = (arena, obstacles) =>
  new RapierStaticSpatialQueries(arena, obstacles);
