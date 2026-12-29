import type { Scenario } from '../../contracts/src/index.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from './engagementStanceScenario.js';
import { ACTIVE_DEFENSE_RULESET_ID, ENGAGEMENT_STANCE_RULESET_ID } from './rulesets.js';

export const ACTIVE_DEFENSE_LAYOUTS = [
  'shield',
  'weapon',
  'hurt-shield',
  'hurt-weapon',
  'crowded',
] as const;
export type ActiveDefenseLayout = (typeof ACTIVE_DEFENSE_LAYOUTS)[number];

export function createActiveDefenseScenario(
  layout: ActiveDefenseLayout = 'shield',
  active = true,
): Scenario {
  const scenario = createEngagementStanceScenario();
  const attacker = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  const weaponSide = layout === 'weapon' || layout === 'hurt-weapon';
  const x = weaponSide ? 0.48 : -0.48;
  const z = 0.95;
  attacker.positionMeters = { x, y: 0, z };
  attacker.facingRadians = (Math.atan2(-x, -z) + Math.PI * 2) % (Math.PI * 2);
  if (layout === 'hurt-shield' || layout === 'hurt-weapon')
    defender.condition!.wounds.push({
      woundId: 'defense-arm-impairment',
      kind: 'blunt',
      region: weaponSide ? 'right-arm' : 'left-arm',
      severity: 0.9,
    });
  if (layout === 'crowded')
    scenario.obstacles!.push({
      obstacleId: 'defense-clearance-post',
      boundsMeters: { minX: -0.58, maxX: -0.42, minZ: 0.08, maxZ: 0.35 },
      heightMeters: 1.65,
    });
  return {
    ...scenario,
    scenarioId: `active-defense-${layout}-${active ? 'active' : 'fixed'}`,
    rulesetId: active ? ACTIVE_DEFENSE_RULESET_ID : ENGAGEMENT_STANCE_RULESET_ID,
    seed: 136_601,
  };
}
