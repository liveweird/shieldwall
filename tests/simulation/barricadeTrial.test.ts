import { beforeAll, expect, it } from 'vitest';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { measureBarricadeTrial } from '../../scripts/qualification/barricade.js';

beforeAll(async () => {
  await initializeRapier();
});

it('changes the actual approach for the matched player order and the live Hill CPU', () => {
  const { report: open } = measureBarricadeTrial('open');
  const { report: barricaded } = measureBarricadeTrial('barricaded');

  expect(open.openingSight).toEqual(barricaded.openingSight);
  expect(open.openingSight.hillVisibleEnemies).toBeGreaterThan(0);
  expect(open.movement.crossingX).toBeCloseTo(0, 1);
  expect(barricaded.movement.arrivalTick).toBeGreaterThan(open.movement.arrivalTick!);
  expect(barricaded.movement.minimumSideClearanceMeters).toBeGreaterThan(0);
  expect(barricaded.movement.finalCentroid.x).toBeCloseTo(open.movement.finalCentroid.x, 0);
  expect(barricaded.movement.finalCentroid.z).toBeCloseTo(open.movement.finalCentroid.z, 0);

  for (const { live, movement } of [open, barricaded]) {
    expect(live.firstMoveCommand).toMatchObject({
      boundFactionId: 'hill',
      origin: 'ai',
      outcome: { status: 'executed' },
    });
    expect(live.crossingTick).toBeGreaterThan(0);
    expect(live.replay).toBe('exact');
    expect(movement.replay).toBe('exact');
  }
  expect(open.live.crossingX).toBeCloseTo(0, 1);
  expect(barricaded.live.minimumSideClearanceMeters).toBeGreaterThan(0);
}, 60_000);
