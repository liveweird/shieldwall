import { describe, expect, it } from 'vitest';
import {
  ballisticStep,
  disperseVelocity,
  lowArcVelocity,
} from '../../packages/simulation/src/ballistics.js';

const origin = { x: 0, y: 1.3, z: 0 };

describe('S16 ballistic math', () => {
  it.each([10, 25, 50, 80])('solves a low arc to a fixed aim point %im away', (distance) => {
    const target = { x: 0, y: 1.18, z: distance };
    const velocity = lowArcVelocity(origin, target, 45)!;
    expect(velocity).toBeDefined();
    const duration = distance / velocity.z;
    const flight = ballisticStep(origin, velocity, duration);
    expect(flight.position.z).toBeCloseTo(distance, 10);
    expect(flight.position.y).toBeCloseTo(target.y, 10);
  });

  it('rejects an unreachable or coincident aim point and has no steering after release', () => {
    expect(lowArcVelocity(origin, { x: 0, y: 1.18, z: 300 }, 45)).toBeUndefined();
    expect(lowArcVelocity(origin, origin, 45)).toBeUndefined();
    const velocity = lowArcVelocity(origin, { x: 0, y: 1.18, z: 25 }, 45)!;
    const dispersed = disperseVelocity(velocity, 0.02, -0.01);
    expect(Math.hypot(dispersed.x, dispersed.y, dispersed.z)).toBeCloseTo(45, 10);
    expect(dispersed.x).toBeGreaterThan(0);
  });

  it('integrates fixed gravity consistently across swept substeps', () => {
    const velocity = { x: 2, y: 3, z: 45 };
    const whole = ballisticStep(origin, velocity, 1 / 30);
    let state = { position: origin, velocity };
    for (let step = 0; step < 4; step += 1)
      state = ballisticStep(state.position, state.velocity, 1 / 120);
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(state.position[axis]).toBeCloseTo(whole.position[axis], 10);
      expect(state.velocity[axis]).toBeCloseTo(whole.velocity[axis], 10);
    }
  });
});
