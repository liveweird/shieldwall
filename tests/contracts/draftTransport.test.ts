import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseCommand,
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type Command,
} from '../../packages/contracts/src/index.js';
import {
  createDraftScenario,
  DRAFT_DRIVER_ID,
  DRAFT_GROUP_ID,
  DRAFT_HORSE_ID,
  DRAFT_VEHICLE_ID,
} from '../../packages/simulation/src/draftScenario.js';
import { createMountedScenario } from '../../packages/simulation/src/mountedScenario.js';

const harnessCommand: Command = {
  schemaVersion: 1,
  battleId: 'draft-test',
  commandId: 'harness-1',
  issuerFactionId: 'reed',
  groupId: DRAFT_GROUP_ID,
  groupRevision: 1,
  order: {
    kind: 'harness',
    driverEntityId: DRAFT_DRIVER_ID,
    horseEntityId: DRAFT_HORSE_ID,
    vehicleId: DRAFT_VEHICLE_ID,
  },
};

describe('draft transport contracts', () => {
  it('requires vehicles in the draft ruleset and rejects them in earlier scenarios', () => {
    const scenario = createDraftScenario();
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(() => parseScenario({ ...scenario, vehicles: undefined })).toThrow(ContractError);
    expect(() =>
      parseScenario({ ...createMountedScenario(), vehicles: scenario.vehicles }),
    ).toThrow(ContractError);
    expect(() =>
      parseScenario({
        ...scenario,
        vehicles: [{ ...scenario.vehicles![0], cargoMassKilograms: -1 }],
      }),
    ).toThrow(ContractError);
  });

  it('requires all harness identities and keeps detach keyed to the driver', () => {
    expect(parseCommand(harnessCommand)).toEqual(harnessCommand);
    expect(() =>
      parseCommand({
        ...harnessCommand,
        order: { kind: 'harness', driverEntityId: DRAFT_DRIVER_ID, horseEntityId: DRAFT_HORSE_ID },
      }),
    ).toThrow(ContractError);
    expect(
      parseCommand({
        ...harnessCommand,
        order: { kind: 'unharness', driverEntityId: DRAFT_DRIVER_ID },
      }).order.kind,
    ).toBe('unharness');
  });

  it('gates contact and diagnostic collections and validates transition timing', () => {
    const scenario = createDraftScenario();
    const observation = {
      schemaVersion: 1,
      battleId: 'draft-test',
      scenarioId: scenario.scenarioId,
      rulesetId: scenario.rulesetId,
      factionId: 'reed',
      tick: 0,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [],
      animalContacts: [],
      mounts: [],
      vehicleContacts: [],
      harnesses: [
        {
          driverEntityId: DRAFT_DRIVER_ID,
          horseEntityId: DRAFT_HORSE_ID,
          vehicleId: DRAFT_VEHICLE_ID,
          phase: 'harnessing',
          completeTick: 30,
        },
      ],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() =>
      parseFactionObservation({
        ...observation,
        harnesses: [{ ...observation.harnesses[0], phase: 'harnessed' }],
      }),
    ).toThrow(ContractError);
    const awaitingLanding = {
      driverEntityId: DRAFT_DRIVER_ID,
      horseEntityId: DRAFT_HORSE_ID,
      vehicleId: DRAFT_VEHICLE_ID,
      phase: 'awaiting-landing',
    };
    expect(
      parseFactionObservation({ ...observation, harnesses: [awaitingLanding] }).harnesses,
    ).toEqual([awaitingLanding]);
    expect(() =>
      parseFactionObservation({
        ...observation,
        harnesses: [{ ...awaitingLanding, completeTick: 30 }],
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({ ...observation, rulesetId: createMountedScenario().rulesetId }),
    ).toThrow(ContractError);

    const trace = {
      schemaVersion: 1,
      battleId: observation.battleId,
      build: 'draft-test-build',
      rulesetId: scenario.rulesetId,
      seed: scenario.seed,
      initialScenario: scenario,
      commands: [],
      finalTick: 0,
      finalAnimals: [],
      finalMounts: [],
      finalVehicles: [],
      finalHarnesses: [],
    };
    expect(parseReplayTrace(trace)).toEqual(trace);
    expect(() => parseReplayTrace({ ...trace, finalHarnesses: undefined })).toThrow(ContractError);
  });
});
