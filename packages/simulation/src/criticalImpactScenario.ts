import type { Scenario } from '../../contracts/src/index.js';
import { ENGAGEMENT_ATTACKER_ID, ENGAGEMENT_DEFENDER_ID } from './engagementStanceScenario.js';
import { CRITICAL_IMPACT_RULESET_ID } from './rulesets.js';
import { createWeaponLossScenario } from './weaponLossScenario.js';

export const CRITICAL_IMPACT_SCENARIO_ID = 'critical-impact';
export const CRITICAL_IMPACT_OPENING_TICK = 11;
export const CRITICAL_IMPACT_MODES = ['fatal', 'ordinary', 'legacy'] as const;
export type CriticalImpactMode = (typeof CRITICAL_IMPACT_MODES)[number];
export const CRITICAL_IMPACT_ATTACKER_ID = ENGAGEMENT_ATTACKER_ID;
export const CRITICAL_IMPACT_DEFENDER_ID = ENGAGEMENT_DEFENDER_ID;

/** A matched impact across the classification threshold and under the legacy rules. */
export function createCriticalImpactScenario(mode: CriticalImpactMode = 'fatal'): Scenario {
  const scenario = createWeaponLossScenario('grip');
  const attacker = scenario.entities.find(
    ({ entityId }) => entityId === CRITICAL_IMPACT_ATTACKER_ID,
  )!;
  const defender = scenario.entities.find(
    ({ entityId }) => entityId === CRITICAL_IMPACT_DEFENDER_ID,
  )!;
  attacker.equipment!.weaponProfileId = 'norse-spear';
  attacker.condition!.stamina = mode === 'ordinary' ? 0.81 : 1;
  defender.condition!.wounds = [
    { woundId: 'prior-bruise', region: 'head', kind: 'blunt', severity: 0.14 },
  ];
  return {
    ...scenario,
    scenarioId: `${CRITICAL_IMPACT_SCENARIO_ID}-${mode}`,
    rulesetId: mode === 'legacy' ? scenario.rulesetId : CRITICAL_IMPACT_RULESET_ID,
    seed: 137_122,
  };
}
