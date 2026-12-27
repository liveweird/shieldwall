import { describe, expect, it, vi } from 'vitest';

import { AiRouteMemo } from '../../packages/simulation/src/aiRouteMemo.js';
import type { MovementPlanningQueries, Segment } from '../../packages/simulation/src/spatial.js';

function navigation(
  route: MovementPlanningQueries['route'] = (_start, destination) => [{ ...destination }],
): MovementPlanningQueries {
  return {
    route: vi.fn(route),
    sweepIsClear: vi.fn(() => true),
  };
}

const START = { x: 1, z: 2 };
const DESTINATION = { x: 8, z: 9 };
const OFFSETS = [{ x: 0, z: 0 }];

describe('AI route memo', () => {
  it('reuses and promotes the immediately prior completed decision', () => {
    const source = navigation();
    const memo = new AiRouteMemo();

    memo.beginDecision(source, 0, 1).route(START, DESTINATION, OFFSETS);
    memo.completeDecision(true);
    memo.beginDecision(source, 0, 11).route(START, DESTINATION, OFFSETS);
    memo.completeDecision(true);
    memo.beginDecision(source, 0, 21).route(START, DESTINATION, OFFSETS);

    expect(source.route).toHaveBeenCalledTimes(1);
  });

  it('expires skipped intervals and invalidates empty decisions and cleared state', () => {
    const source = navigation();
    const memo = new AiRouteMemo();
    const query = (tick: number) => {
      const current = memo.beginDecision(source, 0, tick);
      current.route(START, DESTINATION, OFFSETS);
      return current;
    };

    query(1);
    memo.completeDecision(true);
    query(21);
    memo.completeDecision(true);
    query(31);
    memo.completeDecision(false);
    query(41);
    memo.completeDecision(true);
    memo.clear();
    query(51);

    expect(source.route).toHaveBeenCalledTimes(4);
  });

  it('invalidates when navigation identity or normalized wetness changes', () => {
    const first = navigation();
    const second = navigation();
    const memo = new AiRouteMemo();

    memo.beginDecision(first, 0, 1).route(START, DESTINATION, OFFSETS);
    memo.completeDecision(true);
    memo.beginDecision(second, 0, 11).route(START, DESTINATION, OFFSETS);
    memo.completeDecision(true);
    memo.beginDecision(second, 0.02, 21).route(START, DESTINATION, OFFSETS);

    expect(first.route).toHaveBeenCalledTimes(1);
    expect(second.route).toHaveBeenCalledTimes(2);
  });

  it('keys ordered coordinates and offsets exactly, including negative zero', () => {
    const source = navigation();
    const memo = new AiRouteMemo();

    const first = memo.beginDecision(source, 0, 1);
    first.route(START, DESTINATION, [
      { x: -0, z: 1 },
      { x: 2, z: 3 },
    ]);
    memo.completeDecision(true);

    const reordered = memo.beginDecision(source, 0, 11);
    reordered.route(START, DESTINATION, [
      { x: 2, z: 3 },
      { x: -0, z: 1 },
    ]);
    reordered.route(START, DESTINATION, [
      { x: 0, z: 1 },
      { x: 2, z: 3 },
    ]);

    expect(source.route).toHaveBeenCalledTimes(3);
  });

  it('stores detached results, returns fresh hit copies, and preserves undefined and empty routes', () => {
    const result = [{ x: 4, z: 5 }];
    const source = navigation((_start, destination) => {
      if (destination.x === 0) return undefined;
      if (destination.x === 1) return [];
      return result;
    });
    const memo = new AiRouteMemo();
    const first = memo.beginDecision(source, 0, 1);
    const returned = first.route(START, { x: 2, z: 0 }, OFFSETS)!;
    first.route(START, { x: 0, z: 0 }, OFFSETS);
    first.route(START, { x: 1, z: 0 }, OFFSETS);
    memo.completeDecision(true);
    returned[0].x = 99;
    result[0].z = 99;

    const second = memo.beginDecision(source, 0, 11);
    const firstHit = second.route(START, { x: 2, z: 0 }, OFFSETS)!;
    const undefinedHit = second.route(START, { x: 0, z: 0 }, OFFSETS);
    const emptyHit = second.route(START, { x: 1, z: 0 }, OFFSETS);
    firstHit[0].x = 88;
    const secondHit = second.route(START, { x: 2, z: 0 }, OFFSETS)!;

    expect(source.route).toHaveBeenCalledTimes(3);
    expect(firstHit).toEqual([{ x: 88, z: 5 }]);
    expect(secondHit).toEqual([{ x: 4, z: 5 }]);
    expect(undefinedHit).toBeUndefined();
    expect(emptyHit).toEqual([]);
    expect(emptyHit).not.toBe(result);
  });

  it('delegates sweeps and isolates controller-owned instances', () => {
    const source = navigation();
    const first = new AiRouteMemo();
    const second = new AiRouteMemo();
    const sweep: Segment = { from: START, to: DESTINATION };

    const firstQueries = first.beginDecision(source, 0, 1);
    expect(firstQueries.sweepIsClear(sweep)).toBe(true);
    firstQueries.route(START, DESTINATION, OFFSETS);
    first.completeDecision(true);
    second.beginDecision(source, 0, 11).route(START, DESTINATION, OFFSETS);

    expect(source.sweepIsClear).toHaveBeenCalledWith(sweep);
    expect(source.route).toHaveBeenCalledTimes(2);
  });
});
