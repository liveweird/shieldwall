import { describe, expect, it, vi } from 'vitest';
import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
  Terrain,
  TerrainCell,
} from '../../packages/contracts/src/index.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { findNarrowGates, type NarrowGate } from '../../packages/simulation/src/traffic.js';

const SINGLE = [{ x: 0, z: 0 }];

function grid(
  bounds: ArenaBoundsMeters,
  height: (x: number, z: number) => number,
  cell: (x: number, z: number) => TerrainCell,
): TerrainModel {
  const cellsX = bounds.maxX - bounds.minX;
  const cellsZ = bounds.maxZ - bounds.minZ;
  const terrain: Terrain = { cellsX, cellsZ, heightsMeters: [], cells: [] };
  for (let z = bounds.minZ; z <= bounds.maxZ; z += 1) {
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      terrain.heightsMeters.push(height(x, z));
      if (x < bounds.maxX && z < bounds.maxZ) terrain.cells.push(cell(x + 0.5, z + 0.5));
    }
  }
  return new TerrainModel(bounds, terrain);
}

function fordModel(ford: boolean) {
  return grid(
    { minX: -9, maxX: 9, minZ: -8, maxZ: 8 },
    (x, z) => {
      const shallow = ford ? Math.max(0, Math.min(1, (4 - Math.abs(x)) / 2)) : 0;
      const channel = Math.max(0, Math.min(1, (3 - Math.abs(z)) / 2));
      return channel * (-1.1 + 0.72 * shallow);
    },
    (_, z) =>
      Math.abs(z) < 3 ? { surface: 'grass', waterSurfaceMeters: 0 } : { surface: 'grass' },
  );
}

function routeCost(
  model: TerrainModel,
  start: GroundPointMeters,
  route: readonly GroundPointMeters[],
) {
  return route.reduce(
    (total, to, index) =>
      total +
      model.inspectSweep(
        {
          from: index === 0 ? start : route[index - 1],
          to,
        },
        INFANTRY_TRAVERSAL_PROFILE,
      ).travelCostMeters,
    0,
  );
}

