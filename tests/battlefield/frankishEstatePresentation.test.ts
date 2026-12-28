import { describe, expect, it } from 'vitest';
import { FRANKISH_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { isFrankishEstateObstacle } from '../../src/battlefield/frankishEstateArt.js';
import {
  warriorCultureForObservation,
  warriorCultureForRuleset,
} from '../../src/battlefield/scene.js';

describe('Frankish Estate presentation routing', () => {
  it('uses the default culture for legacy observations without a ruleset identity', () => {
    expect(warriorCultureForRuleset(undefined)).toBe('norse');
    expect(warriorCultureForRuleset('battle-v1')).toBe('norse');
    expect(warriorCultureForRuleset(FRANKISH_RULESET_ID)).toBe('frankish');
    expect(warriorCultureForObservation(null)).toBeNull();
    expect(warriorCultureForObservation({})).toBe('norse');
  });

  it('does not claim estate-named colliders in custom scenarios', () => {
    expect(isFrankishEstateObstacle('frankish-estate', 'estate-hall')).toBe(true);
    expect(isFrankishEstateObstacle('custom', 'estate-hall')).toBe(false);
    expect(isFrankishEstateObstacle(undefined, 'estate-barn')).toBe(false);
  });
});
