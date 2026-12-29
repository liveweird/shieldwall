import type { Scenario } from '../../contracts/src/index.js';
import {
  createLocalGuardScenario,
  LOCAL_GUARD_ATTACKER_ID,
  LOCAL_GUARD_DEFENDER_ID,
  LOCAL_GUARD_GROUP_ID,
} from './localGuardScenario.js';
import { EVASIVE_FOOTWORK_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const EVASION_LAYOUTS = ['open', 'poor', 'obstructed', 'flank'] as const;
export type EvasionLayout = (typeof EVASION_LAYOUTS)[number];
export const EVASION_LOADOUTS = ['light', 'loaded', 'tired', 'wounded'] as const;
export type EvasionLoadout = (typeof EVASION_LOADOUTS)[number];
export const EVASION_DEFENDER_ID = LOCAL_GUARD_DEFENDER_ID;
export const EVASION_ATTACKER_ID = LOCAL_GUARD_ATTACKER_ID;
export const EVASION_GROUP_ID = LOCAL_GUARD_GROUP_ID;

export function createEvasiveFootworkScenario(
  layout: EvasionLayout = 'open',
  loadout: EvasionLoadout = 'light',
  baselineHold = false,
): Scenario {
  const scenario = createLocalGuardScenario('front-lone');
  const defender = scenario.entities.find(({ entityId }) => entityId === EVASION_DEFENDER_ID)!;
  const attacker = scenario.entities.find(({ entityId }) => entityId === EVASION_ATTACKER_ID)!;
  const group = scenario.groups.find(({ groupId }) => groupId === EVASION_GROUP_ID)!;
  const attackerGroup = scenario.groups.find(({ factionId }) => factionId === 'hill')!;
  delete group.initialFormation;
  delete group.initialFormationSpacing;
  if (!baselineHold) group.initialOrder = { kind: 'engage' };
  attackerGroup.initialOrder = { kind: 'engage' };
  attacker.positionMeters.z = 1.58;
  attacker.equipment!.weaponProfileId = 'norse-spear';
  if (loadout === 'tired') defender.condition!.stamina = 0.46;
  if (loadout === 'wounded')
    defender.condition!.wounds = [
      { woundId: 'evasion-left-leg', region: 'left-leg', kind: 'blunt', severity: 0.42 },
    ];
  if (layout === 'flank') {
    const ally = {
      ...structuredClone(defender),
      entityId: 'reed-evasion-flank',
      positionMeters: { x: -0.78, y: 0, z: 0 },
    };
    scenario.entities.push(ally);
    scenario.groups.push({
      groupId: 'reed-evasion-flank-group',
      factionId: 'reed',
      memberIds: [ally.entityId],
      initialEngagementStance: 'remain-passive',
    });
  }
  if (layout === 'obstructed')
    scenario.obstacles = [
      {
        obstacleId: 'evasion-west-post',
        boundsMeters: { minX: -0.82, maxX: -0.44, minZ: -0.3, maxZ: 0.28 },
        heightMeters: 1.8,
      },
      {
        obstacleId: 'evasion-east-post',
        boundsMeters: { minX: 0.44, maxX: 0.82, minZ: -0.3, maxZ: 0.28 },
        heightMeters: 1.8,
      },
    ];
  if (layout === 'poor')
    scenario.terrain = sampleTerrain(
      scenario.arenaBoundsMeters,
      17,
      19,
      (point) => point * 0.12,
      () => ({ surface: 'mud' }),
    );
  return {
    ...scenario,
    scenarioId: `evasion-trial-${layout}-${loadout}${baselineHold ? '-hold' : ''}`,
    rulesetId: EVASIVE_FOOTWORK_RULESET_ID,
    seed: 136_986,
    ...(loadout === 'loaded'
      ? { evasionArmor: [{ entityId: defender.entityId, massKilograms: 12 }] }
      : {}),
  };
}
