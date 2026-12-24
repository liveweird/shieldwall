import { describe, expect, it } from 'vitest';
import type { ArenaObstacle, GroundPointMeters } from '../../packages/contracts/src/index.js';
import {
  claimTrafficGates,
  findNarrowGates,
  planTrafficYield,
  type NarrowGate,
  type TrafficGroup,
} from '../../packages/simulation/src/traffic.js';

const arena = { minX: -10, maxX: 10, minZ: -8, maxZ: 8 };
const obstacles: ArenaObstacle[] = [
  {
    obstacleId: 'west',
    boundsMeters: { minX: -10, maxX: -0.9, minZ: -0.8, maxZ: 0.8 },
    heightMeters: 1,
  },
  {
    obstacleId: 'east',
    boundsMeters: { minX: 0.9, maxX: 10, minZ: -0.8, maxZ: 0.8 },
    heightMeters: 1,
  },
];
const gates = findNarrowGates(obstacles);

function group(
  groupId: string,
  centroid: GroundPointMeters,
  destination: GroundPointMeters,
  actualOffsets?: readonly GroundPointMeters[],
): TrafficGroup {
  return {
    groupId,
    centroid,
    destination,
    offsets: [
      { x: -0.4, z: 0 },
      { x: 0.4, z: 0 },
    ],
    actualOffsets,
    memberIds: [`${groupId}-0`, `${groupId}-1`],
    aligned: actualOffsets === undefined,
    route: [{ x: 0, z: destination.z }, destination],
  };
}

describe('S18a enhanced traffic staging', () => {
  it('rejects a second reservation when only a staged flank sweeps through its open throat', () => {
    const primary = gates[0];
    const secondary: NarrowGate = {
      key: 'secondary',
      bounds: { minX: 2.8, maxX: 3.5, minZ: -2.6, maxZ: -1.6 },
      lateral: 'z',
      lengthwise: 'x',
      lateralMin: -2.6,
      lateralMax: -1.6,
      lengthwiseMin: 2.8,
      lengthwiseMax: 3.5,
    };
    const origin = { x: 0, z: -4 };
    const waypoints = [{ x: 4.5, z: -4 }];
    const reserved = new Set([secondary.key]);
    const route = new Set([primary.key]);
    const meshGates = [primary, secondary];
    const centerOnly = { origin, waypoints, offsets: [{ x: 0, z: 0 }] };
    expect(claimTrafficGates(route, centerOnly, meshGates, reserved)).toEqual(route);
    const actualFormation = {
      ...centerOnly,
      offsets: [
        { x: 0, z: -0.5 },
        { x: 0, z: 2 },
      ],
    };
    expect(claimTrafficGates(route, actualFormation, meshGates, new Set())).toEqual(
      new Set([primary.key, secondary.key]),
    );
    expect(claimTrafficGates(route, actualFormation, meshGates, reserved)).toBeUndefined();
    expect(reserved).toEqual(new Set([secondary.key]));
  });

  it('backs into a farther assembly row when both near pockets are occupied', () => {
    const winner = group('a', { x: 0, z: 4 }, { x: 0, z: -6 });
    const loser = group('b', { x: 0, z: -4 }, { x: 0, z: 6 });
    const positions = new Map<string, GroundPointMeters>([
      ['a-0', { x: -0.4, z: 4 }],
      ['a-1', { x: 0.4, z: 4 }],
      ['b-0', { x: -0.4, z: -4 }],
      ['b-1', { x: 0.4, z: -4 }],
      ['queue-left', { x: -1.7, z: -4 }],
      ['queue-right', { x: 1.7, z: -4 }],
    ]);
    expect(planTrafficYield(winner, loser, gates, arena, obstacles, positions)).toBeUndefined();
    const plan = planTrafficYield(
      winner,
      loser,
      gates,
      arena,
      obstacles,
      positions,
      undefined,
      true,
    );
    expect(plan?.loserId).toBe('b');
    expect(plan?.stageRoute[0]).toEqual({ x: 0, z: -5.5 });
    expect(plan?.stageRoute.at(-1)?.z).toBe(-5.5);
  });

  it('rigidly stages an unaligned actual footprint without changing preferred offsets', () => {
    const actualOffsets = [
      { x: -0.55, z: -0.15 },
      { x: 0.25, z: 0.2 },
    ] as const;
    const winner = group('a', { x: 0, z: 4 }, { x: 0, z: -6 });
    const loser = group('b', { x: 0, z: -4 }, { x: 0, z: 6 }, actualOffsets);
    const preferred = loser.offsets.map((offset) => ({ ...offset }));
    const positions = new Map<string, GroundPointMeters>([
      ['a-0', { x: -0.4, z: 4 }],
      ['a-1', { x: 0.4, z: 4 }],
      ['b-0', { x: -0.55, z: -4.15 }],
      ['b-1', { x: 0.25, z: -3.8 }],
    ]);

    expect(planTrafficYield(loser, winner, gates, arena, obstacles, positions)).toBeUndefined();
    const plan = planTrafficYield(
      loser,
      winner,
      gates,
      arena,
      obstacles,
      positions,
      undefined,
      true,
    );
    expect(plan?.loserId).toBe('b');
    expect(plan?.stageOffsets).toEqual(actualOffsets);
    expect(plan?.stageRoute.length).toBeGreaterThan(0);
    expect(loser.offsets).toEqual(preferred);
    const staged = plan!.stageRoute.at(-1)!;
    for (const offset of actualOffsets) {
      expect(Math.abs(staged.x + offset.x)).toBeGreaterThan(0.9);
    }
  });
});
