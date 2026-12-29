import {
  TICK_HZ,
  type EngagementStance,
  type LivingEntity,
  type Scenario,
} from '../../contracts/src/index.js';
import { createPerceptionScenario, createRangedScenario } from './demoScenario.js';
import { DEFAULT_ENGAGEMENT_STANCE } from './engagementStance.js';
import { ENGAGEMENT_STANCE_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const ENGAGEMENT_STANCES: readonly EngagementStance[] = [
  'attack-on-sight',
  'attack-when-engaged',
  'remain-passive',
];
export const ENGAGEMENT_STANCE_LAYOUTS = [
  'front',
  'idle',
  'rear',
  'screen',
  'depleted',
  'bow',
] as const;
export type EngagementStanceLayout = (typeof ENGAGEMENT_STANCE_LAYOUTS)[number];
export const ENGAGEMENT_DEFENDER_ID = 'reed-stance-defender-1';
export const ENGAGEMENT_DEFENDER_GROUP_ID = 'reed-stance-defender';
export const ENGAGEMENT_ATTACKER_ID = 'hill-stance-attacker-1';

const BOUNDS = { minX: -17, maxX: 17, minZ: -19, maxZ: 19 };

export function createEngagementStanceScenario(
  stance: EngagementStance = DEFAULT_ENGAGEMENT_STANCE,
  layout: EngagementStanceLayout = 'front',
): Scenario {
  const { entities: source, factionIds, skirmish } = createPerceptionScenario();
  const template = source.find(({ factionId }) => factionId === 'hill')!;
  const warrior = (
    entityId: string,
    factionId: string,
    x: number,
    z: number,
    facingRadians: number,
  ): LivingEntity => ({
    ...structuredClone(template),
    entityId,
    factionId,
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: { weaponProfileId: 'norse-sword', shieldProfileId: 'norse-round-shield' },
  });
  const defender = warrior(ENGAGEMENT_DEFENDER_ID, 'reed', 0, 0, 0);
  if (layout === 'depleted' || layout === 'bow') {
    const bowman = createRangedScenario().entities.find(({ factionId }) => factionId === 'reed')!;
    defender.equipment = structuredClone(bowman.equipment!);
    defender.ammunition = { arrowsRemaining: layout === 'bow' ? 3 : 0 };
  }
  const attacker = warrior(
    ENGAGEMENT_ATTACKER_ID,
    'hill',
    0,
    layout === 'rear' ? -0.96 : layout === 'bow' ? 13 : 0.96,
    layout === 'rear' ? 0 : Math.PI,
  );
  const reedReserve = warrior('reed-stance-reserve-1', 'reed', -7, -9, 0);
  const hillReserve = warrior('hill-stance-reserve-1', 'hill', 7, 16, Math.PI);
  return {
    schemaVersion: 1,
    scenarioId: `engagement-stance-${layout}-${stance}`,
    rulesetId: ENGAGEMENT_STANCE_RULESET_ID,
    seed: 136_801,
    tickHz: TICK_HZ,
    arenaBoundsMeters: BOUNDS,
    factionIds,
    entities: [defender, attacker, reedReserve, hillReserve],
    groups: [
      {
        groupId: ENGAGEMENT_DEFENDER_GROUP_ID,
        factionId: 'reed',
        memberIds: [defender.entityId],
        initialEngagementStance: stance,
        initialFormation: { filesPerRank: 1, facingRadians: 0, stance: 'shieldwall' },
      },
      {
        groupId: 'hill-stance-attacker',
        factionId: 'hill',
        memberIds: [attacker.entityId],
        ...(layout === 'idle' || layout === 'bow'
          ? { initialEngagementStance: 'remain-passive' as const }
          : { initialOrder: { kind: 'engage' as const } }),
      },
      { groupId: 'reed-stance-reserve', factionId: 'reed', memberIds: [reedReserve.entityId] },
      { groupId: 'hill-stance-reserve', factionId: 'hill', memberIds: [hillReserve.entityId] },
    ],
    obstacles:
      layout === 'screen'
        ? [
            {
              obstacleId: 'stance-screen',
              boundsMeters: { minX: -1.5, maxX: 1.5, minZ: 0.44, maxZ: 0.52 },
              heightMeters: 3,
            },
          ]
        : [],
    contactPolicy: 'line-of-sight',
    terrain: sampleTerrain(
      BOUNDS,
      17,
      19,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
    skirmish: { ...skirmish!, aiFactionIds: [], timeLimitTicks: 1_200 },
  };
}
