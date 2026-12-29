import type { Scenario } from '../../contracts/src/index.js';
import { createEngagementStanceScenario } from './engagementStanceScenario.js';
import { REORIENTATION_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const REORIENTATION_STATIONS = [
  { groupId: 'reed-open-wall', x: 0, facingRadians: Math.PI / 2 },
  { groupId: 'reed-gapped-wall', x: -7, facingRadians: Math.PI },
  { groupId: 'reed-post-wall', x: 7, facingRadians: Math.PI / 2 },
] as const;

export function createReorientationScenario(): Scenario {
  const base = createEngagementStanceScenario('remain-passive', 'idle');
  const template = base.entities.find(({ factionId }) => factionId === 'reed')!;
  const arena = { minX: -13, maxX: 13, minZ: -9, maxZ: 9 };
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  for (const { groupId, x } of REORIENTATION_STATIONS) {
    const offsets =
      groupId === 'reed-gapped-wall'
        ? [
            [-1.6, 0.3],
            [-0.8, 0.3],
            [0.8, 0.3],
            [1.6, 0.3],
            [-0.8, -0.6],
          ]
        : [
            [-1.2, 0.3],
            [-0.4, 0.3],
            [0.4, 0.3],
            [1.2, 0.3],
            [-0.4, -0.5],
            [0.4, -0.5],
          ];
    const members = offsets.map(([dx, z], index) => ({
      ...structuredClone(template),
      entityId: `${groupId}-${index + 1}`,
      positionMeters: { x: x + dx, y: 0, z },
      facingRadians: 0,
    }));
    entities.push(...members);
    groups.push({
      groupId,
      factionId: 'reed',
      memberIds: members.map(({ entityId }) => entityId),
      initialFormation: { filesPerRank: 4, facingRadians: 0, stance: 'shieldwall' },
      initialFormationSpacing: 'authored',
      initialEngagementStance: 'remain-passive',
    });
  }
  const observer = base.entities.find(({ factionId }) => factionId === 'hill')!;
  entities.push({
    ...observer,
    entityId: 'hill-observer-1',
    positionMeters: { x: 0, y: 0, z: 7 },
  });
  groups.push({
    groupId: 'hill-observer',
    factionId: 'hill',
    memberIds: ['hill-observer-1'],
    initialEngagementStance: 'remain-passive',
  });

  return {
    ...base,
    scenarioId: 'turning-yard',
    rulesetId: REORIENTATION_RULESET_ID,
    seed: 150_001,
    arenaBoundsMeters: arena,
    entities,
    groups,
    obstacles: [
      {
        obstacleId: 'turning-yard-post',
        boundsMeters: { minX: 7.93, maxX: 8.15, minZ: -1.15, maxZ: -0.93 },
        heightMeters: 1.8,
      },
    ],
    terrain: sampleTerrain(
      arena,
      26,
      18,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
  };
}
