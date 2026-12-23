import { describe, expect, it } from 'vitest';

import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
} from '../../packages/contracts/src/index.js';
import {
  createFormationPlan,
  createFormationPlanFromOffsets,
  nextFormationStep,
  acceptFormationStep,
} from '../../packages/simulation/src/formation.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
} from '../../packages/simulation/src/spatial.js';

const arena: ArenaBoundsMeters = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

function member(entityId: string, x: number, z: number) {
  return { entityId, position: { x, z } };
}

function finish(plan: NonNullable<ReturnType<typeof createFormationPlan>>): GroundPointMeters[] {
  let positions: readonly GroundPointMeters[] | undefined;
  let candidate: readonly GroundPointMeters[] | undefined;
  while ((candidate = nextFormationStep(plan)) !== undefined) {
    positions = candidate;
    acceptFormationStep(plan);
  }
  return [...(positions ?? [])];
}

function sorted(points: readonly GroundPointMeters[]): GroundPointMeters[] {
  return [...points].sort((left, right) => left.x - right.x || left.z - right.z);
}

function roundedAndSorted(points: readonly GroundPointMeters[]): GroundPointMeters[] {
  return sorted(
    points.map(({ x, z }) => ({
      x: Math.round(x * 1e12) / 1e12,
      z: Math.round(z * 1e12) / 1e12,
    })),
  );
}

