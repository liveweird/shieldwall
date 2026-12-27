import { beforeAll, expect, it } from 'vitest';
import type { CommandOrder } from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import {
  createDraftScenario,
  DRAFT_DRIVER_ID,
  DRAFT_GROUP_ID,
  DRAFT_HORSE_ID,
  DRAFT_TARGET,
  DRAFT_VEHICLE_ID,
} from '../../packages/simulation/src/draftScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

it('matches coupled motion, braking and observations at equal ticks after pause', () => {
  const run = (rate: 1 | 2 | 4) => {
    const clock = new FixedTickScheduler(0, 0);
    const battleId = 'draft-clock';
    const session = new BattleSession(battleId, createDraftScenario(), createRapierSpatialQueries);
    const issue = (commandId: string, order: CommandOrder) => {
      expect(
        session.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId,
          issuerFactionId: 'reed',
          groupId: DRAFT_GROUP_ID,
          groupRevision: session.observe('reed').ownGroups[0].revision,
          order,
        }).status,
      ).toBe('accepted');
    };
    try {
      issue('harness', {
        kind: 'harness',
        driverEntityId: DRAFT_DRIVER_ID,
        horseEntityId: DRAFT_HORSE_ID,
        vehicleId: DRAFT_VEHICLE_ID,
      });
      session.advanceTicks(clock.pulse(150).steps);
      expect(session.tick).toBe(0);
      clock.setRate(rate, 150);
      for (let now = 155; session.tick < 330; now += 5) {
        const { steps } = clock.pulse(now);
        if (steps === 0) continue;
        session.advanceTicks(steps);
        if (session.tick === 75) issue('drive', { kind: 'move', destinationMeters: DRAFT_TARGET });
        if (session.tick === 195) issue('hold', { kind: 'hold' });
      }
      return session.exportTrace();
    } finally {
      session.dispose();
    }
  };

  const normal = run(1);
  expect(normal.commands.map(({ outcome }) => outcome.status)).toEqual([
    'executed',
    'executed',
    'executed',
  ]);
  expect(normal.finalVehicles?.[0].speedMetersPerSecond).toBe(0);
  expect(normal.finalVehicles?.[0].positionMeters.z).toBeLessThan(9);
  expect(run(2)).toEqual(normal);
  expect(run(4)).toEqual(normal);
});
