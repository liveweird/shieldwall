import type { Scenario } from '../../contracts/src/index.js';
import { WOUND_RESPONSE_RULESET_ID } from './rulesets.js';
import { createWoundInterruptionScenario } from './woundInterruptionScenario.js';

export const WOUND_RESPONSE_SCENARIO_ID = 'wound-response';
export const WOUND_RESPONSE_ATTACKER_GROUP_ID = 'hill-stance-attacker';
export const WOUND_RESPONSE_CHECKPOINTS = [9, 27] as const;
export const WOUND_RESPONSE_MODES = ['response', 'control', 'blocked'] as const;
export type WoundResponseMode = (typeof WOUND_RESPONSE_MODES)[number];

export function createWoundResponseScenario(mode: WoundResponseMode = 'response'): Scenario {
  const scenario = createWoundInterruptionScenario(mode === 'blocked' ? 'blocked' : 'interrupted');
  const attacker = scenario.groups.find(
    ({ groupId }) => groupId === WOUND_RESPONSE_ATTACKER_GROUP_ID,
  )!;
  // The opening Engage still applies. An ordinary Hold can stop subsequent contacts in the control.
  attacker.initialEngagementStance = 'remain-passive';
  return {
    ...scenario,
    scenarioId: `${WOUND_RESPONSE_SCENARIO_ID}-${mode}`,
    rulesetId: mode === 'control' ? scenario.rulesetId : WOUND_RESPONSE_RULESET_ID,
  };
}
