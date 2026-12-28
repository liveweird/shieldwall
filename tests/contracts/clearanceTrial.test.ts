import { expect, it } from 'vitest';
import { ContractError, parseScenario } from '../../packages/contracts/src/index.js';
import {
  CLEARANCE_TRIAL_LAYOUTS,
  createClearanceTrialScenario,
} from '../../packages/simulation/src/clearanceTrialScenario.js';
import { createWeatherDefinition } from '../../packages/simulation/src/weatherScenario.js';

it('gates the clearance trial to an authored terrain and line-of-sight skirmish', () => {
  for (const layout of CLEARANCE_TRIAL_LAYOUTS) {
    const scenario = createClearanceTrialScenario(layout);
    expect(parseScenario(scenario)).toEqual(scenario);
  }
  const scenario = createClearanceTrialScenario();
  for (const patch of [
    { terrain: undefined },
    { skirmish: undefined },
    { contactPolicy: 'all-visible-sandbox' },
    { environment: createWeatherDefinition('daylight') },
  ]) {
    expect(() => parseScenario({ ...scenario, ...patch })).toThrow(ContractError);
  }
});
