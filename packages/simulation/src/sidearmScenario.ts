import type { Scenario } from '../../contracts/src/index.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
} from './engagementStanceScenario.js';
import { NORSE_BELT_KNIFE_PROFILE_ID } from './equipment.js';
import { SIDEARM_RULESET_ID } from './rulesets.js';

export const SIDEARM_LOADOUTS = ['knife', 'sword'] as const;
export type SidearmLoadout = (typeof SIDEARM_LOADOUTS)[number];
export const SIDEARM_ARCHER_GROUP_ID = ENGAGEMENT_DEFENDER_GROUP_ID;
export const SIDEARM_ARCHER_ID = ENGAGEMENT_DEFENDER_ID;
export const SIDEARM_OUTER_POSITION = { x: 0, z: 3.9 };
export const SIDEARM_INNER_POSITION = { x: 0, z: 4.28 };

export function createSidearmScenario(loadout: SidearmLoadout = 'knife'): Scenario {
  const scenario = createEngagementStanceScenario('remain-passive', 'bow');
  const archer = scenario.entities.find(({ entityId }) => entityId === SIDEARM_ARCHER_ID)!;
  const target = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
  const targetGroup = scenario.groups.find(({ memberIds }) =>
    memberIds.includes(ENGAGEMENT_ATTACKER_ID),
  )!;
  targetGroup.initialFormation = { filesPerRank: 1, facingRadians: Math.PI, stance: 'shieldwall' };
  target.positionMeters.z = 5;
  archer.ammunition = { arrowsRemaining: 1 };
  if (loadout === 'knife') archer.equipment!.weaponProfileId = NORSE_BELT_KNIFE_PROFILE_ID;
  return { ...scenario, scenarioId: `last-arrow-${loadout}`, rulesetId: SIDEARM_RULESET_ID };
}
