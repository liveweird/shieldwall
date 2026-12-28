import type {
  ArenaBoundsMeters,
  GroundPointMeters,
  PositionMeters,
  Terrain,
  TerrainCell,
} from '../../contracts/src/index.js';
import type { GeometryContact, Segment3 } from './meleeGeometry.js';
import type { Segment } from './spatial.js';
import type { TerrainTraversalProfile, TerrainVegetation } from './terrainProfiles.js';

// Used in metres or normalized segment fractions according to context. This absorbs boundary
// round-off without hiding authored centimetre-scale terrain features.
const EPSILON = 1e-9;
const MIN_SPACING_METERS = 0.5;
const MIN_ELEVATION_METERS = -20;
const MAX_ELEVATION_METERS = 40;
const MAX_CELLS_PER_AXIS = 64;
const HEIGHT_TILE_CELLS = 8;
const HEIGHT_TILE_CLEARANCE_METERS = 1e-6;
const MIN_SPEED_FACTOR = 0.05;
const LIMIT_STEP_REFINEMENT_ITERATIONS = 12;
const WET_SURFACE_SPEED_REDUCTIONS: Readonly<Record<TerrainCell['surface'], number>> = {
  grass: 0.18,
  earth: 0.22,
  mud: 0.28,
  stone: 0.13,
};
const WET_SURFACE_EFFORT_INCREASES: Readonly<Record<TerrainCell['surface'], number>> = {
  grass: 0.17,
  earth: 0.22,
  mud: 0.35,
  stone: 0.14,
};
const SNOW_SPEED_REDUCTION = 0.3;
const SNOW_EFFORT_INCREASE = 0.25;
// Provisional multipliers convert current speed into additional effective wading depth.
// Softer beds leave less reserve for resisting the same flow.
const WATER_CURRENT_FOOTING_SECONDS_PER_METER: Readonly<Record<TerrainCell['surface'], number>> = {
  grass: 0.5,
  earth: 0.55,
  mud: 0.65,
  stone: 0.35,
};
const VALIDATED_PROFILES = new WeakSet<object>();
const VEGETATION = {
  scrub: { heightMeters: 1.2, opticalDepthPerMeter: 0.75 },
  woodland: { heightMeters: 3.5, opticalDepthPerMeter: 0.42 },
} as const;

export interface TerrainSample {
  readonly heightMeters: number;
  readonly surface: TerrainCell['surface'];
  readonly waterSurfaceMeters?: number;
  readonly waterDepthMeters: number;
  readonly gradientX: number;
  readonly gradientZ: number;
  readonly vegetation?: TerrainCell['vegetation'];
}

export interface TerrainSweep {
  readonly traversable: boolean;
  readonly speedFactor: number;
  readonly groundDistanceMeters: number;
  readonly effortDistanceMeters: number;
  readonly travelCostMeters: number;
}

interface CellLocation {
  readonly xIndex: number;
  readonly zIndex: number;
  readonly u: number;
  readonly v: number;
}

interface ClippedInterval {
  readonly enter: number;
  readonly exit: number;
}

interface TerrainTriangle {
  readonly vertices: readonly [PositionMeters, PositionMeters, PositionMeters];
  readonly heightStepX: number;
  readonly heightStepZ: number;
  readonly gradientX: number;
  readonly gradientZ: number;
  readonly gradientMagnitude: number;
  readonly maximumEffectiveWadingDepthMeters: number;
  readonly waterSurfaceMeters?: number;
}

interface HeightTile {
  readonly bounds: ArenaBoundsMeters;
  readonly maximumHeightMeters: number;
}

function finiteInRange(value: number, minimum: number, maximum: number): boolean {
  return Number.isFinite(value) && value >= minimum && value <= maximum;
}

function currentMagnitude(cell: TerrainCell): number {
  const current = cell.waterCurrentMetersPerSecond;
  return current ? Math.hypot(current.x, current.z) : 0;
}

function effectiveWadingDepthMeters(cell: TerrainCell, waterDepthMeters: number): number {
  const magnitude = currentMagnitude(cell);
  return magnitude === 0
    ? waterDepthMeters
    : waterDepthMeters * (1 + magnitude * WATER_CURRENT_FOOTING_SECONDS_PER_METER[cell.surface]);
}

function interpolate(from: number, to: number, fraction: number): number {
  return from + (to - from) * fraction;
}

function pointAt(segment: Segment3, fraction: number): PositionMeters {
  return {
    x: interpolate(segment.from.x, segment.to.x, fraction),
    y: interpolate(segment.from.y, segment.to.y, fraction),
    z: interpolate(segment.from.z, segment.to.z, fraction),
  };
}

function groundPointAt(segment: Segment, fraction: number): GroundPointMeters {
  return {
    x: interpolate(segment.from.x, segment.to.x, fraction),
    z: interpolate(segment.from.z, segment.to.z, fraction),
  };
}

function sortAndDedupeFractions(fractions: number[]): void {
  if (fractions.length <= 6) {
    for (let read = 1; read < fractions.length; read += 1) {
      const fraction = fractions[read];
      let write = read;
      while (write > 0 && fractions[write - 1] - fraction > 0) {
        fractions[write] = fractions[write - 1];
        write -= 1;
      }
      fractions[write] = fraction;
    }
  } else {
    fractions.sort((left, right) => left - right);
  }
  let write = 1;
  for (let read = 1; read < fractions.length; read += 1) {
    if (fractions[read] - fractions[write - 1] > EPSILON) {
      fractions[write] = fractions[read];
      write += 1;
    }
  }
  fractions.length = write;
}

function clipAxis(
  origin: number,
  direction: number,
  minimum: number,
  maximum: number,
  interval: ClippedInterval,
): ClippedInterval | undefined {
  if (Math.abs(direction) <= EPSILON) {
    return origin < minimum - EPSILON || origin > maximum + EPSILON ? undefined : interval;
  }
  const first = (minimum - origin) / direction;
  const second = (maximum - origin) / direction;
  const enter = Math.max(interval.enter, Math.min(first, second));
  const exit = Math.min(interval.exit, Math.max(first, second));
  return enter > exit + EPSILON ? undefined : { enter, exit };
}

function clipToBounds(segment: Segment, bounds: ArenaBoundsMeters): ClippedInterval | undefined {
  const dx = segment.to.x - segment.from.x;
  const dz = segment.to.z - segment.from.z;
  let interval: ClippedInterval | undefined = { enter: 0, exit: 1 };
  interval = clipAxis(segment.from.x, dx, bounds.minX, bounds.maxX, interval);
  if (!interval) return undefined;
  return clipAxis(segment.from.z, dz, bounds.minZ, bounds.maxZ, interval);
}

function segmentIntersectsRectangle(
  segment: Segment,
  minimumX: number,
  maximumX: number,
  minimumZ: number,
  maximumZ: number,
): boolean {
  return (
    clipToBounds(segment, {
      minX: minimumX,
      maxX: maximumX,
      minZ: minimumZ,
      maxZ: maximumZ,
    }) !== undefined
  );
}

function assertFactorRecord(
  values: Readonly<Record<string, number>>,
  names: readonly string[],
  maximum: number | undefined,
): void {
  for (const name of names) {
    const value = values[name];
    if (!Number.isFinite(value) || value <= 0 || (maximum !== undefined && value > maximum)) {
      throw new RangeError(`Terrain traversal factor ${name} is invalid.`);
    }
  }
}

