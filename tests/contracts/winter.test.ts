import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseFactionObservation,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import { createWeatherScenario } from '../../packages/simulation/src/weatherScenario.js';
import {
  createWinterScenario,
  WINTER_LAYOUTS,
} from '../../packages/simulation/src/winterScenario.js';

const winter = createWinterScenario('falling');
const environment = winter.environment!;
const forcing = environment.keyframes[0].forcing;
const observation = {
  schemaVersion: 1,
  battleId: 'winter-meadow-contract',
  scenarioId: winter.scenarioId,
  rulesetId: winter.rulesetId,
  factionId: 'reed',
  tick: 0,
  tickHz: 30,
  ownEntities: [],
  ownGroups: [],
  enemyContacts: [],
  environment: {
    forcing,
    groundWetnessFraction: 0,
    ambientSightRangeMeters: 80,
    snowDepthMillimeters: 20,
  },
};

describe('winter environment contracts', () => {
  it('accepts each matched scenario and requires bounded winter forcing at every keyframe', () => {
    for (const layout of WINTER_LAYOUTS) {
      const scenario = createWinterScenario(layout);
      expect(parseScenario(scenario)).toEqual(scenario);
    }
    for (const keyframe of [
      { ...forcing, snowfallMillimetersPerHour: undefined },
      { ...forcing, snowfallMillimetersPerHour: -0.1 },
      { ...forcing, snowfallMillimetersPerHour: 120.1 },
      { ...forcing, rainMillimetersPerHour: 1 },
    ]) {
      expect(() =>
        parseScenario({
          ...winter,
          environment: {
            ...environment,
            keyframes: [environment.keyframes[0], { tick: 120, forcing: keyframe }],
          },
        }),
      ).toThrow(ContractError);
    }
    for (const initialSnowDepthMillimeters of [undefined, -0.01, 100.01]) {
      expect(() =>
        parseScenario({ ...winter, environment: { ...environment, initialSnowDepthMillimeters } }),
      ).toThrow(ContractError);
    }
  });

  it('reserves the winter definition and faction observation fields for the winter ruleset', () => {
    expect(parseFactionObservation(observation)).toEqual(observation);
    const earlier = createWeatherScenario('daylight');
    expect(parseScenario(earlier)).toEqual(earlier);
    expect(() => parseScenario({ ...earlier, environment })).toThrow(ContractError);
    expect(() =>
      parseScenario({
        ...earlier,
        environment: { ...environment, initialSnowDepthMillimeters: undefined },
      }),
    ).toThrow(ContractError);
    expect(() => parseFactionObservation({ ...observation, rulesetId: earlier.rulesetId })).toThrow(
      ContractError,
    );
    for (const changes of [
      { snowDepthMillimeters: undefined },
      { snowDepthMillimeters: 101 },
      { forcing: { ...forcing, snowfallMillimetersPerHour: undefined } },
      { forcing: { ...forcing, rainMillimetersPerHour: 1 } },
    ]) {
      expect(() =>
        parseFactionObservation({
          ...observation,
          environment: { ...observation.environment, ...changes },
        }),
      ).toThrow(ContractError);
    }
  });
});
