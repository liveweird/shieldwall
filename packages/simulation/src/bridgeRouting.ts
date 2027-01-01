import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
  PositionMeters,
} from '../../contracts/src/index.js';
import { STATIC_SAFETY_METERS, type Segment } from './spatial.js';
import type { TerrainModel } from './terrain.js';
import { TerrainNavigation } from './terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE, type TerrainTraversalProfile } from './terrainProfiles.js';
import type { WalkableConnection } from './walkableStructure.js';

const EPSILON = 1e-9;
const TOE_EXTRA_CLEARANCE_METERS = 0.03;

function profileFor(radiusMeters: number): TerrainTraversalProfile {
  return radiusMeters === INFANTRY_TRAVERSAL_PROFILE.radiusMeters
    ? INFANTRY_TRAVERSAL_PROFILE
    : { ...INFANTRY_TRAVERSAL_PROFILE, radiusMeters };
}

function gateDistance(radiusMeters: number): number {
  return radiusMeters + STATIC_SAFETY_METERS + TOE_EXTRA_CLEARANCE_METERS;
}

/** Match only the centerline seam between a ramp landing and a stable resting pose. */
export function bridgeLandingGate(
  connection: WalkableConnection,
  point: GroundPointMeters,
  radiusMeters: number,
  side: 'ground' | 'deck',
): PositionMeters | undefined {
  const { axis, lowerLandingMeters: lower, upperLandingMeters: upper } = connection;
  const landing = side === 'ground' ? lower : upper;
  const lateral = axis === 'x' ? 'z' : 'x';
  const direction = Math.sign(upper[axis] - lower[axis]) * (side === 'ground' ? -1 : 1);
  const distance = gateDistance(radiusMeters);
  const along = (point[axis] - landing[axis]) * direction;
  if (
    Math.abs(point[lateral] - landing[lateral]) > EPSILON ||
    along < -EPSILON ||
    along > distance + EPSILON
  )
    return undefined;
  return { ...landing, [axis]: landing[axis] + distance * direction };
}

function terrainExtrema(model: TerrainModel, bounds: ArenaBoundsMeters): readonly PositionMeters[] {
  const corners = [
    { x: bounds.minX, z: bounds.minZ },
    { x: bounds.minX, z: bounds.maxZ },
    { x: bounds.maxX, z: bounds.maxZ },
    { x: bounds.maxX, z: bounds.minZ },
  ];
  // Extrema of clipped terrain triangles occur on an edge or at a contained grid vertex.
  const points = corners.flatMap((from, index) =>
    model.splitGroundSegment({ from, to: corners[(index + 1) % corners.length] }),
  );
  const indexRange = (axis: 'X' | 'Z') => {
    const spacing = axis === 'X' ? model.spacingX : model.spacingZ;
    const cells = axis === 'X' ? model.cellsX : model.cellsZ;
    return [
      Math.max(0, Math.ceil((bounds[`min${axis}`] - model.bounds[`min${axis}`]) / spacing)),
      Math.min(cells, Math.floor((bounds[`max${axis}`] - model.bounds[`min${axis}`]) / spacing)),
    ];
  };
  const [minX, maxX] = indexRange('X');
  const [minZ, maxZ] = indexRange('Z');
  for (let z = minZ; z <= maxZ; z += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      points.push({
        x: model.bounds.minX + x * model.spacingX,
        y: model.terrain.heightsMeters[z * (model.cellsX + 1) + x],
        z: model.bounds.minZ + z * model.spacingZ,
      });
    }
  }
  return points;
}

function highestWaterSurface(model: TerrainModel, bounds: ArenaBoundsMeters): number {
  const { minX: originX, minZ: originZ } = model.bounds;
  const minX = Math.max(0, Math.floor((bounds.minX - originX) / model.spacingX));
  const maxX = Math.min(model.cellsX, Math.ceil((bounds.maxX - originX) / model.spacingX));
  const minZ = Math.max(0, Math.floor((bounds.minZ - originZ) / model.spacingZ));
  const maxZ = Math.min(model.cellsZ, Math.ceil((bounds.maxZ - originZ) / model.spacingZ));
  let highest = Number.NEGATIVE_INFINITY;
  for (let z = minZ; z < maxZ; z += 1) {
    for (let x = minX; x < maxX; x += 1) {
      const water = model.terrain.cells[z * model.cellsX + x].waterSurfaceMeters;
      if (water !== undefined) highest = Math.max(highest, water);
    }
  }
  return highest;
}

