import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import {
  createFerryCargoScenario,
  FERRY_CARGO_ID,
} from '../../packages/simulation/src/ferryCargoScenario.js';
import { createFerryFireScenario } from '../../packages/simulation/src/ferryFireScenario.js';
import { FERRY_ID, FERRY_SOUTH_LANDING_ID } from '../../packages/simulation/src/ferryScenario.js';

const scenario = createFerryFireScenario();
const transport = scenario.waterTransport!;
const initialization = transport.vessels[0];
const landing = transport.landings[0];
const wreck = {
  vesselId: FERRY_ID,
  factionId: initialization.factionId,
  profileId: initialization.profileId,
  corridorId: initialization.corridorId,
  positionMeters: landing.berthPositionMeters,
  facingRadians: landing.facingRadians,
  speedMetersPerSecond: 0,
  phase: 'docked',
  landingId: FERRY_SOUTH_LANDING_ID,
  moored: true,
  integrityFraction: 0,
  status: 'destroyed',
};

describe('ferry fire contracts', () => {
  it('requires a moored hull, positive starting integrity and shared fire in this ruleset', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    for (const vessel of [
      { ...initialization, moored: false },
      { ...initialization, moored: undefined },
      { ...initialization, initialIntegrityFraction: undefined },
      { ...initialization, initialIntegrityFraction: 0 },
    ]) {
      expect(() =>
        parseScenario({ ...scenario, waterTransport: { ...transport, vessels: [vessel] } }),
      ).toThrow(ContractError);
    }
    expect(() => parseScenario({ ...scenario, fire: undefined })).toThrow(ContractError);
    expect(() =>
      parseScenario({ ...createFerryCargoScenario(), waterTransport: transport }),
    ).toThrow(ContractError);
  });

  it('requires coherent hull status and integrity in fire trace diagnostics', () => {
    const trace = {
      schemaVersion: 1,
      battleId: 'fire-contract',
      build: scenario.rulesetId,
      rulesetId: scenario.rulesetId,
      seed: scenario.seed,
      initialScenario: scenario,
      commands: [],
      finalTick: 1_100,
      finalFerries: [wreck],
      finalFerryCargo: {
        cargoId: FERRY_CARGO_ID,
        factionId: 'reed',
        massKilograms: 96,
        location: { kind: 'aboard', vesselId: FERRY_ID },
      },
    };
    expect(parseReplayTrace(trace)).toEqual(trace);
    for (const state of [
      { ...wreck, status: 'intact' },
      { ...wreck, integrityFraction: 0.1 },
      { ...wreck, integrityFraction: undefined },
      { ...wreck, speedMetersPerSecond: 2.4 },
    ]) {
      expect(() => parseReplayTrace({ ...trace, finalFerries: [state] })).toThrow(ContractError);
    }
    expect(() => parseReplayTrace({ ...trace, rulesetId: 'l02-ferry-cargo-v1' })).toThrow(
      ContractError,
    );
  });

  it('allows remembered wreck status without exposing the private current hull state', () => {
    const contact = {
      vesselId: wreck.vesselId,
      factionId: wreck.factionId,
      profileId: wreck.profileId,
      positionMeters: wreck.positionMeters,
      facingRadians: wreck.facingRadians,
      speedMetersPerSecond: 0,
      observedTick: 960,
      visibility: 'last-known',
      status: 'destroyed',
    };
    const observation = {
      schemaVersion: 1,
      battleId: 'fire-contract',
      scenarioId: scenario.scenarioId,
      rulesetId: scenario.rulesetId,
      factionId: 'hill',
      tick: 1_100,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [],
      ferryLandings: transport.landings,
      ferryCorridors: transport.corridors,
      ferryContacts: [contact],
      ferryCargoContacts: [],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() =>
      parseFactionObservation({
        ...observation,
        ferryContacts: [{ ...contact, ownState: wreck }],
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({ ...observation, rulesetId: 'l02-ferry-cargo-v1' }),
    ).toThrow(ContractError);
  });
});
