import { describe, expect, it } from 'vitest';

import { runProjectileSweep } from '../../src/prototype/physics/index.js';

describe('projectile sweep', () => {
  it('detects a thin Rapier obstacle crossed within one high-speed step', async () => {
    const result = await runProjectileSweep();

    expect(result.travelMeters).toBe(15);
    expect(result.hit).toBe(true);
    expect(result.timeOfImpact).not.toBeNull();
    expect(result.timeOfImpact!).toBeGreaterThan(0);
    expect(result.timeOfImpact!).toBeLessThan(1);
    expect(result.impactDistanceMeters!).toBeGreaterThan(4.8);
    expect(result.impactDistanceMeters!).toBeLessThan(5.1);
  });
});
