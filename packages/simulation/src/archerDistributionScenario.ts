import type { ArenaObstacle, Scenario } from '../../contracts/src/index.js';
import { createRangedScenario } from './demoScenario.js';
import { ARCHER_DISTRIBUTION_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const VOLLEY_YARD_LAYOUTS = [
  'equal',
  'one-clear',
  'split-cover',
  'closer',
  'loss',
  'cpu',
] as const;
export type VolleyYardLayout = (typeof VOLLEY_YARD_LAYOUTS)[number];
export const VOLLEY_ARCHER_GROUP_ID = 'reed-volley-line';
export const VOLLEY_CENTER_GROUP_ID = 'hill-volley-center';
export const VOLLEY_LOSS_DESTINATION = { x: -1.32, z: 9.6 };

const BOUNDS = { minX: -16, maxX: 16, minZ: -19, maxZ: 19 };

function obstacle(
  obstacleId: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  heightMeters: number,
): ArenaObstacle {
  return { obstacleId, boundsMeters: { minX, maxX, minZ, maxZ }, heightMeters };
}

function volleyScreens(layout: VolleyYardLayout): ArenaObstacle[] {
  switch (layout) {
    case 'one-clear':
      return [
        obstacle('volley-west-screen', -3.2, -1.45, 7, 7.3, 1.35),
        obstacle('volley-east-screen', 1.45, 3.2, 7, 7.3, 1.35),
      ];
    case 'split-cover':
      return [obstacle('volley-middle-screen', -0.4, 0.4, -1.8, 4.6, 1.35)];
    case 'loss':
      return [obstacle('volley-loss-screen', -2.2, -0.5, 8.75, 9.0, 3.1)];
    default:
      return [];
  }
}

export function createVolleyYardScenario(layout: VolleyYardLayout = 'equal'): Scenario {
  const base = createRangedScenario();
  const reed = layout === 'cpu' ? 'hill' : 'reed';
  const hill = reed === 'reed' ? 'hill' : 'reed';
  const archerTemplate = base.entities.find(({ equipment }) => equipment?.ranged)!;
  const targetTemplate = base.entities.find(({ equipment }) => !equipment?.ranged)!;
  const groupId = `${reed}-volley-line`;
  const archers = Array.from({ length: 6 }, (_, index) => {
    const archer = structuredClone(archerTemplate);
    archer.entityId = `${groupId}-${index + 1}`;
    archer.factionId = reed;
    archer.positionMeters = { x: (index - 2.5) * 0.85, y: 0, z: -9 };
    archer.facingRadians = 0;
    archer.ammunition = { arrowsRemaining: 3 };
    return archer;
  });
  const targets = [
    { lane: 'left', x: -2.65, z: 10.5 },
    { lane: 'center', x: 0, z: layout === 'closer' ? 5 : 9.6 },
    { lane: 'right', x: 2.65, z: 10.5 },
  ].map(({ lane, x, z }) => ({
    ...structuredClone(targetTemplate),
    entityId: `${hill}-volley-${lane}-1`,
    factionId: hill,
    positionMeters: { x, y: 0, z },
    facingRadians: 0,
  }));
  const terrain = sampleTerrain(
    BOUNDS,
    32,
    38,
    () => 0,
    () => ({ surface: 'grass' }),
  );
  return applyTerrain(
    {
      ...base,
      scenarioId: `volley-yard-${layout}`,
      rulesetId: ARCHER_DISTRIBUTION_RULESET_ID,
      seed: 160_017,
      arenaBoundsMeters: BOUNDS,
      entities: [...archers, ...targets],
      groups: [
        {
          groupId,
          factionId: reed,
          memberIds: archers.map(({ entityId }) => entityId),
          initialFormation: { filesPerRank: 6, facingRadians: 0 },
          initialFormationSpacing: 'authored',
        },
        ...targets.map(({ entityId }) => ({
          groupId: entityId.slice(0, -2),
          factionId: hill,
          memberIds: [entityId],
        })),
      ],
      obstacles: volleyScreens(layout),
      contactPolicy: 'line-of-sight',
      skirmish: {
        ...base.skirmish!,
        aiFactionIds: layout === 'cpu' ? ['hill'] : [],
        timeLimitTicks: 660,
      },
    },
    terrain,
  );
}
