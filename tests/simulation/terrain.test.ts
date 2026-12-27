import { describe, expect, it, vi } from 'vitest';
import type { ArenaBoundsMeters, Terrain } from '../../packages/contracts/src/index.js';
import { createStructureScenario } from '../../packages/simulation/src/structureScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  INFANTRY_TRAVERSAL_PROFILE,
  type TerrainTraversalProfile,
} from '../../packages/simulation/src/terrainProfiles.js';
import { createFordScenario } from '../../packages/simulation/src/terrainScenario.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';

const bounds: ArenaBoundsMeters = { minX: 0, maxX: 2, minZ: 0, maxZ: 2 };

function terrain(
  heightsMeters: number[],
  cells: Terrain['cells'] = [
    { surface: 'grass' },
    { surface: 'grass' },
    { surface: 'grass' },
    { surface: 'grass' },
  ],
): Terrain {
  return { cellsX: 2, cellsZ: 2, heightsMeters, cells };
}

const flat = () => terrain([0, 0, 0, 0, 0, 0, 0, 0, 0]);

type TerrainFootprintProbe = {
  potentiallyUnsafeFootprintCells: (
    segment: Parameters<TerrainModel['inspectSweep']>[0],
    radius: number,
    maximumGradient: number,
    maximumWadingDepthMeters: number,
  ) => readonly (readonly [number, number])[];
};

function spyOnFootprintCells(model: TerrainModel) {
  return vi.spyOn(model as unknown as TerrainFootprintProbe, 'potentiallyUnsafeFootprintCells');
}

