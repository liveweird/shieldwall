import type { GroundPointMeters, Scenario } from '../../contracts/src/index.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
} from './engagementStanceScenario.js';

export const FRESH_LEG_WOUND_SCENARIO_ID = 'fresh-leg-wound';
export const FRESH_LEG_WOUND_OPENING_TICK = 9;
export const FRESH_LEG_WOUND_MODES = ['injured', 'blocked'] as const;
export type FreshLegWoundMode = (typeof FRESH_LEG_WOUND_MODES)[number];
export const FRESH_LEG_WOUND_DESTINATION: GroundPointMeters = { x: 0, z: -6 };

/** The same fixed-seed blow approaches the shield from the flank or straight on. */
export function createFreshLegWoundScenario(mode: FreshLegWoundMode = 'injured'): Scenario {
  const scenario = createEngagementStanceScenario('remain-passive', 'front');
  const attacker = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
  const { x, z } = mode === 'injured' ? { x: -0.95, z: 0.18 } : { x: 0, z: 0.95 };
  attacker.positionMeters = { x, y: 0, z };
  attacker.facingRadians = (Math.atan2(-x, -z) + Math.PI * 2) % (Math.PI * 2);
  return {
    ...scenario,
    scenarioId: `${FRESH_LEG_WOUND_SCENARIO_ID}-${mode}`,
    seed: 136_628,
  };
}
