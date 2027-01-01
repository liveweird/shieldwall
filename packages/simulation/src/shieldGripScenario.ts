import type { Scenario } from '../../contracts/src/index.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from './engagementStanceScenario.js';
import { SHIELD_GRIP_RULESET_ID, WEAPON_LOSS_RULESET_ID } from './rulesets.js';

export const SHIELD_GRIP_SCENARIO_ID = 'shield-grip';
export const SHIELD_GRIP_MODES = ['healthy', 'injured', 'legacy'] as const;
export type ShieldGripMode = (typeof SHIELD_GRIP_MODES)[number];

/** The same fixed encounter under the new rule and its Weapon Loss control. */
export function createShieldGripScenario(mode: ShieldGripMode = 'injured'): Scenario {
  const scenario = createEngagementStanceScenario('remain-passive', 'front');
  const attacker = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  const x = -0.22;
  const z = 0.72;
  attacker.positionMeters = { x, y: 0, z };
  attacker.facingRadians = (Math.atan2(-x, -z) + Math.PI * 2) % (Math.PI * 2);
  if (mode !== 'healthy')
    defender.condition!.wounds.push({
      woundId: 'impaired-shield-arm',
      kind: 'blunt',
      region: 'left-arm',
      severity: 0.9,
    });
  return {
    ...scenario,
    scenarioId: `${SHIELD_GRIP_SCENARIO_ID}-${mode}`,
    rulesetId: mode === 'legacy' ? WEAPON_LOSS_RULESET_ID : SHIELD_GRIP_RULESET_ID,
    seed: 136_601,
  };
}
