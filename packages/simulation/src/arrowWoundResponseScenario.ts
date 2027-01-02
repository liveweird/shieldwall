import type { Scenario } from '../../contracts/src/index.js';
import { createEngagementStanceScenario } from './engagementStanceScenario.js';
import { WOUND_RESPONSE_RULESET_ID, WOUND_RESPONSE_V2_RULESET_ID } from './rulesets.js';

export const ARROW_WOUND_RESPONSE_SCENARIO_ID = 'arrow-wound-response';
export const ARROW_WOUND_RESPONSE_MODES = ['response', 'control'] as const;
export type ArrowWoundResponseMode = (typeof ARROW_WOUND_RESPONSE_MODES)[number];
export const ARROW_WOUND_RESPONSE_CHECKPOINTS = [110, 111, 126, 140] as const;

/** An actual arrow hits the stationary spearman before an ordinary Engage order. */
export function createArrowWoundResponseScenario(
  mode: ArrowWoundResponseMode = 'response',
): Scenario {
  const scenario = createEngagementStanceScenario('remain-passive', 'bow');
  const [defender, archer, , reserve] = scenario.entities;
  const [defenderGroup, archerGroup, , reserveGroup] = scenario.groups;

  archer.positionMeters = { x: 0, y: 0, z: 14 };
  archer.equipment = structuredClone(defender.equipment!);
  archer.ammunition = { arrowsRemaining: 1 };
  archerGroup.initialOrder = { kind: 'shoot' };

  defender.positionMeters = { x: 0, y: 0, z: -14 };
  defender.facingRadians = Math.PI;
  defender.equipment = { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' };
  delete defender.ammunition;
  delete defenderGroup.initialFormation;

  reserve.positionMeters = { x: 0, y: 0, z: -15.35 };
  reserve.facingRadians = 0;
  reserveGroup.initialEngagementStance = 'remain-passive';

  return {
    ...scenario,
    scenarioId: `${ARROW_WOUND_RESPONSE_SCENARIO_ID}-${mode}`,
    rulesetId: mode === 'response' ? WOUND_RESPONSE_V2_RULESET_ID : WOUND_RESPONSE_RULESET_ID,
    seed: 136_708,
    entities: [defender, archer, reserve],
    groups: [defenderGroup, archerGroup, reserveGroup],
  };
}
