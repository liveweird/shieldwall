import type { Scenario } from '../../contracts/src/index.js';
import { ENGAGEMENT_ATTACKER_ID, ENGAGEMENT_DEFENDER_ID } from './engagementStanceScenario.js';
import { WEAPON_PICKUP_RULESET_ID } from './rulesets.js';
import { createWeaponLossScenario } from './weaponLossScenario.js';

export const PICKUP_LAYOUTS = ['friendly', 'enemy', 'contested', 'blocked'] as const;
export type WeaponPickupLayout = (typeof PICKUP_LAYOUTS)[number];
export const PICKUP_RESERVE_ID = 'reed-stance-reserve-1';
export const PICKUP_RESERVE_GROUP_ID = 'reed-stance-reserve';
export const PICKUP_ENEMY_GROUP_ID = 'hill-stance-attacker';

export function createWeaponPickupScenario(layout: WeaponPickupLayout = 'friendly'): Scenario {
  const scenario = createWeaponLossScenario('empty');
  const reserve = scenario.entities.find(({ entityId }) => entityId === PICKUP_RESERVE_ID)!;
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  const attacker = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
  if (layout === 'friendly' || layout === 'contested') {
    reserve.positionMeters = { x: 0.7, y: 0, z: 0.1 };
    reserve.equipment!.weaponMissing = true;
  }
  if (layout !== 'friendly') defender.equipment!.weaponMissing = true;
  if (layout === 'blocked')
    scenario.obstacles!.push({
      obstacleId: 'weapon-pickup-low-block',
      boundsMeters: { minX: -0.4, maxX: 0.06, minZ: 0.44, maxZ: 0.53 },
      heightMeters: 0.7,
    });
  if (layout !== 'friendly') attacker.equipment!.weaponProfileId = 'norse-axe';
  return {
    ...scenario,
    scenarioId: `weapon-pickup-${layout}`,
    rulesetId: WEAPON_PICKUP_RULESET_ID,
  };
}
