import { describe, expect, it } from 'vitest';
import type {
  ArenaBoundsMeters,
  Terrain,
  TerrainCell,
} from '../../packages/contracts/src/index.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  INFANTRY_TRAVERSAL_PROFILE,
  type TerrainTraversalProfile,
} from '../../packages/simulation/src/terrainProfiles.js';

const BOUNDS: ArenaBoundsMeters = { minX: 0, maxX: 2, minZ: 0, maxZ: 1 };
const MOUNTED_PROFILE: TerrainTraversalProfile = {
  ...INFANTRY_TRAVERSAL_PROFILE,
  radiusMeters: 0.1,
  maxWadingDepthMeters: 0.9,
};

function flatTerrain(cells: readonly TerrainCell[]): Terrain {
  return {
    cellsX: cells.length,
    cellsZ: 1,
    heightsMeters: Array.from({ length: (cells.length + 1) * 2 }, () => 0),
    cells: [...cells],
  };
}

function wetCell(
  depth: number,
  surface: TerrainCell['surface'] = 'stone',
  current?: Readonly<{ x: number; z: number }>,
): TerrainCell {
  return {
    surface,
    waterSurfaceMeters: depth,
    ...(current ? { waterCurrentMetersPerSecond: { ...current } } : {}),
  };
}

