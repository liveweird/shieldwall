import type { Capsule, Cylinder, World } from '@dimforge/rapier3d-compat';

import {
  TICK_HZ,
  type ArenaBoundsMeters,
  type ArenaObstacle,
  type PositionMeters,
} from '../../contracts/src/index.js';
import { requireInitializedRapier } from './rapier.js';
import {
  CHARACTER_RADIUS_METERS,
  pointInside,
  type Segment,
  type SpatialQueryDiagnostics,
  type StaticSpatialFactory,
  type StaticSpatialQueries,
  type StaticSpatialShape,
} from './spatial.js';

const CHARACTER_HEIGHT_METERS = 1.8;
const IDENTITY_ROTATION = { x: 0, y: 0, z: 0, w: 1 };

/** Static obstacle collision queries. Gameplay terrain supplies lifted sweep endpoints. */
export class RapierStaticSpatialQueries implements StaticSpatialQueries {
  private world: World | undefined;
  private readonly shape: Capsule | Cylinder;
  private readonly shapeHeightMeters: number;
  private readonly allowed: ArenaBoundsMeters;
  private shapeCasts = 0;
  private overlapChecks = 0;

  constructor(
    arena: ArenaBoundsMeters,
    obstacles: readonly ArenaObstacle[],
    shape: StaticSpatialShape = {
      kind: 'capsule',
      radiusMeters: CHARACTER_RADIUS_METERS,
      heightMeters: CHARACTER_HEIGHT_METERS,
    },
  ) {
    const rapier = requireInitializedRapier();
    if (
      !Number.isFinite(shape.radiusMeters) ||
      shape.radiusMeters <= 0 ||
      !Number.isFinite(shape.heightMeters) ||
      shape.heightMeters <= 0 ||
      (shape.kind === 'capsule' && shape.heightMeters < shape.radiusMeters * 2)
    ) {
      throw new RangeError('Static spatial shape dimensions are invalid.');
    }
    this.allowed = {
      minX: arena.minX + shape.radiusMeters,
      maxX: arena.maxX - shape.radiusMeters,
      minZ: arena.minZ + shape.radiusMeters,
      maxZ: arena.maxZ - shape.radiusMeters,
    };
    this.shapeHeightMeters = shape.heightMeters;
    this.shape =
      shape.kind === 'capsule'
        ? new rapier.Capsule(shape.heightMeters / 2 - shape.radiusMeters, shape.radiusMeters)
        : new rapier.Cylinder(shape.heightMeters / 2, shape.radiusMeters);
    const world = new rapier.World({ x: 0, y: 0, z: 0 });
    try {
      for (const {
        boundsMeters: bounds,
        heightMeters: height,
        baseElevationMeters = 0,
      } of obstacles) {
        world.createCollider(
          rapier.ColliderDesc.cuboid(
            (bounds.maxX - bounds.minX) / 2,
            height / 2,
            (bounds.maxZ - bounds.minZ) / 2,
          ).setTranslation(
            (bounds.minX + bounds.maxX) / 2,
            baseElevationMeters + height / 2,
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
    return this.capsuleSweep({ ...sweep.from, y: 0 }, { ...sweep.to, y: 0 });
  }

  liftedSweepIsClear(path: readonly PositionMeters[]): boolean {
    if (!path.length) return false;
    if (path.length === 1) return this.capsuleSweep(path[0], path[0]);
    return path.slice(1).every((point, index) => this.capsuleSweep(path[index], point));
  }

  private capsuleSweep(from: PositionMeters, to: PositionMeters): boolean {
    const world = this.world;
    if (!world) throw new Error('Rapier spatial queries have been disposed.');
    if (!pointInside(this.allowed, from) || !pointInside(this.allowed, to)) return false;
    const position = { x: from.x, y: from.y + this.shapeHeightMeters / 2, z: from.z };
    const displacement = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    if (displacement.x === 0 && displacement.y === 0 && displacement.z === 0) {
      return this.positionIsClear(world, position);
    }
    this.shapeCasts += 1;
    return (
      world.castShape(position, IDENTITY_ROTATION, displacement, this.shape, 0, 1, true) === null &&
      this.positionIsClear(world, position) &&
      this.positionIsClear(world, { x: to.x, y: to.y + this.shapeHeightMeters / 2, z: to.z })
    );
  }

  private positionIsClear(world: World, position: { x: number; y: number; z: number }): boolean {
    this.overlapChecks += 1;
    return world.intersectionWithShape(position, IDENTITY_ROTATION, this.shape) === null;
  }

  diagnostics(): SpatialQueryDiagnostics {
    return { backend: 'rapier', shapeCasts: this.shapeCasts, overlapChecks: this.overlapChecks };
  }

  dispose(): void {
    this.world?.free();
    this.world = undefined;
  }
}

export const createRapierSpatialQueries: StaticSpatialFactory = (arena, obstacles, shape) =>
  new RapierStaticSpatialQueries(arena, obstacles, shape);
