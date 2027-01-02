import type { Scenario } from '../../contracts/src/index.js';
import { SHIELD_PICKUP_RULESET_ID } from './rulesets.js';
import { createShieldDropScenario } from './shieldDropScenario.js';

export const SHIELD_PICKUP_SCENARIO_ID = 'shield-pickup';
export const SHIELD_PICKUP_LAYOUTS = ['friendly', 'blocked', 'weak-grip'] as const;
export type ShieldPickupLayout = (typeof SHIELD_PICKUP_LAYOUTS)[number];
export const SHIELD_PICKUP_RESERVE_ID = 'reed-stance-reserve-1';
export const SHIELD_PICKUP_RESERVE_GROUP_ID = 'reed-stance-reserve';
export const SHIELD_PICKUP_OPENING_TICK = 9;
export const SHIELD_PICKUP_FINISH_TICK = 27;
export const SHIELD_PICKUP_CHECKPOINTS = [
  SHIELD_PICKUP_OPENING_TICK,
  15,
  SHIELD_PICKUP_FINISH_TICK,
];

export function createShieldPickupScenario(layout: ShieldPickupLayout = 'friendly'): Scenario {
  const scenario = createShieldDropScenario('injured');
  const reserve = scenario.entities.find(({ entityId }) => entityId === SHIELD_PICKUP_RESERVE_ID)!;
  reserve.positionMeters = { x: 0, y: 0, z: -0.95 };
  reserve.equipment!.shieldMissing = true;
  const reserveGroup = scenario.groups.find(
    ({ groupId }) => groupId === SHIELD_PICKUP_RESERVE_GROUP_ID,
  )!;
  reserveGroup.initialEngagementStance = 'remain-passive';
  if (layout === 'weak-grip') {
    reserve.condition!.wounds.push({
      woundId: 'earlier-reserve-shield-arm-bruise',
      kind: 'blunt',
      region: 'left-arm',
      severity: 0.9,
    });
  }
  if (layout === 'blocked') {
    scenario.obstacles!.push({
      obstacleId: 'shield-pickup-low-block',
      boundsMeters: { minX: -0.4, maxX: 0.4, minZ: -0.52, maxZ: -0.46 },
      heightMeters: 0.7,
    });
  }
  return {
    ...scenario,
    rulesetId: SHIELD_PICKUP_RULESET_ID,
    scenarioId: `${SHIELD_PICKUP_SCENARIO_ID}-${layout}`,
  };
}
