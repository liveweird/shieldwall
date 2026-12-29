import type { GroundPointMeters } from '../../contracts/src/index.js';
import {
  supportsTerrainGateRuleset,
  TERRAIN_GATES_RULESET_ID,
  supportsShiftingTerrainGateRuleset,
} from './rulesets.js';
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

function spansAt(
  grid: Grid,
  lengthwiseIndex: number,
  lateralTransit?: (from: GroundPointMeters, to: GroundPointMeters) => boolean,
): readonly Span[] {
  const spans: Span[] = [];
  let start = -1;
  for (let lateralIndex = 0; lateralIndex <= grid.lateralCount; lateralIndex += 1) {
    const passable =
      lateralIndex < grid.lateralCount && grid.standing(lateralIndex, lengthwiseIndex);
    if (
      start >= 0 &&
      (!passable ||
        (lateralTransit &&
          !lateralTransit(
            grid.point(lateralIndex - 1, lengthwiseIndex),
            grid.point(lateralIndex, lengthwiseIndex),
          )))
    ) {
      spans.push({ start, end: lateralIndex - 1 });
      start = -1;
    }
    if (passable && start < 0) start = lateralIndex;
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

function boundsOverlap(
  left: Pick<NarrowGate, 'bounds'>,
  right: Pick<NarrowGate, 'bounds'>,
): boolean {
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

export interface ShiftingTerrainPassage {
  readonly key: string;
  /** Broad-phase bounds only. Movement must follow the checked path. */
  readonly bounds: NarrowGate['bounds'];
  readonly lengthwise: Axis;
  readonly slices: readonly NarrowGate['bounds'][];
  readonly mouthMeters: readonly [GroundPointMeters, GroundPointMeters];
  /** Increasing lengthwise order, including both checked mouth approach points. */
  readonly pathMeters: readonly GroundPointMeters[];
}

interface PassageCandidate {
  readonly passage: ShiftingTerrainPassage;
  readonly shifts: boolean;
}

const shiftingCache = new WeakMap<TerrainModel, Map<string, readonly ShiftingTerrainPassage[]>>();

function isBroader(mouth: Span, neck: Span): boolean {
  return mouth.end - mouth.start > neck.end - neck.start;
}

function indices(span: Span): number[] {
  return Array.from({ length: span.end - span.start + 1 }, (_, index) => span.start + index);
}

function orientationPassages(
  model: TerrainModel,
  profile: TerrainTraversalProfile,
  lateral: Axis,
): PassageCandidate[] {
  const grid = makeGrid(model, profile, lateral);
  const rows = Array.from({ length: grid.lengthwiseCount }, (_, index) =>
    spansAt(grid, index, (from, to) => model.inspectSweep({ from, to }, profile).traversable),
  );
  const passages: PassageCandidate[] = [];
  const sweeps = new Map<number, boolean>();

  // Only consecutive rows and coincident or neighboring columns are in scope.
  function passable(from: number, row: number, to: number): boolean {
    if (from === to) return grid.transit(from, row, row + 1);
    const key = (row * grid.lateralCount + from) * 3 + to - from + 1;
    let traversable = sweeps.get(key);
    if (traversable === undefined) {
      traversable = model.inspectSweep(
        { from: grid.point(from, row), to: grid.point(to, row + 1) },
        profile,
      ).traversable;
      sweeps.set(key, traversable);
    }
    return traversable;
  }

  function neighbors(span: Span, row: number, step: -1 | 1): Span[] {
    return (rows[row + step] ?? []).filter((other) =>
      indices(span).some((from) => {
        const toMin = Math.max(other.start, from - 1);
        const toMax = Math.min(other.end, from + 1);
        for (let to = toMin; to <= toMax; to += 1) {
          if (step === 1 ? passable(from, row, to) : passable(to, row - 1, from)) return true;
        }
        return false;
      }),
    );
  }

  const narrow = (span: Span) => narrowSpan(span, grid, profile, true);
  const opensOutward = (mouth: Span, row: number, step: -1 | 1) => {
    const outward = neighbors(mouth, row, step);
    return outward.length === 1 && !narrow(outward[0]);
  };

  for (let first = 2; first < rows.length - 2; first += 1) {
    for (const neck of rows[first].filter(narrow)) {
      const entrances = neighbors(neck, first, -1);
      const entry = entrances[0];
      if (
        entrances.length !== 1 ||
        narrow(entry) ||
        !isBroader(entry, neck) ||
        neighbors(entry, first - 1, 1).length !== 1 ||
        !opensOutward(entry, first - 1, -1)
      )
        continue;

      const chain = [entry, neck];
      let row = first;
      for (; row + 2 < rows.length; row += 1) {
        const nextSpans = neighbors(chain[chain.length - 1], row, 1);
        const next = nextSpans[0];
        if (nextSpans.length !== 1 || neighbors(next, row + 1, -1).length !== 1) break;
        chain.push(next);
        if (!narrow(next)) {
          if (isBroader(next, chain[chain.length - 2]) && opensOutward(next, row + 1, 1)) {
            const passage = checkedPassage(grid, profile, chain, first - 1, passable);
            if (passage) passages.push(passage);
          }
          break;
        }
      }
    }
  }
  return passages;
}

function checkedPassage(
  grid: Grid,
  profile: TerrainTraversalProfile,
  chain: readonly Span[],
  first: number,
  passable: (from: number, row: number, to: number) => boolean,
): PassageCandidate | undefined {
  const neck = chain.slice(1, -1);
  const lateralStart = Math.min(...neck.map(({ start }) => start));
  const lateralEnd = Math.max(...neck.map(({ end }) => end));
  const commonStart = Math.max(...neck.map(({ start }) => start));
  const commonEnd = Math.min(...neck.map(({ end }) => end));
  const margin = profile.radiusMeters + STATIC_SAFETY_METERS;
  const lateralMin = grid.point(lateralStart, first + 1)[grid.lateral] - margin;
  const lateralMax = grid.point(lateralEnd, first + 1)[grid.lateral] + margin;
  const lengthwiseMin =
    grid.point(lateralStart, first + 1)[grid.lengthwise] - grid.lengthwiseSpacing / 2;
  const lengthwiseMax =
    grid.point(lateralEnd, first + neck.length)[grid.lengthwise] + grid.lengthwiseSpacing / 2;
  const bounds =
    grid.lateral === 'x'
      ? { minX: lateralMin, maxX: lateralMax, minZ: lengthwiseMin, maxZ: lengthwiseMax }
      : { minX: lengthwiseMin, maxX: lengthwiseMax, minZ: lateralMin, maxZ: lateralMax };

  // Work backwards from the far mouth, retaining only steps with a complete continuation.
  const exit = chain[chain.length - 1];
  const links: Map<number, number>[] = [];
  let reachable = new Set(indices(exit));
  for (let offset = chain.length - 2; offset >= 0; offset -= 1) {
    const next = new Map<number, number>();
    const nextCenter = (chain[offset + 1].start + chain[offset + 1].end) / 2;
    for (const from of indices(chain[offset])) {
      const choices = [from - 1, from, from + 1].sort(
        (left, right) => Math.abs(left - nextCenter) - Math.abs(right - nextCenter) || left - right,
      );
      const to = choices.find(
        (candidate) => reachable.has(candidate) && passable(from, first + offset, candidate),
      );
      if (to !== undefined) next.set(from, to);
    }
    links[offset] = next;
    reachable = new Set(next.keys());
  }
  const entryCenter = (chain[1].start + chain[1].end) / 2;
  const entry = [...reachable].sort(
    (left, right) => Math.abs(left - entryCenter) - Math.abs(right - entryCenter) || left - right,
  )[0];
  if (entry === undefined) return undefined;
  const slices = neck.map((span, index) => {
    const row = first + index + 1;
    const min = grid.point(span.start, row);
    const max = grid.point(span.end, row);
    const halfRow = grid.lengthwiseSpacing / 2;
    return Object.freeze(
      grid.lateral === 'x'
        ? {
            minX: min.x - margin,
            maxX: max.x + margin,
            minZ: min.z - halfRow,
            maxZ: max.z + halfRow,
          }
        : {
            minX: min.x - halfRow,
            maxX: max.x + halfRow,
            minZ: min.z - margin,
            maxZ: max.z + margin,
          },
    );
  });
  const path = [Object.freeze(grid.point(entry, first))];
  let column = entry;
  for (const [offset, link] of links.entries()) {
    column = link.get(column)!;
    path.push(Object.freeze(grid.point(column, first + offset + 1)));
  }
  return {
    shifts: commonStart > commonEnd,
    passage: Object.freeze({
      key: JSON.stringify(['terrain-passage', grid.lengthwise, path]),
      bounds: Object.freeze(bounds),
      lengthwise: grid.lengthwise,
      slices: Object.freeze(slices),
      mouthMeters: Object.freeze([path[0], path[path.length - 1]] as const),
      pathMeters: Object.freeze(path),
    }),
  };
}

/** Explicit opt-in for curved, single through necks. The rectangular API stays independent. */
export function discoverShiftingTerrainPassages(
  terrain: TerrainModel,
  profile: TerrainTraversalProfile,
): readonly ShiftingTerrainPassage[] {
  let byProfile = shiftingCache.get(terrain);
  if (!byProfile) {
    byProfile = new Map();
    shiftingCache.set(terrain, byProfile);
  }
  const key = profileKey(profile, true);
  const cached = byProfile.get(key);
  if (cached) return cached;
  const candidates = [
    ...orientationPassages(terrain, profile, 'x'),
    ...orientationPassages(terrain, profile, 'z'),
  ];
  const result = Object.freeze(
    candidates
      .filter(
        ({ passage, shifts }) =>
          shifts &&
          !candidates.some(
            ({ passage: other }) =>
              passage.lengthwise !== other.lengthwise && boundsOverlap(passage, other),
          ),
      )
      .map(({ passage }) => passage)
      .sort((left, right) => left.key.localeCompare(right.key)),
  );
  byProfile.set(key, result);
  return result;
}

/** Policy shared by authority and faction-observation route planners. */
export function terrainGatesForRuleset(
  terrain: TerrainModel,
  profile: TerrainTraversalProfile,
  rulesetId: string | undefined,
): readonly NarrowGate[] {
  if (!supportsTerrainGateRuleset(rulesetId)) return [];
  const rectangular = discoverTerrainGates(
    terrain,
    profile,
    rulesetId !== TERRAIN_GATES_RULESET_ID,
  );
  if (!supportsShiftingTerrainGateRuleset(rulesetId)) return rectangular;
  const shifting = discoverShiftingTerrainPassages(terrain, profile);
  return [
    ...rectangular,
    ...shifting.map((passage): NarrowGate => {
      const { bounds, key, lengthwise } = passage;
      const lateral = lengthwise === 'z' ? 'x' : 'z';
      return {
        key,
        bounds,
        lateral,
        lengthwise,
        lateralMin: lateral === 'x' ? bounds.minX : bounds.minZ,
        lateralMax: lateral === 'x' ? bounds.maxX : bounds.maxZ,
        lengthwiseMin: lengthwise === 'x' ? bounds.minX : bounds.minZ,
        lengthwiseMax: lengthwise === 'x' ? bounds.maxX : bounds.maxZ,
        passage,
      };
    }),
  ];
}
