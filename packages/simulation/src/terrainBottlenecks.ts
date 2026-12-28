import type { GroundPointMeters } from '../../contracts/src/index.js';
import { STATIC_SAFETY_METERS } from './spatial.js';
import type { TerrainModel } from './terrain.js';
import type { TerrainTraversalProfile } from './terrainProfiles.js';
import type { NarrowGate } from './traffic.js';

const MAXIMUM_APERTURE_METERS = 4;
const EPSILON = 1e-9;

type Axis = 'x' | 'z';

interface Span {
  readonly start: number;
  readonly end: number;
}

interface Grid {
  readonly lateral: Axis;
  readonly lengthwise: Axis;
  readonly lateralCount: number;
  readonly lengthwiseCount: number;
  readonly lateralSpacing: number;
  readonly lengthwiseSpacing: number;
  point(lateralIndex: number, lengthwiseIndex: number): GroundPointMeters;
  standing(lateralIndex: number, lengthwiseIndex: number): boolean;
  transit(lateralIndex: number, fromLengthwise: number, toLengthwise: number): boolean;
}

const cache = new WeakMap<TerrainModel, Map<string, readonly NarrowGate[]>>();

function profileKey(profile: TerrainTraversalProfile, allowSingleCenter: boolean): string {
  return JSON.stringify([
    profile.radiusMeters,
    profile.maxGradient,
    profile.maxWadingDepthMeters,
    allowSingleCenter,
  ]);
}

function center(model: TerrainModel, axis: Axis, index: number): number {
  return (
    model.bounds[axis === 'x' ? 'minX' : 'minZ'] +
    (index + 0.5) * (axis === 'x' ? model.spacingX : model.spacingZ)
  );
}

function makeGrid(model: TerrainModel, profile: TerrainTraversalProfile, lateral: Axis): Grid {
  const lengthwise = lateral === 'x' ? 'z' : 'x';
  const lateralCount = lateral === 'x' ? model.cellsX : model.cellsZ;
  const lengthwiseCount = lengthwise === 'x' ? model.cellsX : model.cellsZ;
  const lateralSpacing = lateral === 'x' ? model.spacingX : model.spacingZ;
  const lengthwiseSpacing = lengthwise === 'x' ? model.spacingX : model.spacingZ;
  const standingCache = new Map<number, boolean>();
  const transitCache = new Map<number, boolean>();
  const point = (lateralIndex: number, lengthwiseIndex: number): GroundPointMeters =>
    lateral === 'x'
      ? {
          x: center(model, 'x', lateralIndex),
          z: center(model, 'z', lengthwiseIndex),
        }
      : {
          x: center(model, 'x', lengthwiseIndex),
          z: center(model, 'z', lateralIndex),
        };
  return {
    lateral,
    lengthwise,
    lateralCount,
    lengthwiseCount,
    lateralSpacing,
    lengthwiseSpacing,
    point,
    standing(lateralIndex, lengthwiseIndex) {
      const key = lengthwiseIndex * lateralCount + lateralIndex;
      let passable = standingCache.get(key);
      if (passable === undefined) {
        const position = point(lateralIndex, lengthwiseIndex);
        passable = model.inspectSweep({ from: position, to: position }, profile).traversable;
        standingCache.set(key, passable);
      }
      return passable;
    },
    transit(lateralIndex, fromLengthwise, toLengthwise) {
      const lower = Math.min(fromLengthwise, toLengthwise);
      const key = lower * lateralCount + lateralIndex;
      let passable = transitCache.get(key);
      if (passable === undefined) {
        passable = model.inspectSweep(
          {
            from: point(lateralIndex, lower),
            to: point(lateralIndex, lower + 1),
          },
          profile,
        ).traversable;
        transitCache.set(key, passable);
      }
      return passable;
    },
  };
}

function spansAt(grid: Grid, lengthwiseIndex: number): readonly Span[] {
  const spans: Span[] = [];
  let start = -1;
  for (let lateralIndex = 0; lateralIndex <= grid.lateralCount; lateralIndex += 1) {
    const passable =
      lateralIndex < grid.lateralCount && grid.standing(lateralIndex, lengthwiseIndex);
    if (passable && start < 0) start = lateralIndex;
    if (!passable && start >= 0) {
      spans.push({ start, end: lateralIndex - 1 });
      start = -1;
    }
  }
  return spans;
}

function intersects(left: Span, right: Span): boolean {
  return Math.max(left.start, right.start) <= Math.min(left.end, right.end);
}

