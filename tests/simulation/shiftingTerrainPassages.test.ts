import { describe, expect, it } from 'vitest';

import {
  discoverShiftingTerrainPassages,
  discoverTerrainGates,
} from '../../packages/simulation/src/terrainBottlenecks.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE as INFANTRY } from '../../packages/simulation/src/terrainProfiles.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';
import { firstGateAlongRoute } from '../../packages/simulation/src/traffic.js';

const BOUNDS = { minX: 0, maxX: 20, minZ: 0, maxZ: 20 };
type Layout = 'straight' | 'shifting' | 'blocked' | 'seam' | 'dead-end' | 'fork';

function passageTerrain(layout: Layout, transpose = false): TerrainModel {
  const terrain = sampleTerrain(
    BOUNDS,
    20,
    20,
    () => 0,
    (x, z) => {
      const along = Math.floor(transpose ? x : z);
      const across = Math.floor(transpose ? z : x);
      const withinMouth = along < 5 || along >= 13;
      const center = layout === 'straight' ? 8 : along + 1;
      const inNeck = Math.abs(across - center) <= 1;
      const blocked = layout === 'blocked' && along === 9;
      const neck = layout === 'seam' && along === 9 ? across === center + 1 : inNeck;
      const branch = layout === 'fork' && along === 9 && across >= 12 && across <= 16;
      const shallow = withinMouth
        ? layout !== 'dead-end' || along < 5
        : (neck && !blocked) || branch;
      return { surface: 'stone', waterSurfaceMeters: shallow ? 0.1 : 1.5 };
    },
  );
  return new TerrainModel(BOUNDS, terrain);
}

describe('opt-in longitudinally monotone terrain passages', () => {
  it('finds a continuously swept shifting path missed by the rectangular detector', () => {
    const shifting = passageTerrain('shifting');
    const rectangular = discoverTerrainGates(shifting, INFANTRY, true);
    expect(rectangular).toEqual([]);
    const passages = discoverShiftingTerrainPassages(shifting, INFANTRY);

    expect(passages).toHaveLength(1);
    const [passage] = passages;
    expect(passage.lengthwise).toBe('z');
    const [centroid, ...route] = passage.pathMeters;
    expect(
      firstGateAlongRoute(
        {
          groupId: 'line',
          centroid,
          destination: passage.mouthMeters[1],
          offsets: [{ x: 0, z: 0 }],
          aligned: true,
          memberIds: ['walker'],
          route,
        },
        rectangular,
      ),
    ).toBeUndefined();
    expect(passage.mouthMeters).toEqual([passage.pathMeters[0], passage.pathMeters.at(-1)]);
    expect(passage.mouthMeters[1].x - passage.mouthMeters[0].x).toBeGreaterThan(4);
    for (let index = 1; index < passage.pathMeters.length; index += 1) {
      const from = passage.pathMeters[index - 1];
      const to = passage.pathMeters[index];
      expect(to.z - from.z).toBe(1);
      expect(shifting.inspectSweep({ from, to }, INFANTRY).traversable).toBe(true);
    }
    expect(discoverShiftingTerrainPassages(shifting, { ...INFANTRY })).toBe(passages);
    expect(Object.isFrozen(passage.pathMeters[0])).toBe(true);
    expect(discoverShiftingTerrainPassages(passageTerrain('shifting'), INFANTRY)).toEqual(passages);
  });

  it('preserves the rectangular result for the matched straight crossing', () => {
    const straight = passageTerrain('straight');
    const before = discoverTerrainGates(straight, INFANTRY, true);
    expect(before).toHaveLength(1);
    expect(discoverShiftingTerrainPassages(straight, INFANTRY)).toEqual([]);
    expect(discoverTerrainGates(straight, INFANTRY, true)).toBe(before);
  });

  it('transposes the route and rejects a body too wide for the same neck', () => {
    const [original] = discoverShiftingTerrainPassages(passageTerrain('shifting'), INFANTRY);
    const rotated = passageTerrain('shifting', true);
    const [passage] = discoverShiftingTerrainPassages(rotated, INFANTRY);
    expect(passage.lengthwise).toBe('x');
    expect(passage.pathMeters).toEqual(original.pathMeters.map(({ x, z }) => ({ x: z, z: x })));
    expect(discoverShiftingTerrainPassages(rotated, { ...INFANTRY, radiusMeters: 1.4 })).toEqual(
      [],
    );
  });

  it('rejects a diagonal corner even when both sampled endpoints allow standing', () => {
    const seam = passageTerrain('seam');
    const from = { x: 10.5, z: 8.5 };
    const to = { x: 11.5, z: 9.5 };
    expect(seam.inspectSweep({ from, to: from }, INFANTRY).traversable).toBe(true);
    expect(seam.inspectSweep({ from: to, to }, INFANTRY).traversable).toBe(true);
    expect(seam.inspectSweep({ from, to }, INFANTRY).traversable).toBe(false);
    expect(discoverShiftingTerrainPassages(seam, INFANTRY)).toEqual([]);
  });

  it.each(['blocked', 'dead-end', 'fork'] as const)('rejects the %s fixture', (layout) => {
    expect(discoverShiftingTerrainPassages(passageTerrain(layout), INFANTRY)).toEqual([]);
  });
});
