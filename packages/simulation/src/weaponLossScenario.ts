import type { Scenario } from '../../contracts/src/index.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_DEFENDER_ID,
} from './engagementStanceScenario.js';
import { WEAPON_LOSS_RULESET_ID } from './rulesets.js';

export const WEAPON_LOSS_LAYOUTS = ['spare', 'empty', 'grip', 'post'] as const;
export type WeaponLossLayout = (typeof WEAPON_LOSS_LAYOUTS)[number];

export function createWeaponLossScenario(layout: WeaponLossLayout = 'spare'): Scenario {
  const scenario = createEngagementStanceScenario(
    'remain-passive',
    layout === 'grip' ? 'rear' : 'idle',
  );
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  defender.equipment!.weaponProfileId = 'norse-spear';
  if (layout === 'spare') defender.equipment!.spareMeleeWeaponProfileId = 'norse-sword';
  if (layout === 'post')
    scenario.obstacles!.push({
      obstacleId: 'weapon-ledge-post',
      boundsMeters: { minX: 0.43, maxX: 0.64, minZ: 0.08, maxZ: 0.49 },
      heightMeters: 1.6,
    });
  if (layout === 'grip')
    defender.condition!.wounds.push({
      woundId: 'sore-weapon-arm',
      region: 'right-arm',
      kind: 'blunt',
      severity: 0.34,
    });
  return {
    ...scenario,
    scenarioId: `weapon-loss-${layout}`,
    rulesetId: WEAPON_LOSS_RULESET_ID,
    seed: layout === 'grip' ? 136_900 : 136_905,
  };
}