describe('S18 authoritative terrain kernel', () => {
  it('validates exact row-major lengths, finite bounded values and minimum spacing', () => {
    const model = new TerrainModel(bounds, flat());
    expect(model.bounds).toEqual(bounds);
    expect([model.cellsX, model.cellsZ, model.spacingX, model.spacingZ]).toEqual([2, 2, 1, 1]);
    expect(() => new TerrainModel(bounds, { ...flat(), heightsMeters: [0, 0] })).toThrow(
      /height nodes/,
    );
    expect(() => new TerrainModel(bounds, { ...flat(), cells: [] })).toThrow(/cells/);
    expect(
      () => new TerrainModel(bounds, { ...flat(), heightsMeters: [0, 0, 0, 0, NaN, 0, 0, 0, 0] }),
    ).toThrow(/height/);
    expect(
      () =>
        new TerrainModel(bounds, {
          ...flat(),
          cells: [{ surface: 'grass', waterSurfaceMeters: Infinity }, ...flat().cells.slice(1)],
        }),
    ).toThrow(/water/);
    expect(
      () =>
        new TerrainModel(
          { minX: 0, maxX: 0.49, minZ: 0, maxZ: 2 },
          {
            cellsX: 1,
            cellsZ: 2,
            heightsMeters: [0, 0, 0, 0, 0, 0],
            cells: flat().cells.slice(0, 2),
          },
        ),
    ).toThrow(/spacing/);
  });

  it('samples inclusive boundaries and the fixed min-to-max diagonal', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [0, 2, 4, 8],
        cells: [{ surface: 'stone' }],
      },
    );
    expect(model.sample({ x: 0.75, z: 0.25 })).toMatchObject({
      heightMeters: 3,
      gradientX: 2,
      gradientZ: 6,
      surface: 'stone',
    });
    expect(model.sample({ x: 0.25, z: 0.75 })).toMatchObject({
      heightMeters: 4,
      gradientX: 4,
      gradientZ: 4,
    });
    expect(model.sample({ x: 1, z: 1 })?.heightMeters).toBe(8);
    expect(model.sample({ x: 1.0001, z: 1 })).toBeUndefined();
    expect(model.cellCorners(0, 0)).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 2, z: 0 },
      { x: 0, y: 4, z: 1 },
      { x: 1, y: 8, z: 1 },
    ]);
  });

  it('reuses exact triangle coefficients for sampling and split-point heights', () => {
    const heightsMeters = [0.1, 1.3, -0.7, 0.2];
    const model = new TerrainModel(
      { minX: 0, maxX: 5, minZ: 0, maxZ: 2 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters,
        cells: [{ surface: 'earth', waterSurfaceMeters: 0.4, vegetation: 'scrub' }],
      },
    );
    const lower = { x: 3.75, z: 0.5 };
    const upper = { x: 1.25, z: 1.5 };
    const lowerU = lower.x / 5;
    const lowerV = lower.z / 2;
    const upperU = upper.x / 5;
    const upperV = upper.z / 2;
    const lowerHeight =
      heightsMeters[0] +
      lowerU * (heightsMeters[1] - heightsMeters[0]) +
      lowerV * (heightsMeters[3] - heightsMeters[1]);
    const upperHeight =
      heightsMeters[0] +
      upperU * (heightsMeters[3] - heightsMeters[2]) +
      upperV * (heightsMeters[2] - heightsMeters[0]);

    expect(model.sample(lower)).toEqual({
      heightMeters: lowerHeight,
      surface: 'earth',
      waterSurfaceMeters: 0.4,
      waterDepthMeters: Math.max(0, 0.4 - lowerHeight),
      gradientX: (heightsMeters[1] - heightsMeters[0]) / 5,
      gradientZ: (heightsMeters[3] - heightsMeters[1]) / 2,
      vegetation: 'scrub',
    });
    expect(model.sample(upper)).toEqual({
      heightMeters: upperHeight,
      surface: 'earth',
      waterSurfaceMeters: 0.4,
      waterDepthMeters: Math.max(0, 0.4 - upperHeight),
      gradientX: (heightsMeters[3] - heightsMeters[2]) / 5,
      gradientZ: (heightsMeters[2] - heightsMeters[0]) / 2,
      vegetation: 'scrub',
    });

    const diagonalU = 0.5;
    const diagonalV = diagonalU + 0.5e-9;
    const diagonalPoint = { x: diagonalU * 5, z: diagonalV * 2 };
    expect(model.sample(diagonalPoint)?.heightMeters).toBe(
      heightsMeters[0] +
        diagonalU * (heightsMeters[1] - heightsMeters[0]) +
        diagonalV * (heightsMeters[3] - heightsMeters[1]),
    );

    const sample = vi.spyOn(model, 'sample');
    expect(model.splitGroundSegment({ from: lower, to: upper })).toEqual([
      { ...lower, y: lowerHeight },
      {
        x: 2.5,
        y:
          heightsMeters[0] +
          0.5 * (heightsMeters[1] - heightsMeters[0]) +
          0.5 * (heightsMeters[3] - heightsMeters[1]),
        z: 1,
      },
      { ...upper, y: upperHeight },
    ]);
    expect(sample).not.toHaveBeenCalled();

    model.inspectSweep({ from: lower, to: upper }, INFANTRY_TRAVERSAL_PROFILE);
    expect(sample).not.toHaveBeenCalled();
  });

  it('preserves computed positive-zero heights for uniformly negative-zero terrain', () => {
    const model = new TerrainModel(bounds, terrain(Array(9).fill(-0)));

    const points = model.splitGroundSegment({
      from: { x: 0.25, z: 0.25 },
      to: { x: 1.75, z: 1.75 },
    });

    expect(points.every(({ y }) => Object.is(y, 0))).toBe(true);
  });

  it('skips above-ground tiles without missing the exact first contact at a tile seam', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 16, minZ: 0, maxZ: 1 },
      {
        cellsX: 16,
        cellsZ: 1,
        heightsMeters: Array.from({ length: 34 }, (_, index) => (index % 17 === 8 ? 2 : 0)),
        cells: Array.from({ length: 16 }, () => ({ surface: 'grass' })),
      },
    );
    expect(
      model.firstGroundContact({ from: { x: 1, y: 1, z: 0.5 }, to: { x: 6, y: 1, z: 0.5 } }),
    ).toBeUndefined();
    expect(
      model.firstGroundContact({ from: { x: 1, y: 1, z: 0.5 }, to: { x: 15, y: 1, z: 0.5 } })
        ?.position,
    ).toEqual({ x: 7.5, y: 1, z: 0.5 });
    expect(
      model.firstGroundContact({ from: { x: 8, y: 3, z: 0.5 }, to: { x: 8, y: 1, z: 0.5 } }),
    ).toEqual({ distanceFraction: 0.5, position: { x: 8, y: 2, z: 0.5 } });
  });

  it('derives wet-only depth across a valid sloped shoreline', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [1, -1, 1, -1],
        cells: [{ surface: 'earth', waterSurfaceMeters: 0 }],
      },
    );
    expect(model.sample({ x: 0.25, z: 0.5 })).toMatchObject({ waterDepthMeters: 0 });
    expect(model.sample({ x: 0.75, z: 0.5 })).toMatchObject({ waterDepthMeters: 0.5 });
  });

  it('applies shallow-water costs and capability-dependent deep-water limits', () => {
    const wet = flat();
    wet.cells = wet.cells.map((cell) => ({ ...cell, waterSurfaceMeters: 0.8 }));
    const model = new TerrainModel(bounds, wet);
    const crossing = { from: { x: 0.5, z: 1 }, to: { x: 1.5, z: 1 } };
    const infantry = model.inspectSweep(crossing, INFANTRY_TRAVERSAL_PROFILE);
    expect(infantry.traversable).toBe(false);
    expect(infantry.speedFactor).toBeLessThan(1);
    expect(infantry.effortDistanceMeters).toBeGreaterThan(infantry.groundDistanceMeters);
    const deepWader: TerrainTraversalProfile = {
      ...INFANTRY_TRAVERSAL_PROFILE,
      maxWadingDepthMeters: 1,
    };
    expect(model.inspectSweep(crossing, deepWader).traversable).toBe(true);
  });

  it('keeps scalar travel costs differential with detailed sweep inspection', () => {
    const crossing = { from: { x: 0.4, z: 1 }, to: { x: 1.6, z: 1 } };
    const traversable = new TerrainModel(
      bounds,
      terrain(
        [0, 0, 0.4, 0, 0, 0.4, 0, 0, 0.4],
        [
          { surface: 'earth' },
          { surface: 'earth', waterSurfaceMeters: 0.2 },
          { surface: 'earth' },
          { surface: 'earth', waterSurfaceMeters: 0.2 },
        ],
      ),
    );
    const steep = new TerrainModel(bounds, terrain([0, 1, 2, 0, 1, 2, 0, 1, 2]));
    const deep = new TerrainModel(bounds, {
      ...flat(),
      cells: flat().cells.map((cell) => ({ ...cell, waterSurfaceMeters: 0.8 })),
    });
    const cases = [
      {
        model: traversable,
        segment: crossing,
        wetness: 0,
        expectedTraversable: true,
      },
      {
        model: traversable,
        segment: crossing,
        wetness: 0.75,
        expectedTraversable: true,
      },
      {
        model: traversable,
        segment: { from: { x: 1, z: 1 }, to: { x: 1, z: 1 } },
        wetness: 0.5,
        expectedTraversable: true,
      },
      {
        model: steep,
        segment: { from: { x: 0.4, z: 1 }, to: { x: 1.6, z: 1 } },
        wetness: 0,
        expectedTraversable: false,
      },
      {
        model: deep,
        segment: { from: { x: 0.4, z: 1 }, to: { x: 1.6, z: 1 } },
        wetness: 0.5,
        expectedTraversable: false,
      },
      {
        model: traversable,
        segment: { from: { x: 0.1, z: 1 }, to: { x: 1, z: 1 } },
        wetness: 0,
        expectedTraversable: false,
      },
    ] as const;

    for (const { model, segment, wetness, expectedTraversable } of cases) {
      const detailed = model.inspectSweep(segment, INFANTRY_TRAVERSAL_PROFILE, wetness);
      const scalar = model.inspectSweepTravelCost(segment, INFANTRY_TRAVERSAL_PROFILE, wetness);
      expect(detailed.traversable).toBe(expectedTraversable);
      expect(scalar).toBe(detailed.traversable ? detailed.travelCostMeters : undefined);
    }
    expect(
      traversable.inspectSweepTravelCost(crossing, INFANTRY_TRAVERSAL_PROFILE, 0.75)!,
    ).toBeGreaterThan(traversable.inspectSweepTravelCost(crossing, INFANTRY_TRAVERSAL_PROFILE)!);

    const tinySpeedProfile: TerrainTraversalProfile = {
      ...INFANTRY_TRAVERSAL_PROFILE,
      surfaceSpeedFactors: {
        ...INFANTRY_TRAVERSAL_PROFILE.surfaceSpeedFactors,
        grass: Number.MIN_VALUE,
      },
    };
    const tinySpeedSweep = { from: { x: 0.4, z: 0.5 }, to: { x: 1.6, z: 0.5 } };
    const tinySpeedModel = new TerrainModel(bounds, flat());
    expect(tinySpeedModel.inspectSweep(tinySpeedSweep, tinySpeedProfile)).toMatchObject({
      traversable: true,
      travelCostMeters: Number.POSITIVE_INFINITY,
    });
    expect(tinySpeedModel.inspectSweepTravelCost(tinySpeedSweep, tinySpeedProfile)).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it('checks the continuous square footprint against a narrow deep strip', () => {
    const cells: Terrain['cells'] = [
      { surface: 'earth', waterSurfaceMeters: 1 },
      { surface: 'earth' },
      { surface: 'earth', waterSurfaceMeters: 1 },
    ];
    const model = new TerrainModel(
      { minX: 0, maxX: 3, minZ: 0, maxZ: 1 },
      { cellsX: 3, cellsZ: 1, heightsMeters: Array(8).fill(0), cells },
    );
    const sweep = { from: { x: 1.5, z: 0.4 }, to: { x: 1.5, z: 0.6 } };
    expect(model.inspectSweep(sweep, INFANTRY_TRAVERSAL_PROFILE).traversable).toBe(true);
    expect(
      model.inspectSweep(
        { from: { x: 1 + CHARACTER_RADIUS_METERS / 2, z: 0.4 }, to: { x: 1.5, z: 0.6 } },
        INFANTRY_TRAVERSAL_PROFILE,
      ).traversable,
    ).toBe(false);
  });

  it('clips depth checks to the swept footprint inside a partly deep cell', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 4, minZ: 0, maxZ: 4 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [0.4, 0.4, 0.4, -1.6],
        cells: [{ surface: 'earth', waterSurfaceMeters: 0.5 }],
      },
    );
    const shallowCorner = model.inspectSweep(
      { from: { x: 0.4, z: 0.4 }, to: { x: 0.6, z: 0.6 } },
      INFANTRY_TRAVERSAL_PROFILE,
    );
    const deepCorner = model.inspectSweep(
      { from: { x: 3.4, z: 3.4 }, to: { x: 3.6, z: 3.6 } },
      INFANTRY_TRAVERSAL_PROFILE,
    );
    expect(shallowCorner.traversable).toBe(true);
    expect(deepCorner.traversable).toBe(false);
  });

  it('clips grade checks to the fixed terrain triangle touched by the footprint', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 10, minZ: 0, maxZ: 10 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [0, 0, 8, 0],
        cells: [{ surface: 'grass' }],
      },
    );
    expect(
      model.inspectSweep({ from: { x: 7, z: 1 }, to: { x: 7, z: 3 } }, INFANTRY_TRAVERSAL_PROFILE)
        .traversable,
    ).toBe(true);
    expect(
      model.inspectSweep({ from: { x: 2, z: 7 }, to: { x: 3, z: 7 } }, INFANTRY_TRAVERSAL_PROFILE)
        .traversable,
    ).toBe(false);
  });

  it('uses directional slope coefficients without granting a downhill speed boost', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 2, minZ: 0, maxZ: 1 },
      {
        cellsX: 2,
        cellsZ: 1,
        heightsMeters: [0, 0.5, 1, 0, 0.5, 1],
        cells: [{ surface: 'grass' }, { surface: 'grass' }],
      },
    );
    const uphill = model.inspectSweep(
      { from: { x: 0.4, z: 0.5 }, to: { x: 1.6, z: 0.5 } },
      INFANTRY_TRAVERSAL_PROFILE,
    );
    const downhill = model.inspectSweep(
      { from: { x: 1.6, z: 0.5 }, to: { x: 0.4, z: 0.5 } },
      INFANTRY_TRAVERSAL_PROFILE,
    );
    expect(uphill.traversable).toBe(true);
    expect(uphill.speedFactor).toBeLessThan(downhill.speedFactor);
    expect(downhill.speedFactor).toBeLessThanOrEqual(1);
    expect(uphill.effortDistanceMeters).toBeGreaterThan(downhill.effortDistanceMeters);
  });

  it('limits a step before forbidden depth and accounts for difficult-surface speed', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 3, minZ: 0, maxZ: 1 },
      {
        cellsX: 3,
        cellsZ: 1,
        heightsMeters: Array(8).fill(0),
        cells: [{ surface: 'mud' }, { surface: 'mud' }, { surface: 'mud', waterSurfaceMeters: 1 }],
      },
    );
    const from = { x: 0.5, z: 0.5 };
    const speedLimited = model.limitStep(from, { x: 1.9, z: 0.5 }, INFANTRY_TRAVERSAL_PROFILE, 1);
    expect(speedLimited.x).toBeCloseTo(
      from.x + INFANTRY_TRAVERSAL_PROFILE.surfaceSpeedFactors.mud,
      6,
    );
    const depthLimited = model.limitStep(from, { x: 2.8, z: 0.5 }, INFANTRY_TRAVERSAL_PROFILE, 10);
    expect(depthLimited.x).toBeLessThanOrEqual(2 - CHARACTER_RADIUS_METERS + 0.001);
  });

  it('splits deterministically at grid and triangle boundaries with elevated endpoints', () => {
    const model = new TerrainModel(bounds, terrain([0, 1, 2, 1, 2, 3, 2, 3, 4]));
    const points = model.splitGroundSegment({
      from: { x: 0.25, z: 0.1 },
      to: { x: 1.75, z: 1.9 },
    });
    expect(points[0]).toMatchObject({ x: 0.25, z: 0.1 });
    expect(points.at(-1)).toMatchObject({ x: 1.75, z: 1.9 });
    expect(points.some(({ x }) => Math.abs(x - 1) < 1e-9)).toBe(true);
    expect(points.some(({ z }) => Math.abs(z - 1) < 1e-9)).toBe(true);
    expect(points.every(({ x, y, z }) => y === x + z)).toBe(true);
  });

  it('preserves endpoint validity at epsilon-expanded bounds and rejects invalid coordinates', () => {
    const model = new TerrainModel(bounds, flat());
    const epsilonInside = model.splitGroundSegment({
      from: { x: -0.5e-9, z: 1 },
      to: { x: 2 + 0.5e-9, z: 1 },
    });

    expect(epsilonInside).toHaveLength(3);
    expect(epsilonInside.map(({ y, z }) => ({ y, z }))).toEqual([
      { y: 0, z: 1 },
      { y: 0, z: 1 },
      { y: 0, z: 1 },
    ]);
    expect(epsilonInside[0].x).toBeCloseTo(-0.5e-9, 15);
    expect(epsilonInside[1].x).toBe(1);
    expect(epsilonInside[2].x).toBeCloseTo(2 + 0.5e-9, 15);
    expect(() =>
      model.splitGroundSegment({
        from: { x: -1.5e-9, z: 1 },
        to: { x: 1, z: 1 },
      }),
    ).toThrow(/inside terrain bounds/);
    for (const invalid of [NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, '0']) {
      expect(() =>
        model.splitGroundSegment({
          from: { x: invalid as number, z: 1 },
          to: { x: 1, z: 1 },
        }),
      ).toThrow(/inside terrain bounds/);
    }
    expect(() =>
      model.inspectSweep(
        { from: { x: Symbol('invalid') as unknown as number, z: 1 }, to: { x: 1, z: 1 } },
        INFANTRY_TRAVERSAL_PROFILE,
      ),
    ).toThrow(TypeError);
  });

  it('preserves zero-length and directional grid and diagonal splits', () => {
    const model = new TerrainModel(bounds, flat());

    expect(
      model.splitGroundSegment({
        from: { x: 0.5, z: 0.5 },
        to: { x: 0.5, z: 0.5 },
      }),
    ).toEqual([
      { x: 0.5, y: 0, z: 0.5 },
      { x: 0.5, y: 0, z: 0.5 },
    ]);

    const gridForward = model.splitGroundSegment({
      from: { x: 0.25, z: 0.25 },
      to: { x: 1.75, z: 1.75 },
    });
    const gridReverse = model.splitGroundSegment({
      from: { x: 1.75, z: 1.75 },
      to: { x: 0.25, z: 0.25 },
    });
    expect(gridForward).toEqual([
      { x: 0.25, y: 0, z: 0.25 },
      { x: 1, y: 0, z: 1 },
      { x: 1.75, y: 0, z: 1.75 },
    ]);
    expect(gridReverse).toEqual([...gridForward].reverse());

    const diagonalForward = model.splitGroundSegment({
      from: { x: 0.25, z: 0.75 },
      to: { x: 0.75, z: 0.25 },
    });
    const diagonalReverse = model.splitGroundSegment({
      from: { x: 0.75, z: 0.25 },
      to: { x: 0.25, z: 0.75 },
    });
    expect(diagonalForward).toEqual([
      { x: 0.25, y: 0, z: 0.75 },
      { x: 0.5, y: 0, z: 0.5 },
      { x: 0.75, y: 0, z: 0.25 },
    ]);
    expect(diagonalReverse).toEqual([...diagonalForward].reverse());
  });

  it('keeps nonfinite surface contact inputs empty rather than sampling invalid fractions', () => {
    const model = new TerrainModel(bounds, flat());

    expect(
      model.firstGroundContact({
        from: { x: NaN, y: 1, z: 0.5 },
        to: { x: 0.5, y: -1, z: 0.5 },
      }),
    ).toBeUndefined();
  });

  it('splits a long grid crossing at every encountered fixed diagonal', () => {
    const cellsX = 64;
    const cellsZ = 64;
    const model = new TerrainModel(
      { minX: 0, maxX: cellsX, minZ: 0, maxZ: cellsZ },
      {
        cellsX,
        cellsZ,
        heightsMeters: Array((cellsX + 1) * (cellsZ + 1)).fill(0),
        cells: Array.from({ length: cellsX * cellsZ }, (): Terrain['cells'][number] => ({
          surface: 'grass',
        })),
      },
    );
    const points = model.splitGroundSegment({
      from: { x: 0.25, z: 0.1 },
      to: { x: 63.75, z: 62.9 },
    });
    for (let index = 0; index + 1 < points.length; index += 1) {
      const from = points[index];
      const to = points[index + 1];
      const midpoint = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
      const cellX = Math.min(cellsX - 1, Math.floor(midpoint.x));
      const cellZ = Math.min(cellsZ - 1, Math.floor(midpoint.z));
      const fromSide = from.x - cellX - (from.z - cellZ);
      const toSide = to.x - cellX - (to.z - cellZ);
      expect(fromSide * toSide).toBeGreaterThanOrEqual(-1e-10);
    }
    expect(
      model.firstWaterContact({
        from: { x: 0, y: 2, z: 0 },
        to: { x: 64, y: 2, z: 64 },
      }),
    ).toBeUndefined();
    expect(
      model.vegetationOpticalDepth({
        from: { x: 0, y: 0.5, z: 0 },
        to: { x: 64, y: 0.5, z: 64 },
      }),
    ).toBe(0);
  });

  it('finds exact earliest ground and wet-only water-surface contacts', () => {
    const shore = new TerrainModel(
      { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [1, -1, 1, -1],
        cells: [{ surface: 'earth', waterSurfaceMeters: 0 }],
      },
    );
    const ground = shore.firstGroundContact({
      from: { x: 0.75, y: 2, z: 0.5 },
      to: { x: 0.75, y: -2, z: 0.5 },
    });
    expect(ground?.position).toEqual({ x: 0.75, y: -0.5, z: 0.5 });
    expect(ground?.distanceFraction).toBeCloseTo(0.625, 10);
    expect(
      shore.firstWaterContact({
        from: { x: 0.25, y: 1, z: 0.5 },
        to: { x: 0.25, y: -1, z: 0.5 },
      }),
    ).toBeUndefined();
    const water = shore.firstWaterContact({
      from: { x: 0.75, y: 1, z: 0.5 },
      to: { x: 0.75, y: -1, z: 0.5 },
    });
    expect(water?.distanceFraction).toBeCloseTo(0.5, 10);
    expect(water?.position).toEqual({ x: 0.75, y: 0, z: 0.5 });
  });

  it('integrates optical depth only inside the ground-relative foliage volume', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 2, minZ: 0, maxZ: 1 },
      {
        cellsX: 2,
        cellsZ: 1,
        heightsMeters: Array(6).fill(0),
        cells: [{ surface: 'grass', vegetation: 'scrub' }, { surface: 'grass' }],
      },
    );
    const through = model.vegetationOpticalDepth({
      from: { x: 0, y: 0.6, z: 0.5 },
      to: { x: 2, y: 0.6, z: 0.5 },
    });
    const above = model.vegetationOpticalDepth({
      from: { x: 0, y: 2, z: 0.5 },
      to: { x: 2, y: 2, z: 0.5 },
    });
    expect(through).toBeGreaterThan(0);
    expect(above).toBe(0);
  });
});

