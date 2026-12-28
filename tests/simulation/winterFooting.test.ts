import { describe, expect, it, vi } from 'vitest';
import type { Terrain } from '../../packages/contracts/src/index.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import {
  INFANTRY_TRAVERSAL_PROFILE,
  type TerrainTraversalProfile,
} from '../../packages/simulation/src/terrainProfiles.js';

const BOUNDS = { minX: 0, maxX: 4, minZ: 0, maxZ: 2 };
const SWEEP = { from: { x: 0.5, z: 1 }, to: { x: 3.5, z: 1 } };

function flatTerrain(cells: Terrain['cells']): Terrain {
  return {
    cellsX: 2,
    cellsZ: 1,
    heightsMeters: Array(6).fill(0),
    cells,
  };
}

describe('L09 winter terrain footing', () => {
  it('preserves the exact legacy dry and wet arithmetic at zero snow cover', () => {
    const model = new TerrainModel(BOUNDS, flatTerrain([{ surface: 'grass' }, { surface: 'mud' }]));
    for (const wetness of [0, 0.42, 1]) {
      expect(model.inspectSweep(SWEEP, INFANTRY_TRAVERSAL_PROFILE, wetness, 0)).toEqual(
        model.inspectSweep(SWEEP, INFANTRY_TRAVERSAL_PROFILE, wetness),
      );
      expect(model.inspectSweepTravelCost(SWEEP, INFANTRY_TRAVERSAL_PROFILE, wetness, 0)).toBe(
        model.inspectSweepTravelCost(SWEEP, INFANTRY_TRAVERSAL_PROFILE, wetness),
      );
      expect(
        model.limitStep(SWEEP.from, SWEEP.to, INFANTRY_TRAVERSAL_PROFILE, 0.08, wetness, 0),
      ).toEqual(model.limitStep(SWEEP.from, SWEEP.to, INFANTRY_TRAVERSAL_PROFILE, 0.08, wetness));
    }
  });

  it('reduces exposed-land speed by 30 percent and increases effort by 25 percent', () => {
    const model = new TerrainModel(
      BOUNDS,
      flatTerrain([{ surface: 'grass' }, { surface: 'grass' }]),
    );
    const clear = model.inspectSweep(SWEEP, INFANTRY_TRAVERSAL_PROFILE);
    const covered = model.inspectSweep(SWEEP, INFANTRY_TRAVERSAL_PROFILE, 0, 1);

    expect(covered.traversable).toBe(clear.traversable);
    expect(covered.groundDistanceMeters).toBe(clear.groundDistanceMeters);
    expect(covered.speedFactor).toBeCloseTo(clear.speedFactor * 0.7, 12);
    expect(covered.travelCostMeters).toBeCloseTo(clear.travelCostMeters / 0.7, 12);
    expect(covered.effortDistanceMeters).toBeCloseTo(clear.effortDistanceMeters * 1.25, 12);
    expect(model.inspectSweepTravelCost(SWEEP, INFANTRY_TRAVERSAL_PROFILE, 0, 1)).toBeCloseTo(
      covered.travelCostMeters,
      12,
    );

    const clearStep = model.limitStep(SWEEP.from, SWEEP.to, INFANTRY_TRAVERSAL_PROFILE, 0.08);
    const snowStep = model.limitStep(SWEEP.from, SWEEP.to, INFANTRY_TRAVERSAL_PROFILE, 0.08, 0, 1);
    expect(snowStep.x - SWEEP.from.x).toBeCloseTo((clearStep.x - SWEEP.from.x) * 0.7, 12);
  });

  it('applies snow only to the exposed portion of a shoreline sweep', () => {
    const profile: TerrainTraversalProfile = {
      ...INFANTRY_TRAVERSAL_PROFILE,
      maxWadingDepthMeters: 2,
    };
    const model = new TerrainModel(
      BOUNDS,
      flatTerrain([{ surface: 'stone' }, { surface: 'stone', waterSurfaceMeters: 0.2 }]),
    );
    const shoreline = SWEEP;
    const clear = model.inspectSweep(shoreline, profile);
    const covered = model.inspectSweep(shoreline, profile, 0, 1);
    const exposed = model.inspectSweep({ from: shoreline.from, to: { x: 2, z: 1 } }, profile);
    const submerged = model.inspectSweep({ from: { x: 2, z: 1 }, to: shoreline.to }, profile);

    expect(covered.traversable).toBe(clear.traversable);
    expect(covered.groundDistanceMeters).toBe(clear.groundDistanceMeters);
    expect(covered.travelCostMeters).toBeCloseTo(
      exposed.travelCostMeters / 0.7 + submerged.travelCostMeters,
      12,
    );
    expect(covered.effortDistanceMeters).toBeCloseTo(
      exposed.effortDistanceMeters * 1.25 + submerged.effortDistanceMeters,
      12,
    );

    const flooded = new TerrainModel(
      BOUNDS,
      flatTerrain([
        { surface: 'stone', waterSurfaceMeters: 0.2 },
        { surface: 'stone', waterSurfaceMeters: 0.2 },
      ]),
    );
    expect(flooded.inspectSweep(SWEEP, profile, 0, 1)).toEqual(
      flooded.inspectSweep(SWEEP, profile),
    );
  });

  it('rejects invalid cover without changing geometry and wading decisions', () => {
    const deep = new TerrainModel(
      BOUNDS,
      flatTerrain([
        { surface: 'earth', waterSurfaceMeters: 1 },
        { surface: 'earth', waterSurfaceMeters: 1 },
      ]),
    );
    expect(deep.inspectSweep(SWEEP, INFANTRY_TRAVERSAL_PROFILE, 0, 1).traversable).toBe(
      deep.inspectSweep(SWEEP, INFANTRY_TRAVERSAL_PROFILE).traversable,
    );
    for (const cover of [-0.01, 1.01, Number.NaN]) {
      expect(() => deep.inspectSweep(SWEEP, INFANTRY_TRAVERSAL_PROFILE, 0, cover)).toThrow(
        /Snow cover fraction/,
      );
    }
  });

  it('invalidates navigation edge caches only when the quantized snow bucket changes', () => {
    const model = new TerrainModel(
      BOUNDS,
      flatTerrain([{ surface: 'grass' }, { surface: 'grass' }]),
    );
    const navigation = new TerrainNavigation(model, []);
    const edgeCaches = (navigation as unknown as { edgeCaches: Map<string, Map<number, number>> })
      .edgeCaches;
    const clear = vi.spyOn(edgeCaches, 'clear');

    expect(navigation.setSnowDepth(undefined)).toBe(0);
    expect(navigation.setSnowDepth(0.4)).toBe(0.02);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(navigation.setSnowDepth(0.41)).toBe(0.02);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(navigation.setSnowDepth(0.8)).toBe(0.04);
    expect(clear).toHaveBeenCalledTimes(2);

    expect(navigation.setSnowDepth(20)).toBe(1);
    const inspect = vi.spyOn(model, 'inspectSweep');
    expect(navigation.sweepIsClear(SWEEP)).toBe(true);
    expect(inspect).toHaveBeenLastCalledWith(SWEEP, INFANTRY_TRAVERSAL_PROFILE, 0, 1);

    const travelCost = vi.spyOn(model, 'inspectSweepTravelCost');
    navigation.route(SWEEP.from, SWEEP.to, [{ x: 0, z: 0 }]);
    expect(travelCost).toHaveBeenCalled();
    expect(travelCost.mock.calls.every((call) => call[3] === 1)).toBe(true);
  });
});
