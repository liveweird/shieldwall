import type { EngagementStance, LivingEntity, Scenario } from '../../contracts/src/index.js';
import { createEngagementStanceScenario } from './engagementStanceScenario.js';
import { LOCAL_GUARD_RULESET_ID } from './rulesets.js';

export const LOCAL_GUARD_LAYOUTS = [
  'front-lone',
  'side-lone',
  'rear-lone',
  'front-line',
  'side-line',
  'rear-line',
  'rear-warning',
] as const;
export type LocalGuardLayout = (typeof LOCAL_GUARD_LAYOUTS)[number];

export const LOCAL_GUARD_DEFENDER_ID = 'reed-guard-defender';
export const LOCAL_GUARD_GROUP_ID = 'reed-guard-line';
export const LOCAL_GUARD_LEFT_ID = 'reed-guard-left';
export const LOCAL_GUARD_RIGHT_ID = 'reed-guard-right';
export const LOCAL_GUARD_ATTACKER_ID = 'hill-guard-approach';
export const LOCAL_GUARD_ATTACKER_GROUP_ID = 'hill-guard-approach-group';

export function createLocalGuardScenario(
  layout: LocalGuardLayout = 'side-lone',
  stance: EngagementStance = 'attack-when-engaged',
): Scenario {
  const scenario = createEngagementStanceScenario();
  const reed = scenario.entities.find(({ factionId }) => factionId === 'reed')!;
  const hill = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  const warrior = (
    template: LivingEntity,
    entityId: string,
    x: number,
    z: number,
    facingRadians: number,
  ): LivingEntity => ({
    ...structuredClone(template),
    entityId,
    positionMeters: { x, y: 0, z },
    facingRadians,
  });
  const line = layout.endsWith('-line') || layout === 'rear-warning';
  const warning = layout === 'rear-warning';
  const side = layout.startsWith('side');
  const rear = layout.startsWith('rear');
  const defender = warrior(reed, LOCAL_GUARD_DEFENDER_ID, 0, 0, 0);
  const approach = side ? { x: 1.8, z: 0.1 } : { x: 0, z: rear ? -1.75 : 1.8 };
  const attacker = warrior(
    hill,
    LOCAL_GUARD_ATTACKER_ID,
    approach.x,
    approach.z,
    side ? Math.PI * 1.5 : rear ? 0 : Math.PI,
  );
  const left = warrior(reed, LOCAL_GUARD_LEFT_ID, -1.05, 0, 0);
  const right = warrior(reed, LOCAL_GUARD_RIGHT_ID, 1.05, 0, warning ? Math.PI : 0);
  const otherThreat = warrior(hill, 'hill-guard-front', -1.05, 2.48, Math.PI);
  const lineMembers = line ? [left, defender, ...(warning ? [] : [right])] : [defender];
  return {
    ...scenario,
    scenarioId: `guard-trial-${layout}-${stance}`,
    rulesetId: LOCAL_GUARD_RULESET_ID,
    seed: 136_901,
    entities: [
      ...lineMembers,
      ...(warning ? [right] : []),
      attacker,
      ...(line && (side || warning) ? [otherThreat] : []),
    ],
    groups: [
      {
        groupId: LOCAL_GUARD_GROUP_ID,
        factionId: 'reed',
        memberIds: lineMembers.map(({ entityId }) => entityId),
        initialEngagementStance: stance,
        initialFormation: {
          filesPerRank: lineMembers.length,
          facingRadians: 0,
          stance: 'shieldwall',
        },
        initialFormationSpacing: 'authored',
      },
      {
        groupId: LOCAL_GUARD_ATTACKER_GROUP_ID,
        factionId: 'hill',
        memberIds: [attacker.entityId],
        initialEngagementStance: 'remain-passive',
      },
      ...(warning
        ? [
            {
              groupId: 'reed-guard-watch',
              factionId: 'reed',
              memberIds: [right.entityId],
              initialEngagementStance: 'remain-passive' as const,
              initialFormation: {
                filesPerRank: 1,
                facingRadians: Math.PI,
                stance: 'shieldwall' as const,
              },
            },
          ]
        : []),
      ...(line && (side || warning)
        ? [
            {
              groupId: 'hill-guard-front-group',
              factionId: 'hill',
              memberIds: [otherThreat.entityId],
              initialEngagementStance: 'remain-passive' as const,
            },
          ]
        : []),
    ],
  };
}
