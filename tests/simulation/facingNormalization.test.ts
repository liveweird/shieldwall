import { describe, expect, it } from 'vitest';

import { normalizedTravelFacing } from '../../packages/simulation/src/session.js';

describe('travel-facing normalization', () => {
  it('canonicalizes a finite negative angle that rounds up to one full turn', () => {
    const from = { x: 0, z: 0 };
    const to = { x: -Number.MIN_VALUE, z: 1 };
    const rawFacing = Math.atan2(to.x - from.x, to.z - from.z);

    expect(rawFacing).toBeLessThan(0);
    expect(rawFacing + Math.PI * 2).toBe(Math.PI * 2);
    expect(normalizedTravelFacing(from, to)).toBe(0);
  });

  it('preserves ordinary wrapped travel angles', () => {
    expect(normalizedTravelFacing({ x: 0, z: 0 }, { x: -1, z: 0 })).toBe((Math.PI * 3) / 2);
  });
});
