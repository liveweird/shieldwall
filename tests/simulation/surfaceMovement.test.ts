import { describe, expect, it } from 'vitest';
import { createRaisedDeckScenario } from '../../packages/simulation/src/raisedDeckScenario.js';
import {
  advanceSupportedStep,
  StairReservationTable,
  supportedSweepsConflict,
} from '../../packages/simulation/src/surfaceMovement.js';
import {
  GROUND_SUPPORT_ID,
  WalkableStructureGeometry,
} from '../../packages/simulation/src/walkableStructure.js';

function geometry() {
  const scenario = createRaisedDeckScenario();
  return new WalkableStructureGeometry(scenario.walkableStructure!, scenario.arenaBoundsMeters);
}

describe('L10 authoritative singleton surface motion', () => {
  it('uses true three-dimensional allowance and changes support only at landings', () => {
    const model = geometry();
    const ground = { supportId: GROUND_SUPPORT_ID, positionMeters: { x: 0, y: 0, z: -11 } };
    const deck = { supportId: 'raised-platform', positionMeters: { x: 0, y: 3, z: 0 } };
    const route = model.route(ground, deck, 0.32)!;

    const approach = advanceSupportedStep(model, ground, route[0], 10);
    expect(approach).toMatchObject({
      position: { supportId: GROUND_SUPPORT_ID, positionMeters: { x: 0, y: 0, z: -9 } },
      distanceMeters: 2,
      arrived: true,
    });
    const transition = advanceSupportedStep(model, approach.position, route[1], 0);
    expect(transition).toMatchObject({
      position: { supportId: 'raised-stairs', positionMeters: { x: 0, y: 0, z: -9 } },
      distanceMeters: 0,
      arrived: true,
    });

    const stairLength = Math.hypot(6, 3);
    const halfway = advanceSupportedStep(model, transition.position, route[2], stairLength / 2);
    expect(halfway.position).toEqual({
      supportId: 'raised-stairs',
      positionMeters: { x: 0, y: 1.5, z: -6 },
    });
    expect(halfway.distanceMeters).toBeCloseTo(stairLength / 2, 12);
    expect(halfway.arrived).toBe(false);
    expect(advanceSupportedStep(model, halfway.position, route[2], stairLength / 2)).toMatchObject({
      position: {
        supportId: 'raised-stairs',
        positionMeters: { x: 0, y: 3, z: -3 },
      },
      arrived: true,
    });
    expect(() => advanceSupportedStep(model, ground, route[3], 100)).toThrow(/shared landing/);
  });

  it('separates simultaneous occupancy by both horizontal and vertical clearance', () => {
    const ground = { from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } };
    const deck = { from: { x: 0, y: 3, z: 0 }, to: { x: 0, y: 3, z: 0 } };
    expect(supportedSweepsConflict(ground, deck, 0.64, 1.8)).toBe(false);
    expect(
      supportedSweepsConflict(
        ground,
        { from: { x: 0, y: 1, z: 0 }, to: { x: 0, y: 1, z: 0 } },
        0.64,
        1.8,
      ),
    ).toBe(true);
    expect(
      supportedSweepsConflict(
        { from: { x: -1, y: 0, z: 0 }, to: { x: 1, y: 0, z: 0 } },
        { from: { x: 1, y: 3, z: 0 }, to: { x: -1, y: 3, z: 0 } },
        0.64,
        1.8,
      ),
    ).toBe(false);
    expect(
      supportedSweepsConflict(
        { from: { x: -1, y: 0, z: 0 }, to: { x: 1, y: 2, z: 0 } },
        { from: { x: 1, y: 2, z: 0 }, to: { x: -1, y: 0, z: 0 } },
        0.64,
        1.8,
      ),
    ).toBe(true);
  });

  it('arbitrates by identifier, retains holds, reverses the owner, and resumes a waiter', () => {
    const table = new StairReservationTable(['raised-stairs']);
    expect(
      table.resolve(10, [
        { entityId: 'walker-b', connectionId: 'raised-stairs', direction: 'up' },
        { entityId: 'walker-a', connectionId: 'raised-stairs', direction: 'down' },
      ]),
    ).toEqual([
      {
        entityId: 'walker-a',
        connectionId: 'raised-stairs',
        direction: 'down',
        status: 'advance',
      },
      {
        entityId: 'walker-b',
        connectionId: 'raised-stairs',
        direction: 'up',
        status: 'hold',
      },
    ]);
    expect(table.snapshot).toEqual([
      {
        entityId: 'walker-a',
        connectionId: 'raised-stairs',
        direction: 'down',
        reservedTick: 10,
        changedTick: 10,
      },
    ]);

    expect(
      table.resolve(11, [
        { entityId: 'walker-a', connectionId: 'raised-stairs', direction: 'up' },
        { entityId: 'walker-b', connectionId: 'raised-stairs', direction: 'up' },
      ]),
    ).toEqual([
      expect.objectContaining({ entityId: 'walker-a', status: 'reverse' }),
      expect.objectContaining({ entityId: 'walker-b', status: 'hold' }),
    ]);
    expect(table.snapshot[0]).toMatchObject({ direction: 'up', changedTick: 11 });

    expect(
      table.resolve(12, [
        {
          entityId: 'walker-a',
          connectionId: 'raised-stairs',
          direction: 'up',
          release: true,
        },
        { entityId: 'walker-b', connectionId: 'raised-stairs', direction: 'up' },
      ]),
    ).toEqual([
      expect.objectContaining({ entityId: 'walker-a', status: 'released' }),
      expect.objectContaining({ entityId: 'walker-b', status: 'advance' }),
    ]);
    expect(table.resolve(13, [])).toEqual([]);
    expect(table.snapshot[0]).toMatchObject({ entityId: 'walker-b', reservedTick: 12 });
    expect(table.releaseEntity('walker-b')).toHaveLength(1);
    expect(table.snapshot).toEqual([]);
  });
});