function connected(
  grid: Grid,
  left: Span,
  leftRow: number,
  right: Span,
  rightRow: number,
): boolean {
  const start = Math.max(left.start, right.start);
  const end = Math.min(left.end, right.end);
  if (start > end) return false;
  for (let lateralIndex = start; lateralIndex <= end; lateralIndex += 1) {
    if (grid.transit(lateralIndex, leftRow, rightRow)) return true;
  }
  return false;
}

function narrowSpan(
  span: Span,
  grid: Grid,
  profile: TerrainTraversalProfile,
  allowSingleCenter: boolean,
): boolean {
  if (span.start === 0 || span.end === grid.lateralCount - 1) return false;
  const margin = profile.radiusMeters + STATIC_SAFETY_METERS;
  const aperture = (span.end - span.start) * grid.lateralSpacing + 2 * margin;
  return (
    (allowSingleCenter || aperture > 2 * margin + EPSILON) &&
    aperture <= MAXIMUM_APERTURE_METERS + EPSILON
  );
}

function connectedSpans(
  grid: Grid,
  source: Span,
  sourceRow: number,
  targetRow: number,
  spans: readonly Span[],
): readonly Span[] {
  return spans.filter(
    (candidate) =>
      intersects(source, candidate) && connected(grid, source, sourceRow, candidate, targetRow),
  );
}

function mouthIsUniqueAndBroader(
  grid: Grid,
  rows: readonly (readonly Span[])[],
  neck: Span,
  neckRow: number,
  mouthRow: number,
  outwardRow: number,
  profile: TerrainTraversalProfile,
  allowSingleCenter: boolean,
): boolean {
  if (outwardRow < 0 || outwardRow >= grid.lengthwiseCount) return false;
  const mouths = connectedSpans(grid, neck, neckRow, mouthRow, rows[mouthRow]);
  if (mouths.length !== 1) return false;
  const mouth = mouths[0];
  const containsNeck = mouth.start <= neck.start && mouth.end >= neck.end;
  const strictlyWider = mouth.start < neck.start || mouth.end > neck.end;
  if (!containsNeck || !strictlyWider) return false;
  const connectedNecks = rows[neckRow].filter(
    (span) =>
      narrowSpan(span, grid, profile, allowSingleCenter) &&
      connected(grid, span, neckRow, mouth, mouthRow),
  );
  if (connectedNecks.length !== 1) return false;
  return connectedSpans(grid, mouth, mouthRow, outwardRow, rows[outwardRow]).length === 1;
}