describe('S18 weighted terrain routes', () => {
  it('detours around a passable mud band when the longer dry path is quicker', () => {
    const model = grid(
      { minX: 0, maxX: 16, minZ: 0, maxZ: 12 },
      () => 0,
      (x, z) => ({ surface: x > 3 && x < 13 && z > 5 && z < 7 ? 'mud' : 'grass' }),
    );
    const navigation = new TerrainNavigation(model, []);
    const start = { x: 1, z: 6 };
    const destination = { x: 15, z: 6 };
    const route = navigation.route(start, destination, SINGLE)!;
    expect(route.at(-1)).toEqual(destination);
    expect(route.some(({ z }) => z < 5 || z > 7)).toBe(true);
    expect(routeCost(model, start, route)).toBeLessThan(routeCost(model, start, [destination]));
    expect(navigation.route(start, destination, SINGLE)).toEqual(route);
    expect(navigation.diagnostics().cachedEdgeHits).toBeGreaterThan(0);
  });

  it('keeps a cheaper passable direct route over a checked shifting detour', () => {
    const bounds = { minX: 0, maxX: 12, minZ: 0, maxZ: 12 };
    const model = grid(
      bounds,
      () => 0,
      () => ({ surface: 'stone' }),
    );
    const start = { x: 2.5, z: 1.5 };
    const destination = { x: 2.5, z: 10.5 };
    const mouths = [
      { x: 7.5, z: 3.5 },
      { x: 8.5, z: 8.5 },
    ] as const;
    const spine = [mouths[0], { x: 8, z: 6 }, mouths[1]];
    const gate: NarrowGate = {
      key: 'detour',
      bounds,
      lateral: 'x',
      lengthwise: 'z',
      lateralMin: 7,
      lateralMax: 9,
      lengthwiseMin: 3.5,
      lengthwiseMax: 8.5,
      passage: {
        key: 'detour',
        bounds,
        lengthwise: 'z',
        slices: [bounds],
        mouthMeters: mouths,
        pathMeters: spine,
      },
    };
    const navigation = new TerrainNavigation(model, [], INFANTRY_TRAVERSAL_PROFILE, [gate]);
    expect(routeCost(model, start, [destination])).toBeGreaterThan(9);
    expect(routeCost(model, start, [destination])).toBeLessThan(
      routeCost(model, start, [...spine, destination]),
    );
    expect(navigation.route(start, destination, SINGLE)).toEqual([destination]);
  });

  it('retains a recently used formation footprint as a cold footprint is evicted', () => {
    const model = grid(
      { minX: 0, maxX: 16, minZ: 0, maxZ: 12 },
      () => 0,
      (x, z) => ({ surface: x > 3 && x < 13 && z > 5 && z < 7 ? 'mud' : 'grass' }),
    );
    const navigation = new TerrainNavigation(model, []);
    const start = { x: 1, z: 6 };
    const destination = { x: 15, z: 6 };
    const route = navigation.route(start, destination, SINGLE);
    const coldHits = navigation.diagnostics().cachedEdgeHits;
    for (let index = 1; index <= 11; index += 1) {
      navigation.route(start, destination, [{ x: index * 0.01, z: 0 }]);
    }
    navigation.route(start, destination, SINGLE);
    navigation.route(start, destination, [{ x: 0.12, z: 0 }]);

    const before = navigation.diagnostics().cachedEdgeHits;
    expect(navigation.route(start, destination, SINGLE)).toEqual(route);
    expect(navigation.diagnostics().cachedEdgeHits - before).toBeGreaterThan(coldHits);
  });

  it('takes a formation footprint through the only shallow ford and rejects its deep endpoints', () => {
    const model = fordModel(true);
    const navigation = new TerrainNavigation(model, []);
    const start = { x: -6, z: 6 };
    const destination = { x: -6, z: -6 };
    const offsets = [
      { x: -0.75, z: 0 },
      { x: 0.75, z: 0 },
    ];
    expect(navigation.sweepIsClear({ from: start, to: destination })).toBe(false);
    expect(navigation.route(start, { x: -6, z: 0 }, offsets)).toBeUndefined();
    const route = navigation.route(start, destination, offsets)!;
    expect(route.at(-1)).toEqual(destination);
    expect(route.some(({ x }) => Math.abs(x) < 2)).toBe(true);
    for (const [index, to] of route.entries()) {
      const from = index === 0 ? start : route[index - 1];
      for (const offset of offsets) {
        expect(
          model.inspectSweep(
            {
              from: { x: from.x + offset.x, z: from.z + offset.z },
              to: { x: to.x + offset.x, z: to.z + offset.z },
            },
            INFANTRY_TRAVERSAL_PROFILE,
          ).traversable,
        ).toBe(true);
      }
    }
  });

  it('keeps a pruned member prefix out of the exact cache needed by a later route', () => {
    const model = grid(
      { minX: 0, maxX: 8, minZ: 0, maxZ: 8 },
      () => 0,
      () => ({ surface: 'grass' }),
    );
    const s1 = { x: 2.25, z: 2.75 };
    const s2 = { x: 3.25, z: 3.5 };
    const c = { x: 4.5, z: 2.5 };
    const a = { x: 3.5, z: 3.5 };
    const b = { x: 4.5, z: 3.5 };
    const destination = { x: 5.25, z: 3.5 };
    const offsets = [
      { x: 0, z: 0 },
      { x: 0.25, z: 0 },
    ];
    const exactEdges = [
      { from: s1, to: c, cost: 3 },
      { from: s1, to: a, cost: 3.5 },
      { from: c, to: b, cost: 2 },
      { from: s2, to: a, cost: 1 },
      { from: b, to: destination, cost: 1 },
    ];
    const samePoint = (left: GroundPointMeters, right: GroundPointMeters) =>
      left.x === right.x && left.z === right.z;
    const shifted = (point: GroundPointMeters, offset: GroundPointMeters) => ({
      x: point.x + offset.x,
      z: point.z + offset.z,
    });
    const impassable = undefined;
    vi.spyOn(model, 'inspectSweepTravelCost').mockImplementation(({ from, to }) => {
      if (samePoint(from, to)) return 0;
      if (samePoint(from, a) && samePoint(to, b)) return 1.5;
      if (samePoint(from, shifted(a, offsets[1])) && samePoint(to, shifted(b, offsets[1]))) {
        return impassable;
      }
      for (const edge of exactEdges) {
        for (const offset of offsets) {
          if (
            samePoint(from, shifted(edge.from, offset)) &&
            samePoint(to, shifted(edge.to, offset))
          ) {
            return edge.cost;
          }
        }
      }
      return impassable;
    });

    const navigation = new TerrainNavigation(model, []);
    // C gives B an incumbent of 5; A then reaches its first member at the exact 3.5 + 1.5 tie.
    expect(navigation.route(s1, destination, offsets)).toEqual([c, b, destination]);
    expect(navigation.route(s2, destination, offsets)).toBeUndefined();
  });

  it('leaves disconnected banks blocked for infantry but permits a stronger traversal profile', () => {
    const model = fordModel(false);
    const start = { x: 0, z: 6 };
    const destination = { x: 0, z: -6 };
    const infantry = new TerrainNavigation(model, []);
    const deeper = new TerrainNavigation(model, [], {
      ...INFANTRY_TRAVERSAL_PROFILE,
      maxWadingDepthMeters: 1.2,
    });
    expect(infantry.route(start, destination, SINGLE)).toBeUndefined();
    expect(deeper.sweepIsClear({ from: start, to: destination })).toBe(true);
    expect(deeper.route(start, destination, SINGLE)?.at(-1)).toEqual(destination);
  });
});

