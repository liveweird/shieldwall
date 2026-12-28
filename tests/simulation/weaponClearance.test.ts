import { describe, expect, it } from 'vitest';
import { obstacleContact, type Segment3 } from '../../packages/simulation/src/meleeGeometry.js';
import { weaponClearanceSegments } from '../../packages/simulation/src/weaponClearance.js';

const delivery: Segment3 = { from: { x: 2, y: 1.25, z: 3 }, to: { x: 2, y: 1.25, z: 4 } };

describe('L13 weapon clearance path', () => {
  it('uses the committed line for a thrust and a wider pre-delivery path for the axe', () => {
    expect(weaponClearanceSegments('spear', delivery)).toEqual([]);
    const sword = weaponClearanceSegments('sword', delivery);
    const axe = weaponClearanceSegments('axe', delivery);
    expect(sword.at(-1)?.to).toEqual(delivery.to);
    expect(axe.at(-1)?.to).toEqual(delivery.to);
    expect(axe[0].to.x).toBeGreaterThan(sword[0].to.x);
    for (const { from, to } of [...sword, ...axe]) {
      for (const point of [from, to]) {
        expect(
          Math.hypot(point.x - delivery.from.x, point.z - delivery.from.z),
        ).toBeLessThanOrEqual(1.00000000001);
        expect(point.y).toBe(1.25);
      }
    }
  });

  it('catches a side obstacle in the wider sweep while the thrust and narrower swing clear', () => {
    const obstacle = {
      obstacleId: 'side-post',
      boundsMeters: { minX: 2.71, maxX: 2.9, minZ: 3.46, maxZ: 3.6 },
      heightMeters: 1.65,
    };
    expect(obstacleContact(delivery, obstacle)).toBeUndefined();
    expect(
      weaponClearanceSegments('sword', delivery).some((span) => obstacleContact(span, obstacle)),
    ).toBe(false);
    expect(
      weaponClearanceSegments('axe', delivery).some((span) => obstacleContact(span, obstacle)),
    ).toBe(true);
  });
});