function validateProfile(profile: TerrainTraversalProfile): void {
  if (VALIDATED_PROFILES.has(profile)) return;
  if (!Number.isFinite(profile.radiusMeters) || profile.radiusMeters < 0)
    throw new RangeError('Terrain traversal radius must be finite and nonnegative.');
  if (!Number.isFinite(profile.maxGradient) || profile.maxGradient < 0)
    throw new RangeError('Terrain traversal gradient limit must be finite and nonnegative.');
  if (!Number.isFinite(profile.maxWadingDepthMeters) || profile.maxWadingDepthMeters < 0)
    throw new RangeError('Terrain traversal depth limit must be finite and nonnegative.');
  assertFactorRecord(profile.surfaceSpeedFactors, ['grass', 'earth', 'mud', 'stone'], 1);
  assertFactorRecord(profile.surfaceEffortFactors, ['grass', 'earth', 'mud', 'stone'], undefined);
  assertFactorRecord(profile.vegetationSpeedFactors, ['none', 'scrub', 'woodland'], 1);
  assertFactorRecord(profile.vegetationEffortFactors, ['none', 'scrub', 'woodland'], undefined);
  for (const value of [
    profile.waterSpeedPenaltyPerMeter,
    profile.waterEffortPerMeter,
    profile.uphillSpeedPenaltyPerGradient,
    profile.downhillSpeedPenaltyPerGradient,
    profile.uphillEffortPerGradient,
    profile.downhillEffortPerGradient,
  ]) {
    if (!Number.isFinite(value) || value < 0)
      throw new RangeError('Terrain traversal coefficients must be finite and nonnegative.');
  }
  VALIDATED_PROFILES.add(profile);
}