function orientationGates(
  model: TerrainModel,
  profile: TerrainTraversalProfile,
  lateral: Axis,
  allowSingleCenter: boolean,
): NarrowGate[] {
  const grid = makeGrid(model, profile, lateral);
  const rows = Array.from({ length: grid.lengthwiseCount }, (_, index) => spansAt(grid, index));
  const visited = new Set<string>();
  const gates: NarrowGate[] = [];

  for (let row = 0; row < grid.lengthwiseCount; row += 1) {
    for (const initial of rows[row]) {
      if (!narrowSpan(initial, grid, profile, allowSingleCenter)) continue;
      const initialKey = `${row}:${initial.start}:${initial.end}`;
      if (visited.has(initialKey)) continue;
      let firstRow = row;
      let lastRow = row;
      let common: Span = { ...initial };
      let current = initial;
      visited.add(initialKey);

      while (lastRow + 1 < grid.lengthwiseCount) {
        const candidates = rows[lastRow + 1].filter(
          (span) =>
            narrowSpan(span, grid, profile, allowSingleCenter) &&
            connected(grid, current, lastRow, span, lastRow + 1),
        );
        if (candidates.length !== 1) break;
        const next = candidates[0];
        const nextCommon = {
          start: Math.max(common.start, next.start),
          end: Math.min(common.end, next.end),
        };
        if (nextCommon.start > nextCommon.end) break;
        let fullyContinuous = true;
        for (let index = nextCommon.start; index <= nextCommon.end; index += 1) {
          if (!grid.transit(index, lastRow, lastRow + 1)) fullyContinuous = false;
        }
        if (!fullyContinuous) break;
        lastRow += 1;
        common = nextCommon;
        current = next;
        visited.add(`${lastRow}:${next.start}:${next.end}`);
      }

      while (firstRow > 0) {
        const candidates = rows[firstRow - 1].filter(
          (span) =>
            narrowSpan(span, grid, profile, allowSingleCenter) &&
            connected(grid, span, firstRow - 1, initial, firstRow),
        );
        if (candidates.length !== 1) break;
        const previous = candidates[0];
        const nextCommon = {
          start: Math.max(common.start, previous.start),
          end: Math.min(common.end, previous.end),
        };
        if (nextCommon.start > nextCommon.end) break;
        let fullyContinuous = true;
        for (let index = nextCommon.start; index <= nextCommon.end; index += 1) {
          if (!grid.transit(index, firstRow - 1, firstRow)) fullyContinuous = false;
        }
        if (!fullyContinuous) break;
        firstRow -= 1;
        common = nextCommon;
        visited.add(`${firstRow}:${previous.start}:${previous.end}`);
      }

      if (allowSingleCenter && common.start === common.end) {
        const neckRows = Array.from(
          { length: lastRow - firstRow + 1 },
          (_, offset) => firstRow + offset,
        );
        const hasLiteralSingleton = neckRows.some((neckRow) =>
          rows[neckRow].some((span) => span.start === common.start && span.end === common.end),
        );
        const continuouslyTraversable = neckRows.every(
          (neckRow, offset) =>
            rows[neckRow].some((span) => span.start <= common.start && span.end >= common.end) &&
            (offset === 0 || grid.transit(common.start, neckRow - 1, neckRow)),
        );
        if (!hasLiteralSingleton || !continuouslyTraversable) continue;
      }

      if (
        !mouthIsUniqueAndBroader(
          grid,
          rows,
          common,
          firstRow,
          firstRow - 1,
          firstRow - 2,
          profile,
          allowSingleCenter,
        ) ||
        !mouthIsUniqueAndBroader(
          grid,
          rows,
          common,
          lastRow,
          lastRow + 1,
          lastRow + 2,
          profile,
          allowSingleCenter,
        )
      )
        continue;

      const margin = profile.radiusMeters + STATIC_SAFETY_METERS;
      const lateralMin = grid.point(common.start, firstRow)[lateral] - margin;
      const lateralMax = grid.point(common.end, firstRow)[lateral] + margin;
      if (lateralMax - lateralMin > MAXIMUM_APERTURE_METERS + EPSILON) continue;
      const lengthwiseMin =
        grid.point(common.start, firstRow)[grid.lengthwise] - grid.lengthwiseSpacing / 2;
      const lengthwiseMax =
        grid.point(common.start, lastRow)[grid.lengthwise] + grid.lengthwiseSpacing / 2;
      const bounds =
        lateral === 'x'
          ? { minX: lateralMin, maxX: lateralMax, minZ: lengthwiseMin, maxZ: lengthwiseMax }
          : { minX: lengthwiseMin, maxX: lengthwiseMax, minZ: lateralMin, maxZ: lateralMax };
      gates.push({
        key: JSON.stringify([
          'terrain',
          lateral,
          lateralMin,
          lateralMax,
          lengthwiseMin,
          lengthwiseMax,
        ]),
        bounds,
        lateral,
        lengthwise: grid.lengthwise,
        lateralMin,
        lateralMax,
        lengthwiseMin,
        lengthwiseMax,
      });
    }
  }
  return gates;
}

function boundsOverlap(left: NarrowGate, right: NarrowGate): boolean {
  return !(
    left.bounds.maxX <= right.bounds.minX + EPSILON ||
    right.bounds.maxX <= left.bounds.minX + EPSILON ||
    left.bounds.maxZ <= right.bounds.minZ + EPSILON ||
    right.bounds.maxZ <= left.bounds.minZ + EPSILON
  );
}

function freezeGate(gate: NarrowGate): NarrowGate {
  return Object.freeze({ ...gate, bounds: Object.freeze({ ...gate.bounds }) });
}

/** Discover simple terrain-only necks and cache them by immutable terrain and hard limits. */
export function discoverTerrainGates(
  terrain: TerrainModel,
  profile: TerrainTraversalProfile,
  allowSingleCenter = false,
): readonly NarrowGate[] {
  let byProfile = cache.get(terrain);
  if (!byProfile) {
    byProfile = new Map();
    cache.set(terrain, byProfile);
  }
  const key = profileKey(profile, allowSingleCenter);
  const cached = byProfile.get(key);
  if (cached) return cached;

  const candidates = [
    ...orientationGates(terrain, profile, 'x', allowSingleCenter),
    ...orientationGates(terrain, profile, 'z', allowSingleCenter),
  ];
  const unambiguous = candidates.filter(
    (candidate) =>
      !candidates.some(
        (other) =>
          candidate !== other &&
          candidate.lateral !== other.lateral &&
          boundsOverlap(candidate, other),
      ),
  );
  const unique = new Map(unambiguous.map((gate) => [gate.key, gate]));
  const result = Object.freeze(
    [...unique.values()].sort((a, b) => a.key.localeCompare(b.key)).map(freezeGate),
  );
  byProfile.set(key, result);
  return result;
}
