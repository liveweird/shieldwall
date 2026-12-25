import { describe, expect, it } from 'vitest';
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
import { findNarrowGates } from '../../packages/simulation/src/traffic.js';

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
