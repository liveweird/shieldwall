import { beforeAll, expect, it } from 'vitest';
import type { VehicleReplayState } from '../../packages/contracts/src/index.js';
import { createDraftScenario } from '../../packages/simulation/src/draftScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import {
  COMBINED_SKIRMISH_RULESET_ID,
  DRAFT_TRANSPORT_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { vehicleSightConditions } from '../../packages/simulation/src/vehicleSight.js';

beforeAll(initializeRapier);

it('uses current oriented vehicle cover and lowers it after destruction', () => {
  const vehicle: VehicleReplayState = {
    vehicleId: 'draft-carriage',
    factionId: 'reed',
    profileId: 'carriage-v1',
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    speedMetersPerSecond: 0,
    cargoMassKilograms: 180,
    cargoConditionFraction: 1,
    integrityFraction: 1,
    status: 'intact',
  };
  const from = { x: -3, y: 0.8, z: 1 };
  const to = { x: 3, y: 0.8, z: 1 };
  const original = vehicleSightConditions([vehicle])!;
  expect(original.blocksVision(from, to)).toBe(true);
  expect(original.blocksVision(from, { x: 0, y: 0.8, z: 0 })).toBe(false);
  expect(
    vehicleSightConditions([{ ...vehicle, facingRadians: Math.PI / 2 }])!.blocksVision(from, to),
  ).toBe(false);
  const wreck = vehicleSightConditions([
    { ...vehicle, integrityFraction: 0, status: 'destroyed' },
  ])!;
  expect(wreck.blocksVision(from, to)).toBe(false);
  expect(wreck.blocksVision({ ...from, y: 0.2 }, { ...to, y: 0.2 })).toBe(true);
  expect(original.blocksVision(from, to)).toBe(true);
});

it.each([DRAFT_TRANSPORT_RULESET_ID, COMBINED_SKIRMISH_RULESET_ID])(
  'screens opposing warriors and neutral animals in the first %s observation',
  (rulesetId) => {
    const scenario = createDraftScenario('carriage-v1');
    scenario.rulesetId = rulesetId;
    if (rulesetId === COMBINED_SKIRMISH_RULESET_ID) scenario.dogHandlers = [];
    scenario.entities[0].positionMeters = { x: 0, y: 0, z: 8 };
    scenario.entities[1].positionMeters = { x: 0, y: 0, z: 14.5 };
    scenario.entities[1].facingRadians = Math.PI;
    scenario.animals![0].positionMeters = { x: 5, y: 0, z: 9 };
    scenario.animals!.push({
      entityId: 'screened-dog',
      profileId: 'dog-v1',
      positionMeters: { x: 0, y: 0, z: 6 },
      facingRadians: 0,
    });

    const screened = new BattleSession('vehicle-cover', scenario, createRapierSpatialQueries);
    const open = new BattleSession(
      'vehicle-cover-control',
      { ...scenario, vehicles: [] },
      createRapierSpatialQueries,
    );
    try {
      const control = open.observe('hill');
      expect(control.enemyContacts).toHaveLength(1);
      expect(control.animalContacts).toContainEqual(
        expect.objectContaining({ entityId: 'screened-dog', visibility: 'visible' }),
      );
      const observation = screened.observe('hill');
      expect(observation.tick).toBe(0);
      expect(observation.enemyContacts).toEqual([]);
      expect(observation.animalContacts?.map(({ entityId }) => entityId)).not.toContain(
        'screened-dog',
      );
      expect(observation.vehicleContacts).toMatchObject([{ visibility: 'visible' }]);
    } finally {
      screened.dispose();
      open.dispose();
    }
  },
);
