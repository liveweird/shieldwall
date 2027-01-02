import type { Scenario } from '../../contracts/src/index.js';
import { ENGAGEMENT_DEFENDER_ID } from './engagementStanceScenario.js';
import {
  createFreshLegWoundScenario,
  FRESH_LEG_WOUND_OPENING_TICK,
} from './freshLegWoundScenario.js';

export const WOUND_MORALE_SCENARIO_ID = 'wound-morale';
export const WOUND_MORALE_MODES = ['rout', 'steady', 'blocked'] as const;
export type WoundMoraleMode = (typeof WOUND_MORALE_MODES)[number];

export const WOUND_MORALE_CHECKPOINTS = [FRESH_LEG_WOUND_OPENING_TICK, 29] as const;

/** Compare the same cut at two starting morale levels and a shielded low-morale defender. */
export function createWoundMoraleScenario(mode: WoundMoraleMode = 'rout'): Scenario {
  const scenario = createFreshLegWoundScenario(mode === 'blocked' ? 'blocked' : 'injured');
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  defender.condition = { ...defender.condition!, morale: mode === 'steady' ? 0.7 : 0.3 };
  return { ...scenario, scenarioId: `${WOUND_MORALE_SCENARIO_ID}-${mode}` };
}
