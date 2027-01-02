import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseFactionObservation,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import {
  createCpuListeningPostScenario,
  createListeningYardScenario,
  createListeningYardClashScenario,
  LISTENING_SCOUT_ID,
} from '../../packages/simulation/src/listeningYardScenario.js';
import { createFrankishArchersScenario } from '../../packages/simulation/src/frankishEstateScenario.js';
import { createWeatherScenario } from '../../packages/simulation/src/weatherScenario.js';

const scenario = createListeningYardScenario();
const older = createWeatherScenario('daylight');
const clashes = createListeningYardClashScenario();

describe('Listening Yard contracts', () => {
  it('reserves the listening-post and bow-support doctrines for their own rulesets', () => {
    const post = createCpuListeningPostScenario();
    const bowSupport = createFrankishArchersScenario('bow-support');
    expect(parseScenario(post)).toEqual(post);
    expect(parseScenario(bowSupport)).toEqual(bowSupport);
    for (const previous of [scenario, older, bowSupport]) {
      expect(() => parseScenario({ ...previous, skirmish: post.skirmish })).toThrow(ContractError);
    }
    expect(() => parseScenario({ ...post, skirmish: bowSupport.skirmish })).toThrow(ContractError);
  });

  it('scopes authored patrol movement to the footstep ruleset', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(parseScenario(clashes)).toEqual(clashes);
    expect(() => parseScenario({ ...clashes, listeningPatrol: scenario.listeningPatrol })).toThrow(
      ContractError,
    );
    expect(() => parseScenario({ ...clashes, environment: undefined })).toThrow(ContractError);
    expect(parseScenario(older)).toEqual(older);
    expect(() => parseScenario({ ...older, listeningPatrol: scenario.listeningPatrol })).toThrow(
      ContractError,
    );
    expect(() => parseScenario({ ...scenario, environment: undefined })).toThrow(ContractError);
  });

  it('requires a coarse report collection and excludes source information', () => {
    const report = {
      heardId: 'heard-1',
      soundClass: 'footsteps',
      listenerEntityId: LISTENING_SCOUT_ID,
      listenerPositionMeters: { x: 0, y: 0, z: 5 },
      bearingSector: 4,
      observedTick: 30,
      expiresTick: 180,
    };
    const observation = {
      schemaVersion: 1,
      battleId: 'listening-contract',
      scenarioId: scenario.scenarioId,
      rulesetId: scenario.rulesetId,
      factionId: 'reed',
      tick: 40,
      tickHz: 30,
      ownEntities: [scenario.entities[0]],
      ownGroups: [],
      enemyContacts: [],
      heardSounds: [report],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    const clashReport = { ...report, heardId: 'melee-clash-30-1', soundClass: 'melee-clash' };
    expect(() => parseFactionObservation({ ...observation, heardSounds: [clashReport] })).toThrow(
      ContractError,
    );
    const clashObservation = {
      ...observation,
      rulesetId: clashes.rulesetId,
      scenarioId: clashes.scenarioId,
      heardSounds: [report, clashReport],
    };
    expect(parseFactionObservation(clashObservation)).toEqual(clashObservation);
    expect(() => parseFactionObservation({ ...clashObservation, heardSounds: undefined })).toThrow(
      ContractError,
    );
    expect(() =>
      parseFactionObservation({
        ...clashObservation,
        heardSounds: [{ ...clashReport, contactPositionMeters: { x: 0, y: 1, z: -6 } }],
      }),
    ).toThrow(ContractError);
    expect(parseFactionObservation({ ...observation, heardSounds: [] })).toMatchObject({
      heardSounds: [],
    });
    expect(() => parseFactionObservation({ ...observation, heardSounds: undefined })).toThrow(
      ContractError,
    );
    expect(() =>
      parseFactionObservation({ ...observation, rulesetId: older.rulesetId, heardSounds: [] }),
    ).toThrow(ContractError);
    for (const invalid of [
      { ...report, bearingSector: 8 },
      { ...report, bearingSector: 2.5 },
      { ...report, soundClass: 'shout' },
      { ...report, sourceEntityId: 'hill-patrol-1' },
      { ...report, sourcePositionMeters: { x: 0, y: 0, z: -6 } },
      { ...report, sourceFactionId: 'hill' },
      { ...report, distanceMeters: 11 },
      { ...report, intensity: 1 },
    ]) {
      expect(() => parseFactionObservation({ ...observation, heardSounds: [invalid] })).toThrow(
        ContractError,
      );
    }
  });
});
