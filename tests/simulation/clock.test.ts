import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { BattleRate } from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';

describe('fixed battle clock', () => {
  it.each([1, 2, 4] as const)('schedules exactly 30 × %i ticks over a real second', (rate) => {
    const clock = new FixedTickScheduler(0, rate);
    let ticks = 0;
    for (let time = 10; time <= 1000; time += 10) ticks += clock.pulse(time).steps;
    expect(ticks).toBe(30 * rate);
  });

  it('is independent of the pulse partition when there is no overload', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<BattleRate>(1, 2, 4),
        fc.array(fc.integer({ min: 1, max: 50_000 }), { minLength: 1, maxLength: 200 }),
        (rate, intervals) => {
          const clock = new FixedTickScheduler(0, rate);
          let timestampMicroseconds = 0;
          let ticks = 0;
          for (const interval of intervals) {
            timestampMicroseconds += interval;
            const pulse = clock.pulse(timestampMicroseconds / 1000);
            expect(pulse.overloaded).toBe(false);
            ticks += pulse.steps;
          }
          expect(ticks).toBe(Math.floor((timestampMicroseconds * 30 * rate) / 1_000_000));
        },
      ),
      { seed: 319, numRuns: 100 },
    );
  });

  it('accepts rate transitions while paused without accumulated time debt', () => {
    const clock = new FixedTickScheduler(0);
    expect(clock.pulse(25).steps).toBe(0);
    clock.setRate(0, 25);
    expect(clock.pulse(200).steps).toBe(0);
    clock.setRate(4, 10_000);
    expect(clock.pulse(10_008).steps).toBe(0);
    expect(clock.pulse(10_009).steps).toBe(1);
    clock.setRate(1, 10_009);
    expect(clock.pulse(10_042).steps).toBe(0);
    expect(clock.pulse(10_043).steps).toBe(1);
  });

  it('discards hidden time and long unannounced suspension gaps', () => {
    const clock = new FixedTickScheduler(0, 2);
    expect(clock.pulse(17).steps).toBe(1);
    clock.setSuspended(true, 18);
    expect(clock.pulse(150).steps).toBe(0);
    expect(clock.pulse(60_000).steps).toBe(0);
    clock.setSuspended(false, 60_001);
    expect(clock.requestedRate).toBe(2);
    expect(clock.pulse(60_018).steps).toBe(1);
    const afterGap = clock.pulse(61_000);
    expect(afterGap).toMatchObject({ steps: 0, discontinuity: true, overloaded: false });
    expect(clock.pulse(61_017).steps).toBe(1);
  });

  it('caps work under overload and drops only whole-step wall-time debt', () => {
    const clock = new FixedTickScheduler(0, 4);
    expect(clock.pulse(200)).toMatchObject({ steps: 8, overloaded: true, discontinuity: false });
    expect(clock.pulse(201)).toMatchObject({ steps: 0, overloaded: false });
    expect(clock.pulse(210)).toMatchObject({ steps: 1, overloaded: false });
  });

  it('rejects invalid or backward timestamps without changing the baseline', () => {
    expect(() => new FixedTickScheduler(-0.0001)).toThrow(RangeError);
    const clock = new FixedTickScheduler(100);
    expect(() => clock.pulse(99)).toThrow(RangeError);
    expect(() => clock.setRate(0, Infinity)).toThrow(RangeError);
    expect(clock.requestedRate).toBe(1);
    expect(clock.pulse(134).steps).toBe(1);
  });
});