describe('S18a off-lattice narrow gate connectors', () => {
  const bounds = { minX: -16, maxX: 16, minZ: -8, maxZ: 8 };
  const terrain: Terrain = {
    cellsX: 16,
    cellsZ: 16,
    heightsMeters: Array.from({ length: 17 * 17 }, () => 0),
    cells: Array.from({ length: 16 * 16 }, () => ({ surface: 'grass' as const })),
  };
  const obstacles: ArenaObstacle[] = [
    {
      obstacleId: 'west-wall',
      boundsMeters: { minX: -16, maxX: -0.9, minZ: -0.8, maxZ: 0.8 },
      heightMeters: 1,
    },
    {
      obstacleId: 'east-wall',
      boundsMeters: { minX: 0.9, maxX: 16, minZ: -0.8, maxZ: 0.8 },
      heightMeters: 1,
    },
  ];
  const start = { x: 4, z: -6 };
  const destination = { x: -2, z: 6 };

  it('routes through an inset gate mouth that the lattice does not sample', () => {
    const model = new TerrainModel(bounds, terrain);
    const gates = findNarrowGates(obstacles);
    expect(
      new TerrainNavigation(model, obstacles).route(start, destination, SINGLE),
    ).toBeUndefined();

    const route = new TerrainNavigation(model, obstacles, INFANTRY_TRAVERSAL_PROFILE, gates).route(
      start,
      destination,
      SINGLE,
    );
    expect(route?.at(-1)).toEqual(destination);
    expect(route?.some(({ x, z }) => Math.abs(x) < 0.01 && Math.abs(z) < 1.3)).toBe(true);
  });

  it('keeps an over-wide footprint impassable and preserves empty-gate identity', () => {
    const model = new TerrainModel(bounds, terrain);
    const gates = findNarrowGates(obstacles);
    const wide = [
      { x: -0.6, z: 0 },
      { x: 0.6, z: 0 },
    ];
    expect(
      new TerrainNavigation(model, obstacles, INFANTRY_TRAVERSAL_PROFILE, gates).route(
        start,
        destination,
        wide,
      ),
    ).toBeUndefined();
    expect(
      new TerrainNavigation(model, []).route({ x: -7, z: -3 }, { x: 7, z: 4 }, SINGLE),
    ).toEqual(
      new TerrainNavigation(model, [], INFANTRY_TRAVERSAL_PROFILE, []).route(
        { x: -7, z: -3 },
        { x: 7, z: 4 },
        SINGLE,
      ),
    );
  });
});