function cross(a: GroundPointMeters, b: GroundPointMeters, c: GroundPointMeters): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function convexHull(points: readonly GroundPointMeters[]): GroundPointMeters[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  const unique = sorted.filter(
    (point, index) =>
      index === 0 || point.x !== sorted[index - 1].x || point.z !== sorted[index - 1].z,
  );
  if (unique.length <= 2) return unique;
  const lower: GroundPointMeters[] = [];
  for (const point of unique) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: GroundPointMeters[] = [];
  for (let index = unique.length - 1; index >= 0; index -= 1) {
    const point = unique[index];
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function sweptSquare(segment: Segment, radius: number): GroundPointMeters[] {
  // An axis-aligned square is deliberately conservative relative to the circular actor. The
  // epsilon-sized form also gives zero-radius capability profiles stable boundary semantics.
  const extent = Math.max(radius, EPSILON);
  const corners = (point: GroundPointMeters): GroundPointMeters[] => [
    { x: point.x - extent, z: point.z - extent },
    { x: point.x + extent, z: point.z - extent },
    { x: point.x + extent, z: point.z + extent },
    { x: point.x - extent, z: point.z + extent },
  ];
  return convexHull([...corners(segment.from), ...corners(segment.to)]);
}

function lineIntersection(
  from: GroundPointMeters,
  to: GroundPointMeters,
  fromSide: number,
  toSide: number,
): GroundPointMeters {
  const denominator = fromSide - toSide;
  const fraction = denominator === 0 ? 0 : fromSide / denominator;
  return {
    x: interpolate(from.x, to.x, fraction),
    z: interpolate(from.z, to.z, fraction),
  };
}

/** Clip a terrain triangle against a convex footprint. */
function triangleFootprintIntersection(
  triangle: TerrainTriangle,
  footprint: readonly GroundPointMeters[],
): GroundPointMeters[] {
  let polygon: GroundPointMeters[] = triangle.vertices.map(({ x, z }) => ({ x, z }));
  for (let edge = 0; edge < footprint.length && polygon.length > 0; edge += 1) {
    const clipFrom = footprint[edge];
    const clipTo = footprint[(edge + 1) % footprint.length];
    const input = polygon;
    polygon = [];
    let previous = input.at(-1)!;
    let previousSide = cross(clipFrom, clipTo, previous);
    for (const current of input) {
      const currentSide = cross(clipFrom, clipTo, current);
      const previousInside = previousSide >= -EPSILON;
      const currentInside = currentSide >= -EPSILON;
      if (currentInside !== previousInside) {
        polygon.push(
          lineIntersection(previous, current, previousSide + EPSILON, currentSide + EPSILON),
        );
      }
      if (currentInside) polygon.push(current);
      previous = current;
      previousSide = currentSide;
    }
  }
  return polygon;
}

function triangleHeight(triangle: TerrainTriangle, point: GroundPointMeters): number {
  const origin = triangle.vertices[0];
  return (
    origin.y + (point.x - origin.x) * triangle.gradientX + (point.z - origin.z) * triangle.gradientZ
  );
}

/**
 * Authoritative piecewise-planar terrain over a row-major node grid (X varies fastest).
 * Every cell uses the fixed minX/minZ-to-maxX/maxZ diagonal. Water is cell-local and horizontal;
 * a sloped cell may therefore cross continuously from dry bed to wet bed without being rejected.
 * Hard traversal clips those triangles against the convex sweep of an axis-aligned actor square,
 * which conservatively contains the circular actor without treating untouched cell area as occupied.
 */
export class TerrainModel {
  readonly bounds: Readonly<ArenaBoundsMeters>;
  readonly terrain: Readonly<Terrain>;
  readonly cellsX: number;
  readonly cellsZ: number;
  readonly spacingX: number;
  readonly spacingZ: number;
  private readonly triangles: readonly TerrainTriangle[];
  private readonly maximumTriangleGradientMagnitude: number;
  private readonly maximumTriangleEffectiveWadingDepthMeters: number;
  private readonly maximumHeightMeters: number;
  private readonly uniformHeightMeters: number | undefined;
  private readonly heightTiles: readonly HeightTile[];
  private readonly lowestWaterSurfaceMeters: number | undefined;
  private readonly highestWaterSurfaceMeters: number | undefined;
  private readonly waterBounds: Readonly<ArenaBoundsMeters> | undefined;
  private readonly vegetationBounds: Readonly<ArenaBoundsMeters> | undefined;
  private readonly minimumVegetationGroundMeters: number | undefined;
  private readonly maximumVegetationTopMeters: number | undefined;

  constructor(bounds: ArenaBoundsMeters, terrain: Terrain) {
    if (
      !Number.isFinite(bounds.minX) ||
      !Number.isFinite(bounds.maxX) ||
      !Number.isFinite(bounds.minZ) ||
      !Number.isFinite(bounds.maxZ) ||
      bounds.maxX <= bounds.minX ||
      bounds.maxZ <= bounds.minZ
    ) {
      throw new RangeError('Terrain bounds must be finite and have positive dimensions.');
    }
    if (
      !Number.isSafeInteger(terrain.cellsX) ||
      !Number.isSafeInteger(terrain.cellsZ) ||
      terrain.cellsX < 1 ||
      terrain.cellsX > MAX_CELLS_PER_AXIS ||
      terrain.cellsZ < 1 ||
      terrain.cellsZ > MAX_CELLS_PER_AXIS
    ) {
      throw new RangeError('Terrain dimensions must contain 1 to 64 cells per axis.');
    }
    const spacingX = (bounds.maxX - bounds.minX) / terrain.cellsX;
    const spacingZ = (bounds.maxZ - bounds.minZ) / terrain.cellsZ;
    if (
      !Number.isFinite(spacingX) ||
      !Number.isFinite(spacingZ) ||
      spacingX < MIN_SPACING_METERS ||
      spacingZ < MIN_SPACING_METERS
    ) {
      throw new RangeError('Terrain cell spacing must be at least 0.5 metres.');
    }
    const expectedHeights = (terrain.cellsX + 1) * (terrain.cellsZ + 1);
    if (terrain.heightsMeters.length !== expectedHeights) {
      throw new RangeError(`Terrain requires exactly ${expectedHeights} height nodes.`);
    }
    const expectedCells = terrain.cellsX * terrain.cellsZ;
    if (terrain.cells.length !== expectedCells) {
      throw new RangeError(`Terrain requires exactly ${expectedCells} cells.`);
    }
    if (
      terrain.heightsMeters.some(
        (height) => !finiteInRange(height, MIN_ELEVATION_METERS, MAX_ELEVATION_METERS),
      )
    ) {
      throw new RangeError('Terrain height must be finite and between -20 and 40 metres.');
    }
    const surfaces: readonly TerrainCell['surface'][] = ['grass', 'earth', 'mud', 'stone'];
    const vegetation: readonly NonNullable<TerrainCell['vegetation']>[] = ['scrub', 'woodland'];
    for (const cell of terrain.cells) {
      if (!surfaces.includes(cell.surface))
        throw new RangeError('Terrain cell surface is invalid.');
      if (
        cell.waterSurfaceMeters !== undefined &&
        !finiteInRange(cell.waterSurfaceMeters, MIN_ELEVATION_METERS, MAX_ELEVATION_METERS)
      ) {
        throw new RangeError('Terrain water surface must be finite and between -20 and 40 metres.');
      }
      const current = cell.waterCurrentMetersPerSecond;
      if (
        current !== undefined &&
        (typeof current !== 'object' ||
          current === null ||
          cell.waterSurfaceMeters === undefined ||
          !finiteInRange(current.x, -3, 3) ||
          !finiteInRange(current.z, -3, 3))
      ) {
        throw new RangeError(
          'Terrain water current requires water and finite X/Z speeds between -3 and 3 metres per second.',
        );
      }
      if (cell.vegetation !== undefined && !vegetation.includes(cell.vegetation))
        throw new RangeError('Terrain cell vegetation is invalid.');
    }

    const cells = terrain.cells.map((cell) =>
      Object.freeze({
        ...cell,
        ...(cell.waterCurrentMetersPerSecond === undefined
          ? {}
          : {
              waterCurrentMetersPerSecond: Object.freeze({
                ...cell.waterCurrentMetersPerSecond,
              }),
            }),
      }),
    );
    this.bounds = Object.freeze({ ...bounds });
    this.terrain = Object.freeze({
      cellsX: terrain.cellsX,
      cellsZ: terrain.cellsZ,
      heightsMeters: Object.freeze([...terrain.heightsMeters]) as unknown as number[],
      cells: Object.freeze(cells) as unknown as TerrainCell[],
    });
    this.cellsX = terrain.cellsX;
    this.cellsZ = terrain.cellsZ;
    this.spacingX = spacingX;
    this.spacingZ = spacingZ;
    const firstHeightMeters = this.terrain.heightsMeters[0];
    // Interpolation can normalize negative zero to positive zero.
    this.uniformHeightMeters =
      !Object.is(firstHeightMeters, -0) &&
      this.terrain.heightsMeters.every((height) => Object.is(height, firstHeightMeters))
        ? firstHeightMeters
        : undefined;
    this.maximumHeightMeters = Math.max(...this.terrain.heightsMeters);
    this.heightTiles = this.buildHeightTiles();
    this.triangles = this.buildTriangles();
    let maximumTriangleGradientMagnitude = 0;
    let maximumTriangleEffectiveWadingDepthMeters = 0;
    for (const triangle of this.triangles) {
      maximumTriangleGradientMagnitude = Math.max(
        maximumTriangleGradientMagnitude,
        triangle.gradientMagnitude,
      );
      maximumTriangleEffectiveWadingDepthMeters = Math.max(
        maximumTriangleEffectiveWadingDepthMeters,
        triangle.maximumEffectiveWadingDepthMeters,
      );
    }
    this.maximumTriangleGradientMagnitude = maximumTriangleGradientMagnitude;
    this.maximumTriangleEffectiveWadingDepthMeters = maximumTriangleEffectiveWadingDepthMeters;
    let lowestWaterSurfaceMeters: number | undefined;
    let highestWaterSurfaceMeters: number | undefined;
    let waterBounds: ArenaBoundsMeters | undefined;
    let vegetationBounds: ArenaBoundsMeters | undefined;
    let minimumVegetationGroundMeters: number | undefined;
    let maximumVegetationTopMeters: number | undefined;
    for (let zIndex = 0; zIndex < this.cellsZ; zIndex += 1) {
      for (let xIndex = 0; xIndex < this.cellsX; xIndex += 1) {
        const cell = this.cell(xIndex, zIndex);
        const minX = this.bounds.minX + xIndex * this.spacingX;
        const minZ = this.bounds.minZ + zIndex * this.spacingZ;
        const maxX = minX + this.spacingX;
        const maxZ = minZ + this.spacingZ;
        if (cell.waterSurfaceMeters !== undefined) {
          lowestWaterSurfaceMeters =
            lowestWaterSurfaceMeters === undefined
              ? cell.waterSurfaceMeters
              : Math.min(lowestWaterSurfaceMeters, cell.waterSurfaceMeters);
          highestWaterSurfaceMeters =
            highestWaterSurfaceMeters === undefined
              ? cell.waterSurfaceMeters
              : Math.max(highestWaterSurfaceMeters, cell.waterSurfaceMeters);
          waterBounds = waterBounds
            ? {
                minX: Math.min(waterBounds.minX, minX),
                maxX: Math.max(waterBounds.maxX, maxX),
                minZ: Math.min(waterBounds.minZ, minZ),
                maxZ: Math.max(waterBounds.maxZ, maxZ),
              }
            : { minX, maxX, minZ, maxZ };
        }
        if (!cell.vegetation) continue;
        vegetationBounds = vegetationBounds
          ? {
              minX: Math.min(vegetationBounds.minX, minX),
              maxX: Math.max(vegetationBounds.maxX, maxX),
              minZ: Math.min(vegetationBounds.minZ, minZ),
              maxZ: Math.max(vegetationBounds.maxZ, maxZ),
            }
          : { minX, maxX, minZ, maxZ };
        const corners = this.cellCorners(xIndex, zIndex);
        const minimumGround = Math.min(...corners.map(({ y }) => y));
        const maximumTop =
          Math.max(...corners.map(({ y }) => y)) + VEGETATION[cell.vegetation].heightMeters;
        minimumVegetationGroundMeters =
          minimumVegetationGroundMeters === undefined
            ? minimumGround
            : Math.min(minimumVegetationGroundMeters, minimumGround);
        maximumVegetationTopMeters =
          maximumVegetationTopMeters === undefined
            ? maximumTop
            : Math.max(maximumVegetationTopMeters, maximumTop);
      }
    }
    this.lowestWaterSurfaceMeters = lowestWaterSurfaceMeters;
    this.highestWaterSurfaceMeters = highestWaterSurfaceMeters;
    this.waterBounds = waterBounds && Object.freeze(waterBounds);
    this.vegetationBounds = vegetationBounds && Object.freeze(vegetationBounds);
    this.minimumVegetationGroundMeters = minimumVegetationGroundMeters;
    this.maximumVegetationTopMeters = maximumVegetationTopMeters;
  }

  sample(point: GroundPointMeters): TerrainSample | undefined {
    const location = this.locate(point);
    if (!location) return undefined;
    const triangle = this.triangleAtLocation(location);
    const heightMeters = this.heightAtLocation(location, triangle);
    const cell = this.cell(location.xIndex, location.zIndex);
    return {
      heightMeters,
      surface: cell.surface,
      ...(cell.waterSurfaceMeters === undefined
        ? {}
        : { waterSurfaceMeters: cell.waterSurfaceMeters }),
      waterDepthMeters:
        cell.waterSurfaceMeters === undefined
          ? 0
          : Math.max(0, cell.waterSurfaceMeters - heightMeters),
      gradientX: triangle.gradientX,
      gradientZ: triangle.gradientZ,
      ...(cell.vegetation === undefined ? {} : { vegetation: cell.vegetation }),
    };
  }

  cellCorners(
    xIndex: number,
    zIndex: number,
  ): readonly [PositionMeters, PositionMeters, PositionMeters, PositionMeters] {
    this.assertCellIndex(xIndex, zIndex);
    const minX = this.bounds.minX + xIndex * this.spacingX;
    const minZ = this.bounds.minZ + zIndex * this.spacingZ;
    const maxX = minX + this.spacingX;
    const maxZ = minZ + this.spacingZ;
    return [
      { x: minX, y: this.height(xIndex, zIndex), z: minZ },
      { x: maxX, y: this.height(xIndex + 1, zIndex), z: minZ },
      { x: minX, y: this.height(xIndex, zIndex + 1), z: maxZ },
      { x: maxX, y: this.height(xIndex + 1, zIndex + 1), z: maxZ },
    ];
  }

  inspectSweep(
    segment: Segment,
    profile: TerrainTraversalProfile,
    groundWetnessFraction = 0,
    snowCoverFraction = 0,
  ): TerrainSweep {
    return this.inspectSweepInternal(
      segment,
      profile,
      groundWetnessFraction,
      snowCoverFraction,
      true,
    );
  }

  /** Returns undefined for an impassable sweep. Traversable costs may overflow to Infinity. */
  inspectSweepTravelCost(
    segment: Segment,
    profile: TerrainTraversalProfile,
    groundWetnessFraction = 0,
    snowCoverFraction = 0,
  ): number | undefined {
    return this.inspectSweepInternal(
      segment,
      profile,
      groundWetnessFraction,
      snowCoverFraction,
      false,
    );
  }

  private inspectSweepInternal(
    segment: Segment,
    profile: TerrainTraversalProfile,
    groundWetnessFraction: number,
    snowCoverFraction: number,
    report: true,
  ): TerrainSweep;
  private inspectSweepInternal(
    segment: Segment,
    profile: TerrainTraversalProfile,
    groundWetnessFraction: number,
    snowCoverFraction: number,
    report: false,
  ): number | undefined;
  private inspectSweepInternal(
    segment: Segment,
    profile: TerrainTraversalProfile,
    groundWetnessFraction: number,
    snowCoverFraction: number,
    report: boolean,
  ): TerrainSweep | number | undefined {
    validateProfile(profile);
    if (
      !Number.isFinite(groundWetnessFraction) ||
      groundWetnessFraction < 0 ||
      groundWetnessFraction > 1
    ) {
      throw new RangeError('Ground wetness fraction must be finite and between zero and one.');
    }
    if (!Number.isFinite(snowCoverFraction) || snowCoverFraction < 0 || snowCoverFraction > 1) {
      throw new RangeError('Snow cover fraction must be finite and between zero and one.');
    }
    const radius = profile.radiusMeters;
    const inset = {
      minX: this.bounds.minX + radius,
      maxX: this.bounds.maxX - radius,
      minZ: this.bounds.minZ + radius,
      maxZ: this.bounds.maxZ - radius,
    };
    let traversable =
      inset.minX <= inset.maxX &&
      inset.minZ <= inset.maxZ &&
      this.pointInside(inset, segment.from) &&
      this.pointInside(inset, segment.to);
    if (!traversable && !report) return undefined;
    const maximumGradient = profile.maxGradient + EPSILON;
    const maximumWadingDepthMeters = profile.maxWadingDepthMeters + EPSILON;

    if (
      this.maximumTriangleGradientMagnitude > maximumGradient ||
      this.maximumTriangleEffectiveWadingDepthMeters > maximumWadingDepthMeters
    ) {
      let footprint: GroundPointMeters[] | undefined;
      hardChecks: for (const [xIndex, zIndex] of this.potentiallyUnsafeFootprintCells(
        segment,
        radius,
        maximumGradient,
        maximumWadingDepthMeters,
      )) {
        const firstTriangle = (zIndex * this.cellsX + xIndex) * 2;
        for (
          let triangleIndex = firstTriangle;
          triangleIndex < firstTriangle + 2;
          triangleIndex += 1
        ) {
          const triangle = this.triangles[triangleIndex];
          const unsafeGrade = triangle.gradientMagnitude > maximumGradient;
          const unsafeDepth = triangle.maximumEffectiveWadingDepthMeters > maximumWadingDepthMeters;
          // Most authored triangles are wholly safe for infantry and need no polygon clipping.
          if (!unsafeGrade && !unsafeDepth) continue;
          footprint ??= sweptSquare(segment, radius);
          const intersection = triangleFootprintIntersection(triangle, footprint);
          if (intersection.length === 0) continue;
          if (unsafeGrade) {
            traversable = false;
            break hardChecks;
          }
          const minimumTouchedHeight = Math.min(
            ...intersection.map((point) => triangleHeight(triangle, point)),
          );
          const touchedDepth = Math.max(0, triangle.waterSurfaceMeters! - minimumTouchedHeight);
          const cell = this.cell(xIndex, zIndex);
          if (effectiveWadingDepthMeters(cell, touchedDepth) > maximumWadingDepthMeters) {
            traversable = false;
            break hardChecks;
          }
        }
      }
    }
    if (!traversable && !report) return undefined;

    const fractions = this.groundSegmentFractions(segment);
    if (!fractions) {
      if (!report) return undefined;
      return {
        traversable: false,
        speedFactor: 0,
        groundDistanceMeters: 0,
        effortDistanceMeters: 0,
        travelCostMeters: Number.POSITIVE_INFINITY,
      };
    }
    let groundDistanceMeters = 0;
    let effortDistanceMeters = 0;
    let travelCostMeters = 0;
    let to = this.groundPositionAt(segment, fractions[0]);
    for (let index = 1; index < fractions.length; index += 1) {
      const from = to;
      to = this.groundPositionAt(segment, fractions[index]);
      const horizontalDistance = Math.hypot(to.x - from.x, to.z - from.z);
      const verticalDistance = to.y - from.y;
      const groundDistance =
        verticalDistance === 0
          ? horizontalDistance
          : Math.hypot(horizontalDistance, verticalDistance);
      if (groundDistance <= EPSILON) continue;
      const midpoint = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
      const location = this.locate(midpoint)!;
      const cell = this.cell(location.xIndex, location.zIndex);
      const vegetation: TerrainVegetation = cell.vegetation ?? 'none';
      const waterSurfaceMeters = cell.waterSurfaceMeters;
      const waterDepthMeters =
        waterSurfaceMeters === undefined
          ? 0
          : Math.max(0, waterSurfaceMeters - this.heightAtLocation(location));
      const current = cell.waterCurrentMetersPerSecond;
      const currentSpeed = currentMagnitude(cell);
      let submergedFraction = 0;
      let currentWaterDepthMeters = 0;
      if (currentSpeed > 0 && waterSurfaceMeters !== undefined) {
        const fromDepth = waterSurfaceMeters - from.y;
        const toDepth = waterSurfaceMeters - to.y;
        if (fromDepth > 0 && toDepth > 0) {
          submergedFraction = 1;
          currentWaterDepthMeters = (fromDepth + toDepth) / 2;
        } else if (fromDepth > 0 || toDepth > 0) {
          const shorelineFraction = fromDepth / (fromDepth - toDepth);
          submergedFraction = fromDepth > 0 ? shorelineFraction : 1 - shorelineFraction;
          currentWaterDepthMeters = Math.max(fromDepth, toDepth) / 2;
        }
      }
      const directionalGradient =
        horizontalDistance <= EPSILON ? 0 : verticalDistance / horizontalDistance;
      const uphill = Math.max(0, directionalGradient);
      const downhill = Math.max(0, -directionalGradient);
      const waterSpeed = Math.max(
        MIN_SPEED_FACTOR,
        1 - waterDepthMeters * profile.waterSpeedPenaltyPerMeter,
      );
      const currentResistance =
        currentSpeed === 0 || currentWaterDepthMeters === 0 || horizontalDistance <= EPSILON
          ? 0
          : currentWaterDepthMeters *
            submergedFraction *
            WATER_CURRENT_FOOTING_SECONDS_PER_METER[cell.surface] *
            (0.25 * currentSpeed +
              0.75 *
                Math.max(
                  0,
                  -(current!.x * (to.x - from.x) + current!.z * (to.z - from.z)) /
                    horizontalDistance,
                ));
      const currentSpeedFactor = currentResistance === 0 ? 1 : 1 / (1 + currentResistance);
      const gradeSpeed =
        1 /
        (1 +
          uphill * profile.uphillSpeedPenaltyPerGradient +
          downhill * profile.downhillSpeedPenaltyPerGradient);
      const speed = Math.min(
        1,
        profile.surfaceSpeedFactors[cell.surface] *
          profile.vegetationSpeedFactors[vegetation] *
          waterSpeed *
          currentSpeedFactor *
          gradeSpeed,
      );
      const effort = report
        ? profile.surfaceEffortFactors[cell.surface] *
          profile.vegetationEffortFactors[vegetation] *
          (1 + waterDepthMeters * profile.waterEffortPerMeter) *
          (1 + currentResistance) *
          (1 +
            uphill * profile.uphillEffortPerGradient +
            downhill * profile.downhillEffortPerGradient)
        : 0;
      let exposedFraction = 1;
      if (
        (groundWetnessFraction > 0 || snowCoverFraction > 0) &&
        waterSurfaceMeters !== undefined
      ) {
        const fromDepth = waterSurfaceMeters - from.y;
        const toDepth = waterSurfaceMeters - to.y;
        if (fromDepth > 0 && toDepth > 0) exposedFraction = 0;
        else if (fromDepth > 0 || toDepth > 0) {
          const shorelineFraction = fromDepth / (fromDepth - toDepth);
          exposedFraction = fromDepth > 0 ? 1 - shorelineFraction : shorelineFraction;
        }
      }
      if (report) groundDistanceMeters += groundDistance;
      if (snowCoverFraction === 0) {
        if (groundWetnessFraction === 0 || exposedFraction === 0) {
          if (report) effortDistanceMeters += groundDistance * effort;
          travelCostMeters += groundDistance / speed;
        } else {
          const submergedFraction = 1 - exposedFraction;
          const wetSpeedFactor =
            1 - WET_SURFACE_SPEED_REDUCTIONS[cell.surface] * groundWetnessFraction;
          if (report) {
            const wetEffortFactor =
              1 + WET_SURFACE_EFFORT_INCREASES[cell.surface] * groundWetnessFraction;
            effortDistanceMeters +=
              groundDistance * effort * (submergedFraction + exposedFraction * wetEffortFactor);
          }
          travelCostMeters +=
            (groundDistance / speed) * (submergedFraction + exposedFraction / wetSpeedFactor);
        }
      } else if (exposedFraction === 0) {
        if (report) effortDistanceMeters += groundDistance * effort;
        travelCostMeters += groundDistance / speed;
      } else {
        const submergedFraction = 1 - exposedFraction;
        const wetSpeedFactor =
          1 - WET_SURFACE_SPEED_REDUCTIONS[cell.surface] * groundWetnessFraction;
        const snowSpeedFactor = 1 - SNOW_SPEED_REDUCTION * snowCoverFraction;
        if (report) {
          const wetEffortFactor =
            1 + WET_SURFACE_EFFORT_INCREASES[cell.surface] * groundWetnessFraction;
          const snowEffortFactor = 1 + SNOW_EFFORT_INCREASE * snowCoverFraction;
          effortDistanceMeters +=
            groundDistance *
            effort *
            (submergedFraction + exposedFraction * wetEffortFactor * snowEffortFactor);
        }
        travelCostMeters +=
          (groundDistance / speed) *
          (submergedFraction + exposedFraction / (wetSpeedFactor * snowSpeedFactor));
      }
    }
    if (!report) return travelCostMeters;
    return {
      traversable,
      speedFactor:
        groundDistanceMeters <= EPSILON ? 1 : Math.min(1, groundDistanceMeters / travelCostMeters),
      groundDistanceMeters,
      effortDistanceMeters,
      travelCostMeters,
    };
  }

  limitStep(
    from: GroundPointMeters,
    target: GroundPointMeters,
    profile: TerrainTraversalProfile,
    baseAllowance: number,
    groundWetnessFraction = 0,
    snowCoverFraction = 0,
  ): GroundPointMeters {
    if (!Number.isFinite(baseAllowance) || baseAllowance < 0)
      throw new RangeError('Terrain step allowance must be finite and nonnegative.');
    if (baseAllowance === 0 || (from.x === target.x && from.z === target.z)) return { ...from };
    const whole = this.inspectSweep(
      { from, to: target },
      profile,
      groundWetnessFraction,
      snowCoverFraction,
    );
    if (whole.traversable && whole.travelCostMeters <= baseAllowance + EPSILON)
      return { ...target };
    if (!this.sample(from)) return { ...from };

    let low = 0;
    let high = 1;
    if (Number.isFinite(whole.travelCostMeters) && whole.travelCostMeters > EPSILON) {
      const ratio = Math.min(1, baseAllowance / whole.travelCostMeters);
      if (ratio > EPSILON) {
        const candidate = groundPointAt({ from, to: target }, ratio);
        const inspected = this.inspectSweep(
          { from, to: candidate },
          profile,
          groundWetnessFraction,
          snowCoverFraction,
        );
        const costTolerance = Math.max(EPSILON, baseAllowance * 1e-8);
        if (inspected.traversable && inspected.travelCostMeters <= baseAllowance + costTolerance) {
          // Constant local surface/depth/grade segments scale exactly by this ratio. Verifying the
          // candidate also makes the fast path safe when the full segment ends at a later barrier.
          if (Math.abs(inspected.travelCostMeters - baseAllowance) <= costTolerance)
            return candidate;
          low = ratio;
        } else {
          high = ratio;
        }
      }
    }
    if (low === 0) {
      const start = this.inspectSweep(
        { from, to: from },
        profile,
        groundWetnessFraction,
        snowCoverFraction,
      );
      if (!start.traversable) return { ...from };
    }
    // The verified ratio brackets the useful interval in common cases. Twelve fixed refinements
    // keep the fallback bounded while remaining conservative at a hard boundary.
    for (let iteration = 0; iteration < LIMIT_STEP_REFINEMENT_ITERATIONS; iteration += 1) {
      const middle = (low + high) / 2;
      const candidate = groundPointAt({ from, to: target }, middle);
      const inspected = this.inspectSweep(
        { from, to: candidate },
        profile,
        groundWetnessFraction,
        snowCoverFraction,
      );
      if (inspected.traversable && inspected.travelCostMeters <= baseAllowance + EPSILON)
        low = middle;
      else high = middle;
    }
    return groundPointAt({ from, to: target }, low);
  }

  splitGroundSegment(segment: Segment): PositionMeters[] {
    const fractions = this.groundSegmentFractions(segment);
    if (!fractions) throw new RangeError('Ground segment endpoints must be inside terrain bounds.');
    return fractions.map((fraction) => this.groundPositionAt(segment, fraction));
  }

  /** Checks the full horizontal footprint of a vessel over a straight, non-turning sweep. */
  waterSupportsVesselSweep(
    sweep: { from: PositionMeters; to: PositionMeters },
    dimensions: { widthMeters: number; lengthMeters: number },
    facingRadians: number,
    minimumDepthMeters: number,
  ): boolean {
    const surface = sweep.from.y;
    if (Math.abs(sweep.to.y - surface) > EPSILON) return false;
    const forwardX = Math.sin(facingRadians) * (dimensions.lengthMeters / 2);
    const forwardZ = Math.cos(facingRadians) * (dimensions.lengthMeters / 2);
    const lateralX = Math.cos(facingRadians) * (dimensions.widthMeters / 2);
    const lateralZ = -Math.sin(facingRadians) * (dimensions.widthMeters / 2);
    const corners = ({ x, z }: GroundPointMeters) => [
      { x: x + forwardX + lateralX, z: z + forwardZ + lateralZ },
      { x: x + forwardX - lateralX, z: z + forwardZ - lateralZ },
      { x: x - forwardX + lateralX, z: z - forwardZ + lateralZ },
      { x: x - forwardX - lateralX, z: z - forwardZ - lateralZ },
    ];
    const footprint = convexHull([...corners(sweep.from), ...corners(sweep.to)]);
    const cells = footprint.map((point) => this.locate(point));
    if (cells.some((cell) => cell === undefined)) return false;
    const xIndices = cells.map((cell) => cell!.xIndex);
    const zIndices = cells.map((cell) => cell!.zIndex);
    const maxX = Math.max(...xIndices);
    const maxZ = Math.max(...zIndices);
    const maximumBedHeight = surface - minimumDepthMeters;
    for (let z = Math.min(...zIndices); z <= maxZ; z += 1) {
      for (let x = Math.min(...xIndices); x <= maxX; x += 1) {
        const first = (z * this.cellsX + x) * 2;
        for (let index = first; index < first + 2; index += 1) {
          const triangle = this.triangles[index];
          const correctSurface =
            triangle.waterSurfaceMeters !== undefined &&
            Math.abs(triangle.waterSurfaceMeters - surface) <= EPSILON;
          if (correctSurface && triangle.vertices.every(({ y }) => y <= maximumBedHeight + EPSILON))
            continue;
          const intersection = triangleFootprintIntersection(triangle, footprint);
          if (
            intersection.length &&
            (!correctSurface ||
              intersection.some(
                (point) => triangleHeight(triangle, point) > maximumBedHeight + EPSILON,
              ))
          )
            return false;
        }
      }
    }
    return true;
  }

  firstGroundContact(segment: Segment3): GeometryContact | undefined {
    if (Math.min(segment.from.y, segment.to.y) > this.maximumHeightMeters + EPSILON)
      return undefined;
    if (this.heightTiles.length > 1 && !this.mayReachGround(segment)) return undefined;
    const fractions = this.surfaceFractions(segment);
    for (let index = 0; index + 1 < fractions.length; index += 1) {
      const start = fractions[index];
      const end = fractions[index + 1];
      if (end - start <= EPSILON) continue;
      const startPoint = pointAt(segment, start);
      const endPoint = pointAt(segment, end);
      const startGround = this.heightAtLocation(this.locate(startPoint)!);
      const endGround = this.heightAtLocation(this.locate(endPoint)!);
      const startOffset = startPoint.y - startGround;
      const endOffset = endPoint.y - endGround;
      if (startOffset <= EPSILON) {
        return { distanceFraction: start, position: startPoint };
      }
      if (endOffset <= EPSILON) {
        const denominator = startOffset - endOffset;
        const local = denominator <= EPSILON ? 0 : startOffset / denominator;
        const fraction = interpolate(start, end, local);
        return { distanceFraction: fraction, position: pointAt(segment, fraction) };
      }
    }
    return undefined;
  }

  firstWaterContact(segment: Segment3): GeometryContact | undefined {
    if (
      this.highestWaterSurfaceMeters === undefined ||
      Math.min(segment.from.y, segment.to.y) > this.highestWaterSurfaceMeters + EPSILON ||
      Math.max(segment.from.y, segment.to.y) < this.lowestWaterSurfaceMeters! - EPSILON ||
      !clipToBounds(segment, this.waterBounds!)
    ) {
      return undefined;
    }
    const fractions = this.surfaceFractions(segment, this.waterBounds!);
    for (let index = 0; index + 1 < fractions.length; index += 1) {
      const start = fractions[index];
      const end = fractions[index + 1];
      if (end - start <= EPSILON) continue;
      const midpoint = pointAt(segment, (start + end) / 2);
      const waterSurface = this.sample(midpoint)?.waterSurfaceMeters;
      if (waterSurface === undefined) continue;
      const startY = interpolate(segment.from.y, segment.to.y, start) - waterSurface;
      const endY = interpolate(segment.from.y, segment.to.y, end) - waterSurface;
      if (Math.abs(startY) <= EPSILON && Math.abs(endY) <= EPSILON) {
        const startPoint = pointAt(segment, start);
        const endPoint = pointAt(segment, end);
        const startDepth = waterSurface - this.sample(startPoint)!.heightMeters;
        const endDepth = waterSurface - this.sample(endPoint)!.heightMeters;
        if (startDepth >= -EPSILON) {
          return { distanceFraction: start, position: startPoint };
        }
        if (endDepth >= -EPSILON) {
          const local = startDepth / (startDepth - endDepth);
          const fraction = interpolate(start, end, local);
          return { distanceFraction: fraction, position: pointAt(segment, fraction) };
        }
        continue;
      }
      let fraction: number | undefined;
      if (Math.abs(startY) <= EPSILON) fraction = start;
      else if (Math.abs(endY) <= EPSILON) fraction = end;
      else if (startY < 0 !== endY < 0) {
        fraction = interpolate(start, end, startY / (startY - endY));
      }
      if (fraction === undefined) continue;
      const position = pointAt(segment, fraction);
      const sample = this.sample(position);
      if (
        sample?.waterSurfaceMeters !== undefined &&
        sample.waterSurfaceMeters - sample.heightMeters >= -EPSILON
      ) {
        return { distanceFraction: fraction, position };
      }
    }
    return undefined;
  }

  vegetationOpticalDepth(segment: Segment3): number {
    if (
      !this.vegetationBounds ||
      Math.min(segment.from.y, segment.to.y) > this.maximumVegetationTopMeters! + EPSILON ||
      Math.max(segment.from.y, segment.to.y) < this.minimumVegetationGroundMeters! - EPSILON ||
      !clipToBounds(segment, this.vegetationBounds)
    ) {
      return 0;
    }
    const fractions = this.surfaceFractions(segment, this.vegetationBounds);
    const segmentLength = Math.hypot(
      segment.to.x - segment.from.x,
      segment.to.y - segment.from.y,
      segment.to.z - segment.from.z,
    );
    let opticalDepth = 0;
    for (let index = 0; index + 1 < fractions.length; index += 1) {
      const start = fractions[index];
      const end = fractions[index + 1];
      if (end - start <= EPSILON) continue;
      const midpoint = pointAt(segment, (start + end) / 2);
      const sample = this.sample(midpoint)!;
      if (!sample.vegetation) continue;
      const profile = VEGETATION[sample.vegetation];
      const startPoint = pointAt(segment, start);
      const endPoint = pointAt(segment, end);
      const startRelative = startPoint.y - this.sample(startPoint)!.heightMeters;
      const endRelative = endPoint.y - this.sample(endPoint)!.heightMeters;
      const clipped = this.clipLinearRange(startRelative, endRelative, 0, profile.heightMeters);
      if (!clipped) continue;
      opticalDepth +=
        segmentLength *
        (end - start) *
        (clipped.exit - clipped.enter) *
        profile.opticalDepthPerMeter;
    }
    return opticalDepth;
  }

  private buildTriangles(): TerrainTriangle[] {
    const triangles: TerrainTriangle[] = [];
    for (let zIndex = 0; zIndex < this.cellsZ; zIndex += 1) {
      for (let xIndex = 0; xIndex < this.cellsX; xIndex += 1) {
        const [minimum, maximumX, maximumZ, maximum] = this.cellCorners(xIndex, zIndex);
        const cell = this.cell(xIndex, zIndex);
        const waterSurfaceMeters = cell.waterSurfaceMeters;
        const create = (
          vertices: readonly [PositionMeters, PositionMeters, PositionMeters],
          heightStepX: number,
          heightStepZ: number,
        ): TerrainTriangle => {
          const gradientX = heightStepX / this.spacingX;
          const gradientZ = heightStepZ / this.spacingZ;
          const maximumWaterDepthMeters =
            waterSurfaceMeters === undefined
              ? 0
              : Math.max(0, waterSurfaceMeters - Math.min(...vertices.map(({ y }) => y)));
          return {
            vertices,
            heightStepX,
            heightStepZ,
            gradientX,
            gradientZ,
            gradientMagnitude: Math.hypot(gradientX, gradientZ),
            maximumEffectiveWadingDepthMeters: effectiveWadingDepthMeters(
              cell,
              maximumWaterDepthMeters,
            ),
            ...(waterSurfaceMeters === undefined ? {} : { waterSurfaceMeters }),
          };
        };
        triangles.push(
          create([minimum, maximumX, maximum], maximumX.y - minimum.y, maximum.y - maximumX.y),
          create([minimum, maximum, maximumZ], maximum.y - maximumZ.y, maximumZ.y - minimum.y),
        );
      }
    }
    return triangles;
  }

  /** A ray above each intersected tile cannot meet the piecewise-planar ground. */
  private mayReachGround(segment: Segment3): boolean {
    const minimumY = Math.min(segment.from.y, segment.to.y);
    for (const tile of this.heightTiles) {
      const ceiling = tile.maximumHeightMeters + HEIGHT_TILE_CLEARANCE_METERS;
      if (minimumY > ceiling) break;
      const clip = clipToBounds(segment, tile.bounds);
      if (!clip) continue;
      const lower = segment.from.y < segment.to.y ? clip.enter : clip.exit;
      if (interpolate(segment.from.y, segment.to.y, lower) <= ceiling) return true;
    }
    return false;
  }

  private buildHeightTiles(): HeightTile[] {
    const tiles: HeightTile[] = [];
    for (let z = 0; z < this.cellsZ; z += HEIGHT_TILE_CELLS) {
      const endZ = Math.min(z + HEIGHT_TILE_CELLS, this.cellsZ);
      for (let x = 0; x < this.cellsX; x += HEIGHT_TILE_CELLS) {
        const endX = Math.min(x + HEIGHT_TILE_CELLS, this.cellsX);
        let maximumHeightMeters = -Infinity;
        for (let row = z; row <= endZ; row += 1) {
          for (let column = x; column <= endX; column += 1) {
            maximumHeightMeters = Math.max(maximumHeightMeters, this.height(column, row));
          }
        }
        tiles.push({
          bounds: {
            minX: this.bounds.minX + x * this.spacingX,
            maxX: this.bounds.minX + endX * this.spacingX,
            minZ: this.bounds.minZ + z * this.spacingZ,
            maxZ: this.bounds.minZ + endZ * this.spacingZ,
          },
          maximumHeightMeters,
        });
      }
    }
    return tiles.sort((a, b) => b.maximumHeightMeters - a.maximumHeightMeters);
  }

  private locate(point: GroundPointMeters): CellLocation | undefined {
    if (!this.containsTerrainPoint(point)) return undefined;
    const boundedX = Math.min(this.bounds.maxX, Math.max(this.bounds.minX, point.x));
    const boundedZ = Math.min(this.bounds.maxZ, Math.max(this.bounds.minZ, point.z));
    const gridX = (boundedX - this.bounds.minX) / this.spacingX;
    const gridZ = (boundedZ - this.bounds.minZ) / this.spacingZ;
    const xIndex = Math.min(this.cellsX - 1, Math.floor(gridX));
    const zIndex = Math.min(this.cellsZ - 1, Math.floor(gridZ));
    return { xIndex, zIndex, u: gridX - xIndex, v: gridZ - zIndex };
  }

  private triangleAtLocation(location: CellLocation): TerrainTriangle {
    const firstTriangle = (location.zIndex * this.cellsX + location.xIndex) * 2;
    return this.triangles[firstTriangle + (location.v <= location.u + EPSILON ? 0 : 1)];
  }

  private heightAtLocation(
    location: CellLocation,
    triangle = this.triangleAtLocation(location),
  ): number {
    return (
      triangle.vertices[0].y + location.u * triangle.heightStepX + location.v * triangle.heightStepZ
    );
  }

  private height(xIndex: number, zIndex: number): number {
    return this.terrain.heightsMeters[zIndex * (this.cellsX + 1) + xIndex];
  }

  private cell(xIndex: number, zIndex: number): Readonly<TerrainCell> {
    return this.terrain.cells[zIndex * this.cellsX + xIndex];
  }

  private assertCellIndex(xIndex: number, zIndex: number): void {
    if (
      !Number.isSafeInteger(xIndex) ||
      !Number.isSafeInteger(zIndex) ||
      xIndex < 0 ||
      xIndex >= this.cellsX ||
      zIndex < 0 ||
      zIndex >= this.cellsZ
    ) {
      throw new RangeError('Terrain cell index is outside the grid.');
    }
  }

  private pointInside(bounds: ArenaBoundsMeters, point: GroundPointMeters): boolean {
    return (
      point.x >= bounds.minX - EPSILON &&
      point.x <= bounds.maxX + EPSILON &&
      point.z >= bounds.minZ - EPSILON &&
      point.z <= bounds.maxZ + EPSILON
    );
  }

  private containsTerrainPoint(point: GroundPointMeters): boolean {
    return (
      Number.isFinite(point.x) && Number.isFinite(point.z) && this.pointInside(this.bounds, point)
    );
  }

  private potentiallyUnsafeFootprintCells(
    segment: Segment,
    radius: number,
    maximumGradient: number,
    maximumWadingDepthMeters: number,
  ): readonly (readonly [number, number])[] {
    const minimumX = Math.max(
      0,
      Math.floor(
        (Math.min(segment.from.x, segment.to.x) - radius - this.bounds.minX) / this.spacingX,
      ),
    );
    const maximumX = Math.min(
      this.cellsX - 1,
      Math.floor(
        (Math.max(segment.from.x, segment.to.x) + radius - this.bounds.minX) / this.spacingX,
      ),
    );
    const minimumZ = Math.max(
      0,
      Math.floor(
        (Math.min(segment.from.z, segment.to.z) - radius - this.bounds.minZ) / this.spacingZ,
      ),
    );
    const maximumZ = Math.min(
      this.cellsZ - 1,
      Math.floor(
        (Math.max(segment.from.z, segment.to.z) + radius - this.bounds.minZ) / this.spacingZ,
      ),
    );
    const result: [number, number][] = [];
    for (let zIndex = minimumZ; zIndex <= maximumZ; zIndex += 1) {
      for (let xIndex = minimumX; xIndex <= maximumX; xIndex += 1) {
        const firstTriangle = (zIndex * this.cellsX + xIndex) * 2;
        const first = this.triangles[firstTriangle];
        const second = this.triangles[firstTriangle + 1];
        // Whole-triangle maxima bound every clipped footprint subset.
        if (
          first.gradientMagnitude <= maximumGradient &&
          first.maximumEffectiveWadingDepthMeters <= maximumWadingDepthMeters &&
          second.gradientMagnitude <= maximumGradient &&
          second.maximumEffectiveWadingDepthMeters <= maximumWadingDepthMeters
        ) {
          continue;
        }
        const cellMinX = this.bounds.minX + xIndex * this.spacingX;
        const cellMinZ = this.bounds.minZ + zIndex * this.spacingZ;
        if (
          segmentIntersectsRectangle(
            segment,
            cellMinX - radius,
            cellMinX + this.spacingX + radius,
            cellMinZ - radius,
            cellMinZ + this.spacingZ + radius,
          )
        ) {
          result.push([xIndex, zIndex]);
        }
      }
    }
    return result;
  }

  private breakFractions(segment: Segment, enter: number, exit: number): number[] {
    const fractions = [enter, exit];
    const dx = segment.to.x - segment.from.x;
    const dz = segment.to.z - segment.from.z;
    const clippedFromX = interpolate(segment.from.x, segment.to.x, enter);
    const clippedToX = interpolate(segment.from.x, segment.to.x, exit);
    const clippedFromZ = interpolate(segment.from.z, segment.to.z, enter);
    const clippedToZ = interpolate(segment.from.z, segment.to.z, exit);
    if (Math.abs(dx) > EPSILON) {
      const first = Math.max(
        1,
        Math.ceil((Math.min(clippedFromX, clippedToX) - this.bounds.minX) / this.spacingX),
      );
      const last = Math.min(
        this.cellsX - 1,
        Math.floor((Math.max(clippedFromX, clippedToX) - this.bounds.minX) / this.spacingX),
      );
      for (let index = first; index <= last; index += 1) {
        const fraction = (this.bounds.minX + index * this.spacingX - segment.from.x) / dx;
        if (fraction > enter + EPSILON && fraction < exit - EPSILON) fractions.push(fraction);
      }
    }
    if (Math.abs(dz) > EPSILON) {
      const first = Math.max(
        1,
        Math.ceil((Math.min(clippedFromZ, clippedToZ) - this.bounds.minZ) / this.spacingZ),
      );
      const last = Math.min(
        this.cellsZ - 1,
        Math.floor((Math.max(clippedFromZ, clippedToZ) - this.bounds.minZ) / this.spacingZ),
      );
      for (let index = first; index <= last; index += 1) {
        const fraction = (this.bounds.minZ + index * this.spacingZ - segment.from.z) / dz;
        if (fraction > enter + EPSILON && fraction < exit - EPSILON) fractions.push(fraction);
      }
    }

    if (fractions.length !== 2 || !(exit - enter > EPSILON)) {
      sortAndDedupeFractions(fractions);
    }
    const gridFractionCount = fractions.length;
    const delta = dx / this.spacingX - dz / this.spacingZ;
    let appendedDiagonal = false;
    if (Math.abs(delta) > EPSILON) {
      for (let index = 0; index + 1 < gridFractionCount; index += 1) {
        const intervalStart = fractions[index];
        const intervalEnd = fractions[index + 1];
        if (intervalEnd - intervalStart <= EPSILON) continue;
        const midpoint = (intervalStart + intervalEnd) / 2;
        const midpointX = interpolate(segment.from.x, segment.to.x, midpoint);
        const midpointZ = interpolate(segment.from.z, segment.to.z, midpoint);
        const xIndex = Math.min(
          this.cellsX - 1,
          Math.max(0, Math.floor((midpointX - this.bounds.minX) / this.spacingX)),
        );
        const zIndex = Math.min(
          this.cellsZ - 1,
          Math.max(0, Math.floor((midpointZ - this.bounds.minZ) / this.spacingZ)),
        );
        const cellMinX = this.bounds.minX + xIndex * this.spacingX;
        const cellMinZ = this.bounds.minZ + zIndex * this.spacingZ;
        const startSide =
          (segment.from.x - cellMinX) / this.spacingX - (segment.from.z - cellMinZ) / this.spacingZ;
        const diagonal = -startSide / delta;
        if (diagonal > intervalStart + EPSILON && diagonal < intervalEnd - EPSILON) {
          fractions.push(diagonal);
          appendedDiagonal = true;
        }
      }
    }
    if (appendedDiagonal) sortAndDedupeFractions(fractions);
    return fractions;
  }

  private groundSegmentFractions(segment: Segment): number[] | undefined {
    if (!this.containsTerrainPoint(segment.from) || !this.containsTerrainPoint(segment.to))
      return undefined;
    return this.breakFractions(segment, 0, 1);
  }

  private groundPositionAt(segment: Segment, fraction: number): PositionMeters {
    const point = {
      x: interpolate(segment.from.x, segment.to.x, fraction),
      z: interpolate(segment.from.z, segment.to.z, fraction),
      y: 0,
    };
    point.y =
      this.uniformHeightMeters !== undefined && this.containsTerrainPoint(point)
        ? this.uniformHeightMeters
        : this.heightAtLocation(this.locate(point)!);
    return point;
  }

  private surfaceFractions(segment: Segment3, bounds: ArenaBoundsMeters = this.bounds): number[] {
    const clipped = clipToBounds(segment, bounds);
    if (!clipped) return [];
    if (clipped.exit - clipped.enter <= EPSILON) return [];
    return this.breakFractions(segment, clipped.enter, clipped.exit);
  }

  private clipLinearRange(
    from: number,
    to: number,
    minimum: number,
    maximum: number,
  ): ClippedInterval | undefined {
    let interval: ClippedInterval | undefined = { enter: 0, exit: 1 };
    interval = clipAxis(from, to - from, minimum, maximum, interval);
    return interval;
  }
}
