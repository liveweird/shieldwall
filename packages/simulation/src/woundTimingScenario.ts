import type { Scenario } from '../../contracts/src/index.js';
import { ENGAGEMENT_DEFENDER_ID } from './engagementStanceScenario.js';
import { createWeaponLossScenario } from './weaponLossScenario.js';

export const WOUND_TIMINGS = ['immediate', 'delayed'] as const;
export type WoundTiming = (typeof WOUND_TIMINGS)[number];

export function createWoundTimingScenario(timing: WoundTiming = 'immediate'): Scenario {
  const scenario = createWeaponLossScenario('grip');
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  const condition = defender.condition!;

  // Both defenders take the same new cut close to the existing blood-loss limit.
  condition.bloodLossFraction = 0.4191;
  condition.wounds = [
    {
      woundId: 'earlier-torso-bruise',
      kind: 'blunt',
      region: 'torso',
      severity: timing === 'immediate' ? 0.34 : 0.28,
    },
  ];
  return { ...scenario, scenarioId: `wound-timing-${timing}` };
}
