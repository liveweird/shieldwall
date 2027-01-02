import type { Scenario } from '../../contracts/src/index.js';
import {
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
} from './engagementStanceScenario.js';
import { createFreshLegWoundScenario } from './freshLegWoundScenario.js';
import { WOUND_INTERRUPTION_RULESET_ID } from './rulesets.js';

export const WOUND_INTERRUPTION_SCENARIO_ID = 'wound-interruption';
export const WOUND_INTERRUPTION_CHECKPOINTS = [9, 11, 27] as const;
export const WOUND_INTERRUPTION_MODES = ['interrupted', 'legacy', 'blocked'] as const;
export type WoundInterruptionMode = (typeof WOUND_INTERRUPTION_MODES)[number];

const TARGET_GROUP_ID = 'hill-stance-reserve';

/** A committed spear thrust and a sword strike from a second fighter. */
export function createWoundInterruptionScenario(
  mode: WoundInterruptionMode = 'interrupted',
): Scenario {
  const scenario = createFreshLegWoundScenario(mode === 'blocked' ? 'blocked' : 'injured');
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  const defenderGroup = scenario.groups.find(
    ({ groupId }) => groupId === ENGAGEMENT_DEFENDER_GROUP_ID,
  )!;
  const targetGroup = scenario.groups.find(({ groupId }) => groupId === TARGET_GROUP_ID)!;
  const target = scenario.entities.find(({ entityId }) => entityId === targetGroup.memberIds[0])!;
  defender.equipment = { ...defender.equipment!, weaponProfileId: 'norse-spear' };
  defenderGroup.initialEngagementStance = 'attack-on-sight';
  targetGroup.initialEngagementStance = 'remain-passive';
  if (mode !== 'blocked') target.positionMeters = { x: 0, y: 0, z: 1.35 };
  return {
    ...scenario,
    scenarioId: `${WOUND_INTERRUPTION_SCENARIO_ID}-${mode}`,
    rulesetId: mode === 'legacy' ? scenario.rulesetId : WOUND_INTERRUPTION_RULESET_ID,
  };
}