export function validateBridgeTerrain(
  model: TerrainModel,
  arena: ArenaBoundsMeters,
  platform: {
    readonly boundsMeters: ArenaBoundsMeters;
    readonly elevationMeters: number;
    readonly undersideMeters: number;
  },
  connections: readonly WalkableConnection[],
  ramps: readonly ArenaBoundsMeters[],
): void {
  if (
    arena.minX !== model.bounds.minX ||
    arena.maxX !== model.bounds.maxX ||
    arena.minZ !== model.bounds.minZ ||
    arena.maxZ !== model.bounds.maxZ
  )
    throw new RangeError('Raised bridge terrain must match its arena.');
  if (terrainExtrema(model, platform.boundsMeters).some(({ y }) => y > platform.undersideMeters))
    throw new RangeError('Raised bridge deck must clear the terrain beneath it.');
  if (highestWaterSurface(model, platform.boundsMeters) >= platform.elevationMeters)
    throw new RangeError('Raised bridge deck must stay above the water.');

  for (const [index, connection] of connections.entries()) {
    const toe = connection.lowerLandingMeters;
    const apron = bridgeLandingGate(
      connection,
      toe,
      INFANTRY_TRAVERSAL_PROFILE.radiusMeters,
      'ground',
    )!;
    const radius = INFANTRY_TRAVERSAL_PROFILE.radiusMeters;
    const ramp = ramps[index];
    const bounds = {
      minX: Math.min(ramp.minX, apron.x - radius),
      maxX: Math.max(ramp.maxX, apron.x + radius),
      minZ: Math.min(ramp.minZ, apron.z - radius),
      maxZ: Math.max(ramp.maxZ, apron.z + radius),
    };
    if (
      bounds.minX < arena.minX ||
      bounds.maxX > arena.maxX ||
      bounds.minZ < arena.minZ ||
      bounds.maxZ > arena.maxZ ||
      terrainExtrema(model, bounds).some(({ y }) => Math.abs(y) > EPSILON)
    )
      throw new RangeError('Raised bridge ramps and aprons must stand on flat ground at zero.');

    if (highestWaterSurface(model, bounds) > EPSILON)
      throw new RangeError('Raised bridge ramps and aprons must stay above the water.');
  }
}

/** Terrain-aware ground legs with a short centerline exception only at a shared ramp toe. */
export class BridgeGroundRouting {
  private readonly profile = INFANTRY_TRAVERSAL_PROFILE;
  private readonly navigation: TerrainNavigation;

  constructor(
    readonly terrain: TerrainModel,
    private readonly obstacles: readonly ArenaObstacle[],
    private readonly connections: readonly WalkableConnection[],
  ) {
    this.navigation = new TerrainNavigation(terrain, obstacles);
  }

  elevation(point: GroundPointMeters, radiusMeters: number): number | undefined {
    const sample = this.terrain.sample(point);
    if (
      !sample ||
      !this.terrain.inspectSweep({ from: point, to: point }, profileFor(radiusMeters)).traversable
    )
      return undefined;
    return sample.heightMeters;
  }

  route(
    start: GroundPointMeters,
    destination: GroundPointMeters,
    radiusMeters: number,
    toToe: boolean,
  ): GroundPointMeters[] | undefined {
    const exitSeam = this.toeGate(start, radiusMeters);
    const entrySeam = toToe ? this.toeGate(destination, radiusMeters) : undefined;
    if (exitSeam && entrySeam && exitSeam.x === entrySeam.x && exitSeam.z === entrySeam.z)
      return [{ ...destination }];
    const navigation =
      radiusMeters === this.profile.radiusMeters
        ? this.navigation
        : new TerrainNavigation(this.terrain, this.obstacles, profileFor(radiusMeters));
    const route = navigation.route(exitSeam ?? start, entrySeam ?? destination, [{ x: 0, z: 0 }]);
    if (!route) return undefined;
    return [...(exitSeam ? [exitSeam] : []), ...route, ...(entrySeam ? [destination] : [])].filter(
      (point, index, points) => {
        const previous = points[index - 1] ?? start;
        return point.x !== previous.x || point.z !== previous.z;
      },
    );
  }

  toeGate(point: GroundPointMeters, radiusMeters: number): PositionMeters | undefined {
    for (const connection of this.connections) {
      const gate = bridgeLandingGate(connection, point, radiusMeters, 'ground');
      if (gate) return gate;
    }
    return undefined;
  }

  travelCost(segment: Segment, radiusMeters: number): number {
    return (
      this.terrain.inspectSweepTravelCost(segment, profileFor(radiusMeters)) ??
      Number.POSITIVE_INFINITY
    );
  }

  limitStep(from: PositionMeters, to: PositionMeters, allowanceMeters: number): PositionMeters {
    const sweep = { from, to };
    if (
      !this.navigation.sweepClearsObstacles(sweep) &&
      !this.connections.some(
        (connection) =>
          bridgeLandingGate(connection, from, this.profile.radiusMeters, 'ground') &&
          bridgeLandingGate(connection, to, this.profile.radiusMeters, 'ground'),
      )
    )
      throw new RangeError('Raised bridge ground movement must clear the ramp footprints.');
    const point = this.terrain.limitStep(from, to, this.profile, allowanceMeters);
    return { ...point, y: this.terrain.sample(point)!.heightMeters };
  }
}