describe('S23 global terrain traversal bounds', () => {
  it('prefilters exact-limit cells while retaining intersected unsafe cells in scan order', () => {
    const maximumGradient = INFANTRY_TRAVERSAL_PROFILE.maxGradient + 1e-9;
    const maximumWadingDepthMeters = INFANTRY_TRAVERSAL_PROFILE.maxWadingDepthMeters + 1e-9;
    const model = new TerrainModel(bounds, {
      ...flat(),
      cells: [
        { surface: 'earth', waterSurfaceMeters: maximumWadingDepthMeters },
        { surface: 'earth', waterSurfaceMeters: 1 },
        { surface: 'earth', waterSurfaceMeters: 1 },
        { surface: 'earth', waterSurfaceMeters: 1 },
      ],
    });

    expect(
      (model as unknown as TerrainFootprintProbe).potentiallyUnsafeFootprintCells(
        { from: { x: 0.2, z: 0.2 }, to: { x: 1.8, z: 1.4 } },
        0,
        maximumGradient,
        maximumWadingDepthMeters,
      ),
    ).toEqual([
      [1, 0],
      [1, 1],
    ]);
  });

  it('skips footprint enumeration when both maxima are within the existing epsilon limits', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [0, 0.65, 0, 0.65],
        cells: [{ surface: 'earth', waterSurfaceMeters: 0.6500000005 }],
      },
    );
    const footprintCells = spyOnFootprintCells(model);

    expect(
      model.inspectSweep(
        { from: { x: 0.5, z: 0.5 }, to: { x: 0.5, z: 0.5 } },
        INFANTRY_TRAVERSAL_PROFILE,
      ).traversable,
    ).toBe(true);
    expect(footprintCells).not.toHaveBeenCalled();

    const overLimitModel = new TerrainModel(
      { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [0, 0, 0, 0],
        cells: [{ surface: 'earth', waterSurfaceMeters: 0.6500000015 }],
      },
    );
    const overLimitFootprintCells = spyOnFootprintCells(overLimitModel);
    expect(
      overLimitModel.inspectSweep(
        { from: { x: 0.5, z: 0.5 }, to: { x: 0.5, z: 0.5 } },
        INFANTRY_TRAVERSAL_PROFILE,
      ).traversable,
    ).toBe(false);
    expect(overLimitFootprintCells).toHaveBeenCalledOnce();
  });

  it('skips wet Gate enumeration but preserves precise Ford and partly unsafe checks', () => {
    const gate = createStructureScenario('wet');
    const gateModel = new TerrainModel(gate.arenaBoundsMeters, gate.terrain!);
    const gateFootprintCells = spyOnFootprintCells(gateModel);
    expect(
      gateModel.inspectSweep(
        { from: { x: -0.5, z: 10 }, to: { x: 0.5, z: 9 } },
        INFANTRY_TRAVERSAL_PROFILE,
        gate.environment!.initialWetnessFraction,
      ).traversable,
    ).toBe(true);
    expect(gateFootprintCells).not.toHaveBeenCalled();

    const ford = createFordScenario();
    const fordModel = new TerrainModel(ford.arenaBoundsMeters, ford.terrain!);
    const fordFootprintCells = spyOnFootprintCells(fordModel);
    expect(
      fordModel.inspectSweep(
        { from: { x: 20, z: 0 }, to: { x: 20, z: 0 } },
        INFANTRY_TRAVERSAL_PROFILE,
      ).traversable,
    ).toBe(false);
    expect(fordFootprintCells).toHaveBeenCalledOnce();

    const partlyDeep = new TerrainModel(
      { minX: 0, maxX: 4, minZ: 0, maxZ: 4 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [0.4, 0.4, 0.4, -1.6],
        cells: [{ surface: 'earth', waterSurfaceMeters: 0.5 }],
      },
    );
    const partlyDeepFootprintCells = spyOnFootprintCells(partlyDeep);
    expect(
      partlyDeep.inspectSweep(
        { from: { x: 0.4, z: 0.4 }, to: { x: 0.6, z: 0.6 } },
        INFANTRY_TRAVERSAL_PROFILE,
      ).traversable,
    ).toBe(true);
    expect(partlyDeepFootprintCells).toHaveBeenCalledOnce();
  });
});