describe('pure formation planning', () => {
  it('reforms a line into a centered column at synchronized speed', () => {
    const members = [member('left', -1, 0), member('middle', 0, 0), member('right', 1, 0)];
    const plan = createFormationPlan(
      members,
      { x: 4, z: 5 },
      { filesPerRank: 1, facingRadians: 0 },
      arena,
      [],
    );

    expect(plan).toBeDefined();
    const first = nextFormationStep(plan!);
    expect(first).toBeDefined();
    expect(nextFormationStep(plan!)).toEqual(first);
    first!.forEach((position, index) => {
      expect(Math.hypot(position.x - members[index].position.x, position.z)).toBeLessThanOrEqual(
        1.8 / 30 + 1e-10,
      );
    });

    expect(sorted(finish(plan!))).toEqual([
      { x: 4, z: 4 },
      { x: 4, z: 5 },
      { x: 4, z: 6 },
    ]);
    expect(acceptFormationStep(plan!)).toBe(true);
  });

  it('centers a partial rank and honors custom files and quarter-turn facing', () => {
    const members = Array.from({ length: 5 }, (_, index) =>
      member(`member-${index}`, 10 + index, 10),
    );
    const plan = createFormationPlan(
      members,
      { x: 0, z: 0 },
      { filesPerRank: 3, facingRadians: Math.PI / 2 },
      arena,
      [],
    );

    expect(plan).toBeDefined();
    expect(roundedAndSorted(plan!.offsets).map(({ x, z }) => [x, z])).toEqual([
      [-0.6, -0.5],
      [-0.6, 0.5],
      [0.4, -1],
      [0.4, 0],
      [0.4, 1],
    ]);
    const centroid = plan!.offsets.reduce(
      (sum, offset) => ({ x: sum.x + offset.x / 5, z: sum.z + offset.z / 5 }),
      { x: 0, z: 0 },
    );
    expect(centroid.x).toBeCloseTo(0, 12);
    expect(centroid.z).toBeCloseTo(0, 12);
  });

  it('rotates formations by 90 and 180 degrees using the declared axes', () => {
    const members = [member('a', -2, 3), member('b', 2, 3)];
    const quarter = createFormationPlan(
      members,
      { x: 0, z: 0 },
      { filesPerRank: 2, facingRadians: Math.PI / 2 },
      arena,
      [],
    );
    const half = createFormationPlan(
      members,
      { x: 0, z: 0 },
      { filesPerRank: 2, facingRadians: Math.PI },
      arena,
      [],
    );

    expect(sorted(quarter!.offsets)).toEqual([
      { x: 0, z: -0.5 },
      { x: 0, z: 0.5 },
    ]);
    expect(sorted(half!.offsets)).toEqual([
      { x: expect.closeTo(-0.5, 12), z: expect.closeTo(0, 12) },
      { x: expect.closeTo(0.5, 12), z: expect.closeTo(0, 12) },
    ]);
  });

  it('preserves explicit offset assignment in existing member order', () => {
    const members = [member('first', 2, 0), member('second', -2, 0)];
    const plan = createFormationPlanFromOffsets(
      members,
      { x: 5, z: 6 },
      [
        { x: 1, z: 0 },
        { x: -1, z: 0 },
      ],
      arena,
      [],
    );

    expect(plan).toBeDefined();
    expect(finish(plan!)).toEqual([
      { x: 6, z: 6 },
      { x: 4, z: 6 },
    ]);
    expect(plan!.offsets).toEqual([
      { x: 1, z: 0 },
      { x: -1, z: 0 },
    ]);
  });

  it('uses lexical entity IDs to stabilize equal-cost assignment ties', () => {
    const specification = { filesPerRank: 2, facingRadians: 0 };
    const forward = createFormationPlan(
      [member('bravo', 0, -1), member('alpha', 0, 1)],
      { x: 0, z: 0 },
      specification,
      arena,
      [],
    );
    const reversed = createFormationPlan(
      [member('alpha', 0, 1), member('bravo', 0, -1)],
      { x: 0, z: 0 },
      specification,
      arena,
      [],
    );

    expect(forward).toBeDefined();
    expect(reversed).toBeDefined();
    expect(forward!.offsets[0]).toEqual(reversed!.offsets[1]);
    expect(forward!.offsets[1]).toEqual(reversed!.offsets[0]);
  });

  it('plans a one-tick exact arrival for tiny nonzero movement', () => {
    const plan = createFormationPlanFromOffsets(
      [member('only', 0, 0)],
      { x: Number.EPSILON, z: 0 },
      [{ x: 0, z: 0 }],
      arena,
      [],
    );

    expect(nextFormationStep(plan!)).toEqual([{ x: Number.EPSILON, z: 0 }]);
    expect(acceptFormationStep(plan!)).toBe(true);
    expect(nextFormationStep(plan!)).toBeUndefined();
  });

  it('uses a safe radial expansion when dense simultaneous rotation would collide', () => {
    const members = [member('north', 0, 0.32), member('south', 0, -0.32)];
    const plan = createFormationPlan(
      members,
      { x: 0, z: 0 },
      { filesPerRank: 2, facingRadians: 0 },
      arena,
      [],
    );

    expect(plan).toBeDefined();
    const first = nextFormationStep(plan!)!;
    expect(Math.abs(first[0].z)).toBeGreaterThan(0.32);
    let before = members.map(({ position }) => position);
    let candidate: readonly GroundPointMeters[] | undefined;
    while ((candidate = nextFormationStep(plan!)) !== undefined) {
      expect(
        segmentsWithinDistance(
          { from: before[0], to: candidate[0] },
          { from: before[1], to: candidate[1] },
          CHARACTER_RADIUS_METERS * 2,
        ),
      ).toBe(false);
      before = [...candidate];
      acceptFormationStep(plan!);
    }
    expect(sorted(before)).toEqual([
      { x: -0.5, z: 0 },
      { x: 0.5, z: 0 },
    ]);
  });

  it('rejects unsafe static geometry instead of starting a plan', () => {
    const obstacles: ArenaObstacle[] = [
      {
        obstacleId: 'target-wall',
        boundsMeters: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 },
        heightMeters: 1,
      },
    ];
    expect(
      createFormationPlan(
        [member('a', -3, 0), member('b', -3, 1)],
        { x: 0, z: 0 },
        { filesPerRank: 2, facingRadians: 0 },
        arena,
        obstacles,
      ),
    ).toBeUndefined();
  });

  it('matches 100 members deterministically with bounded cubic work', () => {
    const members = Array.from({ length: 100 }, (_, index) =>
      member(`member-${index}`, (index % 10) * 1.2 - 5.4, Math.floor(index / 10) * 1.2 - 5.4),
    );
    const started = performance.now();
    const first = createFormationPlan(
      members,
      { x: 20, z: 20 },
      { filesPerRank: 7, facingRadians: 0.37 },
      arena,
      [],
    );
    const second = createFormationPlan(
      members,
      { x: 20, z: 20 },
      { filesPerRank: 7, facingRadians: 0.37 },
      arena,
      [],
    );

    expect(first).toBeDefined();
    expect(second?.offsets).toEqual(first!.offsets);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
