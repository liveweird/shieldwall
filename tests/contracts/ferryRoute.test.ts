import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseFactionObservation,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import { createFerryCargoScenario } from '../../packages/simulation/src/ferryCargoScenario.js';
import { createFerryRouteScenario } from '../../packages/simulation/src/ferryRouteScenario.js';
import {
  FERRY_CREW_ID,
  FERRY_NORTH_LANDING_ID,
} from '../../packages/simulation/src/ferryScenario.js';

const scenario = createFerryRouteScenario();
const water = scenario.waterTransport!;
const [corridor] = water.corridors;
const [vessel] = water.vessels;
const contact = {
  vesselId: vessel.vesselId,
  factionId: vessel.factionId,
  profileId: vessel.profileId,
  positionMeters: { x: 7, y: 0, z: 10 },
  facingRadians: 2,
  speedMetersPerSecond: 0,
  observedTick: 360,
  visibility: 'visible',
};
const state = {
  vesselId: vessel.vesselId,
  factionId: vessel.factionId,
  profileId: vessel.profileId,
  corridorId: vessel.corridorId,
  positionMeters: contact.positionMeters,
  facingRadians: contact.facingRadians,
  speedMetersPerSecond: 0,
  phase: 'crossing',
  destinationLandingId: FERRY_NORTH_LANDING_ID,
  routeLegIndex: 2,
  manifest: {
    groupId: FERRY_CREW_ID,
    groupRevision: 1,
    memberIds: scenario.groups[0].memberIds,
    passengerMassKilograms: 156.7,
    phase: 'aboard',
  },
};

describe('ferry route contracts', () => {
  it('requires an authored waypoint list exclusively in the route ruleset', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    const cargo = createFerryCargoScenario();
    for (const waypointsMeters of [undefined, [], Array(9).fill(corridor.waypointsMeters![0])]) {
      expect(() =>
        parseScenario({
          ...scenario,
          waterTransport: { ...water, corridors: [{ ...corridor, waypointsMeters }] },
        }),
      ).toThrow(ContractError);
    }
    expect(() =>
      parseScenario({
        ...cargo,
        waterTransport: { ...cargo.waterTransport!, corridors: [corridor] },
      }),
    ).toThrow(ContractError);
  });

  it('requires a target index underway and forbids route progress in direct ferry observations', () => {
    const observation = {
      schemaVersion: 1,
      battleId: 'route-contract',
      scenarioId: scenario.scenarioId,
      rulesetId: scenario.rulesetId,
      factionId: 'reed',
      tick: 360,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [],
      ferryLandings: water.landings,
      ferryCorridors: water.corridors,
      ferryContacts: [{ ...contact, ownState: state }],
      ferryCargoContacts: [],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() =>
      parseFactionObservation({
        ...observation,
        ferryContacts: [{ ...contact, ownState: { ...state, routeLegIndex: undefined } }],
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...observation,
        rulesetId: 'l02-ferry-cargo-v1',
        ferryCorridors: createFerryCargoScenario().waterTransport!.corridors,
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...observation,
        ferryContacts: [
          {
            ...contact,
            ownState: {
              ...state,
              phase: 'docked',
              landingId: FERRY_NORTH_LANDING_ID,
              destinationLandingId: undefined,
            },
          },
        ],
      }),
    ).toThrow(ContractError);
  });
});
