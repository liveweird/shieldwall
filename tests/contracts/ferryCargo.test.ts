import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseCommand,
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type FerryCargoState,
} from '../../packages/contracts/src/index.js';
import {
  createFerryCargoScenario,
  FERRY_CARGO_ID,
} from '../../packages/simulation/src/ferryCargoScenario.js';
import {
  createFerryScenario,
  FERRY_CREW_ID,
  FERRY_ID,
  FERRY_NORTH_LANDING_ID,
} from '../../packages/simulation/src/ferryScenario.js';

const scenario = createFerryCargoScenario();
const cargo = scenario.ferryCargo!;
const water = scenario.waterTransport!;
const state: FerryCargoState = {
  cargoId: FERRY_CARGO_ID,
  factionId: 'reed',
  massKilograms: cargo.massKilograms,
  location: { kind: 'aboard', vesselId: FERRY_ID },
  transfer: {
    action: 'unload',
    phase: 'awaiting-shore',
    vesselId: FERRY_ID,
    landingId: FERRY_NORTH_LANDING_ID,
    groupId: FERRY_CREW_ID,
    groupRevision: 1,
  },
};
const contact = {
  cargoId: FERRY_CARGO_ID,
  factionId: 'reed',
  positionMeters: { x: 0, y: 0.35, z: -4 },
  observedTick: 400,
  visibility: 'visible',
  ownState: state,
};

describe('ferry cargo contracts', () => {
  it('requires authored cargo data exclusively in the cargo ruleset', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(() => parseScenario({ ...scenario, ferryCargo: undefined })).toThrow(ContractError);
    expect(() => parseScenario({ ...createFerryScenario(), ferryCargo: cargo })).toThrow(
      ContractError,
    );
    expect(() =>
      parseScenario({ ...scenario, ferryCargo: { ...cargo, massKilograms: 321 } }),
    ).toThrow(ContractError);
    expect(() =>
      parseScenario({ ...scenario, ferryCargo: { ...cargo, shoreSlots: [cargo.shoreSlots[0]] } }),
    ).toThrow(ContractError);
  });

  it('keeps cargo authority in the standard group command envelope', () => {
    const command = {
      schemaVersion: 1,
      battleId: 'cargo-contract',
      commandId: 'load-crate',
      issuerFactionId: 'reed',
      groupId: FERRY_CREW_ID,
      groupRevision: 1,
      order: { kind: 'load-ferry-cargo', vesselId: FERRY_ID, cargoId: FERRY_CARGO_ID },
    };
    expect(parseCommand(command)).toEqual(command);
    expect(() =>
      parseCommand({ ...command, order: { ...command.order, cargoId: undefined } }),
    ).toThrow(ContractError);
    expect(() =>
      parseCommand({ ...command, order: { ...command.order, landingId: FERRY_NORTH_LANDING_ID } }),
    ).toThrow(ContractError);
  });

  it('requires a single authoritative location and a coherent cargo transfer phase', () => {
    const north = water.landings[1];
    const trace = {
      schemaVersion: 1,
      battleId: 'cargo-contract',
      build: scenario.rulesetId,
      rulesetId: scenario.rulesetId,
      seed: scenario.seed,
      initialScenario: scenario,
      commands: [],
      finalTick: 400,
      finalFerryCargo: state,
      finalFerries: [
        {
          ...water.vessels[0],
          landingId: north.landingId,
          positionMeters: north.berthPositionMeters,
          facingRadians: north.facingRadians,
          speedMetersPerSecond: 0,
          phase: 'docked',
        },
      ],
    };
    expect(parseReplayTrace(trace)).toEqual(trace);
    expect(() => parseReplayTrace({ ...trace, finalFerryCargo: undefined })).toThrow(ContractError);
    expect(() => parseReplayTrace({ ...trace, rulesetId: 'l02-ferry-v1' })).toThrow(ContractError);
    for (const invalid of [
      { ...state, location: { ...state.location, landingId: north.landingId } },
      { ...state, transfer: { ...state.transfer, action: 'load' } },
      { ...state, transfer: { ...state.transfer, phase: 'transferring' } },
      { ...state, transfer: { ...state.transfer, completeTick: 431 } },
      {
        ...state,
        transfer: { ...state.transfer, action: 'load', phase: 'transferring', completeTick: 431 },
      },
      { ...state, location: { kind: 'shore', landingId: north.landingId } },
    ]) {
      expect(() => parseReplayTrace({ ...trace, finalFerryCargo: invalid })).toThrow(ContractError);
    }
  });

  it('gates cargo contacts and excludes private state from remembered cargo', () => {
    const observation = {
      schemaVersion: 1,
      battleId: 'cargo-contract',
      scenarioId: scenario.scenarioId,
      rulesetId: scenario.rulesetId,
      factionId: 'reed',
      tick: 400,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [],
      ferryLandings: water.landings,
      ferryCorridors: water.corridors,
      ferryContacts: [],
      ferryCargoContacts: [contact],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() =>
      parseFactionObservation({ ...observation, ferryCargoContacts: undefined }),
    ).toThrow(ContractError);
    expect(() => parseFactionObservation({ ...observation, rulesetId: 'l02-ferry-v1' })).toThrow(
      ContractError,
    );
    expect(() =>
      parseFactionObservation({
        ...observation,
        ferryCargoContacts: [{ ...contact, visibility: 'last-known' }],
      }),
    ).toThrow(ContractError);
  });
});
