import type { Scenario } from '../../contracts/src/index.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from './engagementStanceScenario.js';
import { SHIELD_DROP_RULESET_ID, SHIELD_GRIP_RULESET_ID } from './rulesets.js';

export const SHIELD_DROP_SCENARIO_ID = 'shield-drop';
export const SHIELD_DROP_MODES = ['injured', 'centered', 'healthy', 'legacy'] as const;
export type ShieldDropMode = (typeof SHIELD_DROP_MODES)[number];

/** A matched cut to the shield arm, with a centered strike and retained shield controls. */
export function createShieldDropScenario(mode: ShieldDropMode = 'injured'): Scenario {
  const scenario = createEngagementStanceScenario('remain-passive', 'front');
  const attacker = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  const { x, z } = mode === 'centered' ? { x: 0, z: 0.95 } : { x: -0.95, z: 0.18 };
  attacker.positionMeters = { x, y: 0, z };
  attacker.facingRadians = (Math.atan2(-x, -z) + Math.PI * 2) % (Math.PI * 2);
  if (mode !== 'healthy') {
    defender.condition!.wounds.push({
      woundId: 'earlier-shield-arm-bruise',
      kind: 'blunt',
      region: 'left-arm',
      severity: 0.34,
    });
  }
  return {
    ...scenario,
    scenarioId: `${SHIELD_DROP_SCENARIO_ID}-${mode}`,
    rulesetId: mode === 'legacy' ? SHIELD_GRIP_RULESET_ID : SHIELD_DROP_RULESET_ID,
    seed: 136_613,
  };
}
