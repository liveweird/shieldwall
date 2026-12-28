import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type PackDeliveryDefinition,
  type ReplayTrace,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import { createDromedaryScenario } from '../../packages/simulation/src/dromedaryScenario.js';
import { PACK_DELIVERY_RULESET_ID } from '../../packages/simulation/src/rulesets.js';

const yard = createDromedaryScenario('wide');
const camel = yard.animals![0];
const packDelivery: PackDeliveryDefinition = {
  camelId: camel.entityId,
  handlerId: yard.entities[0].entityId,
  cargoId: 'water-packs',
  leftMassKg: 45,
  rightMassKg: 45,
  source: {
    camelPositionMeters: { x: 0, z: -8 },
    handlerPositionMeters: { x: 0, z: -5 },
    packPositionMeters: { x: 3, z: -8 },
    facingRadians: 0,
  },
  destination: {
    camelPositionMeters: { x: 0, z: 8 },
    handlerPositionMeters: { x: 0, z: 11 },
    packPositionMeters: { x: 3, z: 8 },
    facingRadians: 0,
  },
  routeMeters: [],
};
const scenario: Scenario = { ...yard, rulesetId: PACK_DELIVERY_RULESET_ID, packDelivery };

describe('pack delivery contract', () => {
  it('requires an opt-in delivery definition and positive bounded masses for both sides', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(() => parseScenario({ ...yard, packDelivery })).toThrow(ContractError);
    expect(() => parseScenario({ ...scenario, packDelivery: undefined })).toThrow(ContractError);
    expect(() => parseScenario({ ...scenario, animals: [] })).toThrow(ContractError);
    expect(() =>
      parseScenario({ ...scenario, animals: [camel, { ...camel, entityId: 'other-camel' }] }),
    ).toThrow(ContractError);
    for (const rightMassKg of [undefined, 0, 45.01]) {
      expect(() =>
        parseScenario({ ...scenario, packDelivery: { ...packDelivery, rightMassKg } }),
      ).toThrow(ContractError);
    }
  });

  it('gates visual contacts by ruleset and excludes authoritative delivery fields', () => {
    const contact = {
      entityId: camel.entityId,
      profileId: camel.profileId,
      species: 'dromedary',
      body: {
        withersHeightMeters: 1.82,
        torsoLengthMeters: 2.25,
        shoulderWidthMeters: 0.58,
        pelvisWidthMeters: 0.62,
        clearanceRadiusMeters: 1.65,
      },
      positionMeters: camel.positionMeters,
      facingRadians: camel.facingRadians,
      activity: 'resting',
      gait: 'stand',
      speedMetersPerSecond: 0,
      observedTick: 30,
      visibility: 'visible',
      packGear: { posture: 'kneeling', loaded: false },
    };
    const observation = {
      schemaVersion: 1,
      scenarioId: scenario.scenarioId,
      rulesetId: scenario.rulesetId,
      battleId: 'pack-delivery-contract',
      factionId: 'reed',
      tick: 30,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [],
      animalContacts: [contact],
      groundPackContacts: [
        {
          cargoId: packDelivery.cargoId,
          positionMeters: { ...packDelivery.source.packPositionMeters, y: 0 },
          observedTick: 27,
          visibility: 'last-seen',
        },
      ],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() =>
      parseFactionObservation({
        ...observation,
        animalContacts: [{ ...contact, packGear: undefined }],
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({ ...observation, groundPackContacts: undefined }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...observation,
        rulesetId: yard.rulesetId,
        groundPackContacts: undefined,
      }),
    ).toThrow(ContractError);
    expect(() => parseFactionObservation({ ...observation, packDelivery })).toThrow(ContractError);
  });

  it('requires the private pack state only in opted-in replay traces', () => {
    const trace: ReplayTrace = {
      schemaVersion: 1,
      battleId: 'pack-delivery-contract',
      rulesetId: scenario.rulesetId,
      build: scenario.rulesetId,
      seed: scenario.seed,
      initialScenario: scenario,
      commands: [],
      finalTick: 30,
      finalAnimals: [],
      finalPackDelivery: {
        phase: 'loading',
        location: 'source',
        led: true,
        posture: 'kneeling',
        clearTicks: 30,
        routeIndex: 0,
      },
    };
    expect(parseReplayTrace(trace)).toEqual(trace);
    expect(() => parseReplayTrace({ ...trace, finalPackDelivery: undefined })).toThrow(
      ContractError,
    );
    expect(() =>
      parseReplayTrace({ ...trace, rulesetId: yard.rulesetId, initialScenario: yard }),
    ).toThrow(ContractError);
  });
});