describe('L01 current-aware terrain traversal', () => {
  it('preserves exact still-water results when current is absent or explicitly zero', () => {
    const crossing = { from: { x: 0.2, z: 0.5 }, to: { x: 1.8, z: 0.5 } };
    const still = new TerrainModel(BOUNDS, flatTerrain([wetCell(0.76), wetCell(0.76)]));
    const zero = new TerrainModel(
      BOUNDS,
      flatTerrain([
        wetCell(0.76, 'stone', { x: 0, z: 0 }),
        wetCell(0.76, 'stone', { x: -0, z: 0 }),
      ]),
    );

    expect(zero.inspectSweep(crossing, MOUNTED_PROFILE)).toEqual(
      still.inspectSweep(crossing, MOUNTED_PROFILE),
    );
    expect(zero.inspectSweepTravelCost(crossing, MOUNTED_PROFILE)).toBe(
      still.inspectSweepTravelCost(crossing, MOUNTED_PROFILE),
    );
  });

  it('combines depth, current magnitude and bed footing at provisional boundaries', () => {
    const standing = { from: { x: 0.5, z: 0.5 }, to: { x: 0.5, z: 0.5 } };
    const moderate = new TerrainModel(
      BOUNDS,
      flatTerrain([
        wetCell(0.76, 'stone', { x: 0.25, z: 0 }),
        wetCell(0.33, 'mud', { x: 0.85, z: 0 }),
      ]),
    );
    const strong = new TerrainModel(
      BOUNDS,
      flatTerrain([
        wetCell(0.76, 'stone', { x: 0.85, z: 0 }),
        wetCell(0.33, 'mud', { x: 0.85, z: 0 }),
      ]),
    );

    expect(moderate.inspectSweep(standing, MOUNTED_PROFILE).traversable).toBe(true);
    expect(strong.inspectSweep(standing, MOUNTED_PROFILE).traversable).toBe(false);
    expect(
      strong.inspectSweep({ from: { x: 1.5, z: 0.5 }, to: { x: 1.5, z: 0.5 } }, MOUNTED_PROFILE)
        .traversable,
    ).toBe(true);

    const footingCurrent = { x: 0.2, z: 0 };
    const stone = new TerrainModel(
      { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      flatTerrain([wetCell(0.8, 'stone', footingCurrent)]),
    );
    const mud = new TerrainModel(
      { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      flatTerrain([wetCell(0.8, 'mud', footingCurrent)]),
    );
    expect(stone.inspectSweep(standing, MOUNTED_PROFILE).traversable).toBe(true);
    expect(mud.inspectSweep(standing, MOUNTED_PROFILE).traversable).toBe(false);
  });

  it('prices upstream travel above downstream travel and applies current only while submerged', () => {
    const flowing = new TerrainModel(
      BOUNDS,
      flatTerrain([wetCell(0.5, 'stone', { x: 1, z: 0 }), wetCell(0.5, 'stone', { x: 1, z: 0 })]),
    );
    const downstream = { from: { x: 0.2, z: 0.5 }, to: { x: 1.8, z: 0.5 } };
    const upstream = { from: downstream.to, to: downstream.from };
    const downstreamResult = flowing.inspectSweep(downstream, MOUNTED_PROFILE);
    const upstreamResult = flowing.inspectSweep(upstream, MOUNTED_PROFILE);
    expect(upstreamResult.travelCostMeters).toBeGreaterThan(downstreamResult.travelCostMeters);
    expect(upstreamResult.effortDistanceMeters).toBeGreaterThan(
      downstreamResult.effortDistanceMeters,
    );
    expect(flowing.inspectSweepTravelCost(upstream, MOUNTED_PROFILE)).toBe(
      upstreamResult.travelCostMeters,
    );

    const slopedBounds = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
    const sloped = (current: boolean) =>
      new TerrainModel(slopedBounds, {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [1, -1, 1, -1],
        cells: [wetCell(0, 'stone', current ? { x: 1, z: 0 } : undefined)],
      });
    const dry = { from: { x: 0.1, z: 0.5 }, to: { x: 0.4, z: 0.5 } };
    const shoreline = { from: { x: 0.1, z: 0.5 }, to: { x: 0.9, z: 0.5 } };
    expect(sloped(true).inspectSweep(dry, MOUNTED_PROFILE)).toEqual(
      sloped(false).inspectSweep(dry, MOUNTED_PROFILE),
    );
    expect(sloped(true).inspectSweep(shoreline, MOUNTED_PROFILE).travelCostMeters).toBeGreaterThan(
      sloped(false).inspectSweep(shoreline, MOUNTED_PROFILE).travelCostMeters,
    );
  });

  it('checks unsafe current continuously across a stationary footprint', () => {
    const model = new TerrainModel(
      BOUNDS,
      flatTerrain([
        wetCell(0.76, 'stone', { x: 0.25, z: 0 }),
        wetCell(0.76, 'stone', { x: 0.85, z: 0 }),
      ]),
    );
    const profile = { ...MOUNTED_PROFILE, radiusMeters: 0.2 };
    const clear = { from: { x: 0.79, z: 0.5 }, to: { x: 0.79, z: 0.5 } };
    const overlapping = { from: { x: 0.9, z: 0.5 }, to: { x: 0.9, z: 0.5 } };
    expect(model.inspectSweep(clear, profile).traversable).toBe(true);
    expect(model.inspectSweep(overlapping, profile).traversable).toBe(false);
    expect(model.inspectSweepTravelCost(overlapping, profile)).toBeUndefined();
  });

  it('validates, detaches and freezes authored current vectors', () => {
    const current = { x: 0.25, z: -0.5 };
    const terrain = flatTerrain([wetCell(0.5, 'stone', current), { surface: 'grass' }]);
    const model = new TerrainModel(BOUNDS, terrain);
    current.x = 2;

    expect(model.terrain.cells[0].waterCurrentMetersPerSecond).toEqual({ x: 0.25, z: -0.5 });
    expect(Object.isFrozen(model.terrain.cells[0].waterCurrentMetersPerSecond)).toBe(true);
    expect(
      () =>
        new TerrainModel(
          BOUNDS,
          flatTerrain([
            { surface: 'stone', waterCurrentMetersPerSecond: current },
            { surface: 'grass' },
          ]),
        ),
    ).toThrow(/current requires water/);
    expect(
      () =>
        new TerrainModel(
          BOUNDS,
          flatTerrain([wetCell(0.5, 'stone', { x: Number.NaN, z: 0 }), { surface: 'grass' }]),
        ),
    ).toThrow(/current requires water/);
    expect(
      () =>
        new TerrainModel(
          BOUNDS,
          flatTerrain([wetCell(0.5, 'stone', { x: 3.01, z: 0 }), { surface: 'grass' }]),
        ),
    ).toThrow(/current requires water/);
  });
});
