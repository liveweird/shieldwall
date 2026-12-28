import { describe, expect, it } from 'vitest';

import type { Terrain } from '../../packages/contracts/src/index.js';
import { discoverTerrainGates } from '../../packages/simulation/src/terrainBottlenecks.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  INFANTRY_TRAVERSAL_PROFILE,
  type TerrainTraversalProfile,
} from '../../packages/simulation/src/terrainProfiles.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';

const BOUNDS = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

function crossing(
  halfLevelBed: number,
  options: { transpose?: boolean; closed?: boolean; deadEnd?: boolean } = {},
): Terrain {
  const { transpose = false, closed = false, deadEnd = false } = options;
  return sampleTerrain(
    BOUNDS,
    40,
    40,
    (x, z) => {
      const lateral = transpose ? z : x;
      const lengthwise = transpose ? x : z;
      const deepBedFraction = closed
        ? 1
        : Math.min(1, Math.max(0, (Math.abs(lateral) - halfLevelBed) / 1.8));
      const channelFraction = deadEnd
        ? Math.min(1, Math.max(0, (3 - lengthwise) / 2.5))
        : Math.min(1, Math.max(0, (3 - Math.abs(lengthwise)) / 2.25));
      const bed = -0.15 - 1.3 * deepBedFraction;
      return 0.2 + (bed - 0.2) * channelFraction;
    },
    (x, z) => {
      const lengthwise = transpose ? x : z;
      const water = deadEnd ? lengthwise < 3 : Math.abs(lengthwise) < 3;
      return water ? { surface: 'stone', waterSurfaceMeters: 0 } : { surface: 'grass' };
    },
  );
}

function model(terrain: Terrain): TerrainModel {
  return new TerrainModel(BOUNDS, terrain);
}

function perpendicularCrossroads(): Terrain {
  return sampleTerrain(
    BOUNDS,
    40,
    40,
    (x, z) => {
      const outerFraction = Math.min(1, Math.max(0, (4 - Math.max(Math.abs(x), Math.abs(z))) / 2));
      const distanceFromCross = Math.min(Math.abs(x), Math.abs(z));
      const deepFraction = Math.min(1, Math.max(0, (distanceFromCross - 1.45) / 1.8));
      const bed = -0.15 - 1.3 * deepFraction;
      return 0.2 + (bed - 0.2) * outerFraction;
    },
    (x, z) =>
      Math.max(Math.abs(x), Math.abs(z)) < 4
        ? { surface: 'stone', waterSurfaceMeters: 0 }
        : { surface: 'grass' },
  );
}

/** Deep water holds the west edge while each bank mouth opens only to the east. */
function asymmetricMouthCrossing(): Terrain {
  return sampleTerrain(
    BOUNDS,
    40,
    40,
    (x, z) => {
      const deepBedFraction = Math.min(1, Math.max(0, (Math.abs(x) - 1.45) / 1.8));
      const channelFraction = Math.min(1, Math.max(0, (3 - Math.abs(z)) / 2.25));
      const bed = -0.15 - 1.3 * deepBedFraction;
      const crossingHeight = 0.2 + (bed - 0.2) * channelFraction;
      const westSpur =
        Math.min(1, Math.max(0, (-1.45 - x) / 1.2)) *
        Math.min(1, Math.max(0, (Math.abs(z) - 1.5) / 0.75)) *
        Math.min(1, Math.max(0, (6 - Math.abs(z)) / 1.5));
      return Math.min(crossingHeight, 0.2 + (-1.45 - 0.2) * westSpur);
    },
    (x, z) =>
      Math.abs(z) < 3 || (x < -1.45 && Math.abs(z) < 6)
        ? { surface: 'stone', waterSurfaceMeters: 0 }
        : { surface: 'grass' },
  );
}

function permissiveProfile(): TerrainTraversalProfile {
  return Object.freeze({
    ...INFANTRY_TRAVERSAL_PROFILE,
    maxGradient: 10,
    maxWadingDepthMeters: 3,
  });
}

describe('L08 terrain bottleneck discovery', () => {
  it('finds one footprint-aware narrow crossing and rejects the matched wide aperture', () => {
    const narrow = discoverTerrainGates(model(crossing(1.45)), INFANTRY_TRAVERSAL_PROFILE);
    const wide = discoverTerrainGates(model(crossing(4.8)), INFANTRY_TRAVERSAL_PROFILE);

    expect(narrow).toHaveLength(1);
    expect(narrow[0]).toMatchObject({ lateral: 'x', lengthwise: 'z' });
    expect(narrow[0].lateralMax - narrow[0].lateralMin).toBeLessThanOrEqual(4);
    expect(narrow[0].lengthwiseMin).toBeLessThan(0);
    expect(narrow[0].lengthwiseMax).toBeGreaterThan(0);
    expect(wide).toEqual([]);
  });

  it('detects the exact 90-degree transpose with stable immutable cached output', () => {
    const terrain = model(crossing(1.45, { transpose: true }));
    const first = discoverTerrainGates(terrain, INFANTRY_TRAVERSAL_PROFILE);
    const repeated = discoverTerrainGates(terrain, { ...INFANTRY_TRAVERSAL_PROFILE });

    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ lateral: 'z', lengthwise: 'x' });
    expect(repeated).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first[0])).toBe(true);
    expect(Object.isFrozen(first[0].bounds)).toBe(true);
  });

  it('rejects closed crossings and one-ended dead ends', () => {
    expect(
      discoverTerrainGates(model(crossing(1.45, { closed: true })), INFANTRY_TRAVERSAL_PROFILE),
    ).toEqual([]);
    expect(
      discoverTerrainGates(model(crossing(1.45, { deadEnd: true })), INFANTRY_TRAVERSAL_PROFILE),
    ).toEqual([]);
  });

  it('keys passability by hard capability limits', () => {
    const terrain = model(crossing(1.45));
    const infantry = discoverTerrainGates(terrain, INFANTRY_TRAVERSAL_PROFILE);
    const permissive = discoverTerrainGates(terrain, permissiveProfile());

    expect(infantry).toHaveLength(1);
    expect(permissive).toEqual([]);
    expect(discoverTerrainGates(terrain, permissiveProfile())).toBe(permissive);
  });

  it('does not duplicate a neck across adjacent terrain rows', () => {
    const gates = discoverTerrainGates(model(crossing(1.45)), INFANTRY_TRAVERSAL_PROFILE);
    expect(new Set(gates.map(({ key }) => key)).size).toBe(gates.length);
    expect(gates).toHaveLength(1);
  });

  it('rejects ambiguous perpendicular neck overlap at a four-way fork', () => {
    expect(
      discoverTerrainGates(model(perpendicularCrossroads()), INFANTRY_TRAVERSAL_PROFILE),
    ).toEqual([]);
  });

  it('accepts a straight throat whose unique broader mouths expand on one side', () => {
    const gates = discoverTerrainGates(
      model(asymmetricMouthCrossing()),
      INFANTRY_TRAVERSAL_PROFILE,
    );
    expect(gates).toHaveLength(1);
    expect(gates[0]).toMatchObject({ lateral: 'x', lengthwise: 'z' });
  });
});
