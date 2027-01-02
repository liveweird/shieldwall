import type { Scenario } from '../../contracts/src/index.js';
import { createEngagementStanceScenario } from './engagementStanceScenario.js';
import { BOW_WOUND_INTERRUPTION_RULESET_ID } from './rulesets.js';

export const BOW_WOUND_INTERRUPTION_SCENARIO_ID = 'bow-wound-interruption';
export const BOW_WOUND_INTERRUPTION_CHECKPOINTS = [110, 120, 140] as const;
export const BOW_WOUND_INTERRUPTION_MODES = [
  'interrupted',
  'control',
  'legacy',
  'same-tick',
  'in-flight',
] as const;
export type BowWoundInterruptionMode = (typeof BOW_WOUND_INTERRUPTION_MODES)[number];

/** Both archers shoot across the same range while Reed starts with a prior arm bruise. */
export function createBowWoundInterruptionScenario(
  mode: BowWoundInterruptionMode = 'interrupted',
): Scenario {
  const scenario = createEngagementStanceScenario('remain-passive', 'bow');
  const [reed, hill] = scenario.entities;
  reed.positionMeters = { x: 0, y: 0, z: -14 };
  hill.positionMeters = { x: 0, y: 0, z: 14 };
  hill.facingRadians = Math.PI;
  hill.equipment = structuredClone(reed.equipment!);
  hill.ammunition = { arrowsRemaining: 1 };
  reed.condition!.wounds = [
    {
      woundId: 'prior-bruise',
      kind: 'blunt',
      region: mode === 'control' ? 'right-arm' : 'left-arm',
      severity: mode === 'same-tick' ? 0.45 : mode === 'in-flight' ? 0.43 : 0.6,
    },
  ];
  const groups = scenario.groups.slice(0, 2);
  for (const group of groups) group.initialOrder = { kind: 'shoot' };
  return {
    ...scenario,
    scenarioId: `${BOW_WOUND_INTERRUPTION_SCENARIO_ID}-${mode}`,
    rulesetId: mode === 'legacy' ? scenario.rulesetId : BOW_WOUND_INTERRUPTION_RULESET_ID,
    seed: 136_708,
    entities: [reed, hill],
    groups,
  };
}
