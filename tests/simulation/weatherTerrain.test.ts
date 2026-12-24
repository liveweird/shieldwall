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
import {
  INFANTRY_TRAVERSAL_PROFILE,
  type TerrainTraversalProfile,
} from '../../packages/simulation/src/terrainProfiles.js';

const SINGLE = [{ x: 0, z: 0 }];

function grid(
  bounds: ArenaBoundsMeters,
  cell: (x: number, z: number) => TerrainCell,
): TerrainModel {
  const cellsX = bounds.maxX - bounds.minX;
  const cellsZ = bounds.maxZ - bounds.minZ;
  const terrain: Terrain = {
    cellsX,
    cellsZ,
    heightsMeters: Array.from({ length: (cellsX + 1) * (cellsZ + 1) }, () => 0),
    cells: [],
  };
  for (let z = bounds.minZ; z < bounds.maxZ; z += 1) {
    for (let x = bounds.minX; x < bounds.maxX; x += 1) {
      terrain.cells.push(cell(x + 0.5, z + 0.5));
    }
  }
  return new TerrainModel(bounds, terrain);
}

function routeCost(
  model: TerrainModel,
  start: GroundPointMeters,
  route: readonly GroundPointMeters[],
  wetness: number,
  profile: TerrainTraversalProfile = INFANTRY_TRAVERSAL_PROFILE,
): number {
  return route.reduce(
    (total, to, index) =>
      total +
      model.inspectSweep({ from: index === 0 ? start : route[index - 1], to }, profile, wetness)
        .travelCostMeters,
    0,
  );
}

describe('S19 weather-dependent terrain travel', () => {
  it('preserves exact dry traversal and applies surface speed and effort factors', () => {
    const model = grid({ minX: 0, maxX: 4, minZ: 0, maxZ: 2 }, () => ({ surface: 'grass' }));
    const segment = { from: { x: 1, z: 1 }, to: { x: 3, z: 1 } };
    const legacy = model.inspectSweep(segment, INFANTRY_TRAVERSAL_PROFILE);
    const explicitDry = model.inspectSweep(segment, INFANTRY_TRAVERSAL_PROFILE, 0);
    const wet = model.inspectSweep(segment, INFANTRY_TRAVERSAL_PROFILE, 1);

    expect(explicitDry).toEqual(legacy);
    expect(wet.speedFactor).toBeCloseTo(0.82, 12);
    expect(wet.travelCostMeters).toBeCloseTo(2 / 0.82, 12);
    expect(wet.effortDistanceMeters).toBeCloseTo(2 * 1.17, 12);
    expect(
      model.limitStep(segment.from, segment.to, INFANTRY_TRAVERSAL_PROFILE, 1, 1).x,
    ).toBeCloseTo(segment.from.x + 0.82, 8);
  });

  it('weights a shoreline-crossing piece and leaves submerged portions unpenalized', () => {
    const model = new TerrainModel(
      { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [1, -1, 1, -1],
        cells: [{ surface: 'earth', waterSurfaceMeters: 0 }],
      },
    );
    const partial = { from: { x: 0.25, z: 0.5 }, to: { x: 0.75, z: 0.5 } };
    const submerged = { from: { x: 0.6, z: 0.5 }, to: { x: 0.75, z: 0.5 } };
    const partialDry = model.inspectSweep(partial, INFANTRY_TRAVERSAL_PROFILE);
    const partialWet = model.inspectSweep(partial, INFANTRY_TRAVERSAL_PROFILE, 1);
    const exposedDry = model.inspectSweep(
      { from: partial.from, to: { x: 0.5, z: 0.5 } },
      INFANTRY_TRAVERSAL_PROFILE,
    );

    expect(partialWet.travelCostMeters).toBeCloseTo(
      partialDry.travelCostMeters + exposedDry.travelCostMeters * (1 / 0.78 - 1),
      12,
    );
    expect(partialWet.effortDistanceMeters).toBeCloseTo(
      partialDry.effortDistanceMeters + exposedDry.effortDistanceMeters * 0.22,
      12,
    );
    expect(model.inspectSweep(submerged, INFANTRY_TRAVERSAL_PROFILE, 1)).toEqual(
      model.inspectSweep(submerged, INFANTRY_TRAVERSAL_PROFILE, 0),
    );
  });

  it('invalidates warm edge costs and changes the preferred route with wetness', () => {
    const model = grid({ minX: 0, maxX: 16, minZ: 0, maxZ: 12 }, (_, z) => ({
      surface: z >= 6 ? 'mud' : 'stone',
    }));
    const equalDryProfile: TerrainTraversalProfile = {
      ...INFANTRY_TRAVERSAL_PROFILE,
      surfaceSpeedFactors: { grass: 1, earth: 1, mud: 1, stone: 1 },
      surfaceEffortFactors: { grass: 1, earth: 1, mud: 1, stone: 1 },
    };
    const obstacles: ArenaObstacle[] = [
      {
        obstacleId: 'asymmetric-wall',
        boundsMeters: { minX: 7, maxX: 9, minZ: 2, maxZ: 9 },
        heightMeters: 1,
      },
    ];
    const navigation = new TerrainNavigation(model, obstacles, equalDryProfile);
    const start = { x: 1, z: 6 };
    const destination = { x: 15, z: 6 };
    const dry = navigation.route(start, destination, SINGLE)!;
    expect(dry.some(({ z }) => z > 9)).toBe(true);
    navigation.route(start, destination, SINGLE);
    const warmHits = navigation.diagnostics().cachedEdgeHits;
    expect(warmHits).toBeGreaterThan(0);

    navigation.setGroundWetness(1);
    const wet = navigation.route(start, destination, SINGLE)!;
    expect(wet.some(({ z }) => z < 2)).toBe(true);
    expect(routeCost(model, start, wet, 1, equalDryProfile)).toBeLessThan(
      routeCost(model, start, dry, 1, equalDryProfile),
    );
    const firstWetHits = navigation.diagnostics().cachedEdgeHits;
    expect(navigation.route(start, destination, SINGLE)).toEqual(wet);
    expect(navigation.diagnostics().cachedEdgeHits).toBeGreaterThan(firstWetHits);
  });
});
