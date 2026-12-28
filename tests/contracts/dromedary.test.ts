import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import { createFreeAnimalScenario } from '../../packages/simulation/src/animalScenario.js';
import {
  createDromedaryScenario,
  DROMEDARY_ID,
} from '../../packages/simulation/src/dromedaryScenario.js';

const scenario = createDromedaryScenario();
const legacyScenario = createFreeAnimalScenario();
const animal = scenario.animals![0];
const battleId = 'dromedary-contract';

describe('dromedary contracts', () => {
  it('accepts dromedary walk and pace only in the new scenario ruleset', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(parseScenario({ ...scenario, animals: [{ ...animal, roamGait: 'walk' }] })).toEqual({
      ...scenario,
      animals: [{ ...animal, roamGait: 'walk' }],
    });
    expect(parseScenario(legacyScenario)).toEqual(legacyScenario);
    for (const initialization of [
      { ...animal, roamGait: 'trot' },
      { ...animal, profileId: 'horse-v1' },
    ]) {
      expect(() => parseScenario({ ...scenario, animals: [initialization] })).toThrow(
        ContractError,
      );
    }
    expect(() =>
      parseScenario({ ...legacyScenario, animals: [{ ...animal, roamGait: 'walk' }] }),
    ).toThrow(ContractError);
  });

  it('accepts a neutral pace contact and rejects private or older-ruleset variants', () => {
    const contact = {
      entityId: DROMEDARY_ID,
      profileId: animal.profileId,
      body: {
        withersHeightMeters: 1.82,
        torsoLengthMeters: 1.6,
        shoulderWidthMeters: 0.46,
        pelvisWidthMeters: 0.5,
        clearanceRadiusMeters: 1.65,
      },
      species: 'dromedary',
      positionMeters: animal.positionMeters,
      facingRadians: 0,
      activity: 'roaming',
      gait: 'pace',
      speedMetersPerSecond: 4.2,
      observedTick: 30,
      visibility: 'visible',
    };
    const observation = {
      schemaVersion: 1,
      scenarioId: scenario.scenarioId,
      rulesetId: scenario.rulesetId,
      battleId,
      factionId: 'reed',
      tick: 30,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [],
      animalContacts: [contact],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    for (const animalContact of [
      { ...contact, activity: 'ridden' },
      { ...contact, gait: 'trot' },
      { ...contact, profileId: 'horse-v1', species: 'horse' },
      { ...contact, species: 'horse' },
      { ...contact, ownHorseCondition: { staminaFraction: 1, fearFraction: 0, injuryFraction: 0 } },
    ]) {
      expect(() =>
        parseFactionObservation({ ...observation, animalContacts: [animalContact] }),
      ).toThrow(ContractError);
    }
    expect(() =>
      parseFactionObservation({ ...observation, rulesetId: legacyScenario.rulesetId }),
    ).toThrow(ContractError);
  });

  it('records diagnostic pace but rejects it for old profiles or rulesets', () => {
    const state = {
      entityId: DROMEDARY_ID,
      profileId: animal.profileId,
      positionMeters: animal.positionMeters,
      facingRadians: 0,
      activity: 'roaming',
      gait: 'pace',
      speedMetersPerSecond: 4.2,
      staminaFraction: 0.9,
      fearFraction: 0,
      injuryFraction: 0,
      nextWaypointIndex: 0,
      restUntilTick: 0,
    };
    const trace = {
      schemaVersion: 1,
      battleId,
      build: scenario.rulesetId,
      rulesetId: scenario.rulesetId,
      seed: scenario.seed,
      initialScenario: scenario,
      commands: [],
      finalTick: 30,
      finalAnimals: [state],
    };
    expect(parseReplayTrace(trace)).toEqual(trace);
    expect(() =>
      parseReplayTrace({
        ...trace,
        finalAnimals: [{ ...state, profileId: 'horse-v1' }],
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseReplayTrace({
        ...trace,
        rulesetId: legacyScenario.rulesetId,
        initialScenario: legacyScenario,
        finalAnimals: [{ ...state, gait: 'walk' }],
      }),
    ).toThrow(ContractError);
  });
});
