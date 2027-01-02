import type { ArenaObstacle, Scenario } from '../../contracts/src/index.js';
import { RAISED_DECK_GROUND_ID } from './raisedDeckScenario.js';
import { TOWER_COMPANIES_RECOVERY_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';
import { createTowerCompaniesScenario } from './towerCompaniesScenario.js';
import { TOWER_VISITOR_ID } from './towerScenario.js';

export const KNIGHTS_TOWER_SCENARIO_ID = 'knights-tower';
export const KNIGHTS_TOWER_RANK_SCENARIO_ID = 'knights-tower-rank';
export const KNIGHTS_TOWER_GUARDED_RANK_SCENARIO_ID = 'knights-tower-rank-guarded';
export const KNIGHTS_TOWER_COMPANY_ID = TOWER_VISITOR_ID;
export const KNIGHTS_TOWER_YARD_DESTINATION = { x: 0, z: 7 } as const;
export const KNIGHTS_TOWER_RECOVERY_DESTINATION = { x: -1.75, z: -1.5 } as const;
export const KNIGHTS_TOWER_SOUTH_DECK_DESTINATION = { x: -0.75, z: -1.5 } as const;
export const KNIGHTS_TOWER_WALL_PREFIX = 'knights-tower-wall-';
export const KNIGHTS_TOWER_PIER_PREFIX = 'knights-tower-pier-';
export const KNIGHTS_TOWER_STOREHOUSE_ID = 'knights-tower-storehouse';
export const KNIGHTS_TOWER_WELL_ID = 'knights-tower-well';

export type KnightsTowerGuardSetup = 'clear' | 'guarded' | 'recovery';

const ARENA = { minX: -18, maxX: 18, minZ: -17, maxZ: 21 };
const NORTH_GATE = { minZ: 11.5, maxZ: 12.4 };

export function isKnightsTowerScenario(scenarioId: string | null | undefined): boolean {
  return (
    scenarioId === KNIGHTS_TOWER_SCENARIO_ID ||
    scenarioId === KNIGHTS_TOWER_RANK_SCENARIO_ID ||
    scenarioId === KNIGHTS_TOWER_GUARDED_RANK_SCENARIO_ID
  );
}

function obstacle(
  obstacleId: string,
  boundsMeters: ArenaObstacle['boundsMeters'],
  heightMeters: number,
): ArenaObstacle {
  return { obstacleId, boundsMeters, heightMeters };
}

function courtyardObstacles(): ArenaObstacle[] {
  return [
    obstacle(
      `${KNIGHTS_TOWER_WALL_PREFIX}west`,
      { minX: -12, maxX: -11.2, minZ: -12.5, maxZ: 11.5 },
      1.65,
    ),
    obstacle(
      `${KNIGHTS_TOWER_WALL_PREFIX}east`,
      { minX: 11.2, maxX: 12, minZ: -12.5, maxZ: 11.5 },
      1.65,
    ),
    obstacle(
      `${KNIGHTS_TOWER_WALL_PREFIX}south`,
      { minX: -11.2, maxX: 11.2, minZ: -12.5, maxZ: -11.7 },
      1.65,
    ),
    obstacle(
      `${KNIGHTS_TOWER_WALL_PREFIX}north-west`,
      { minX: -12, maxX: -2.4, ...NORTH_GATE },
      1.65,
    ),
    obstacle(
      `${KNIGHTS_TOWER_WALL_PREFIX}north-east`,
      { minX: 2.4, maxX: 12, ...NORTH_GATE },
      1.65,
    ),
    obstacle(`${KNIGHTS_TOWER_PIER_PREFIX}west`, { minX: -2.4, maxX: -1.6, ...NORTH_GATE }, 2.2),
    obstacle(`${KNIGHTS_TOWER_PIER_PREFIX}east`, { minX: 1.6, maxX: 2.4, ...NORTH_GATE }, 2.2),
    obstacle(KNIGHTS_TOWER_STOREHOUSE_ID, { minX: -11, maxX: -6, minZ: 4, maxZ: 8 }, 3.2),
    obstacle(KNIGHTS_TOWER_WELL_ID, { minX: 4.3, maxX: 5.9, minZ: 5.1, maxZ: 6.7 }, 0.95),
  ];
}

/** A defensible yard built around the existing Watchtower companies stair and fighting deck. */
export function createKnightsTowerScenario(): Scenario {
  const tower = createTowerCompaniesScenario();
  return {
    ...tower,
    scenarioId: KNIGHTS_TOWER_SCENARIO_ID,
    arenaBoundsMeters: ARENA,
    terrain: sampleTerrain(
      ARENA,
      36,
      38,
      () => 0,
      (x, z) => ({
        surface:
          (Math.abs(x) < 2 && z > 3) || (Math.abs(x) < 11.2 && z >= 4 && z < 9) ? 'earth' : 'grass',
      }),
    ),
    obstacles: [...tower.obstacles!, ...courtyardObstacles()],
    entities: tower.entities.map((entity) =>
      entity.factionId === 'reed'
        ? { ...entity, positionMeters: { ...entity.positionMeters, z: 16.5 } }
        : entity,
    ),
  };
}

/** A two-file company that can enter the room and reform on either side of the stair. */
export function createKnightsTowerRankScenario(
  guardSetup: KnightsTowerGuardSetup = 'clear',
): Scenario {
  const scenario = createKnightsTowerScenario();
  const [leader, wing] = scenario.entities.filter(({ factionId }) => factionId === 'reed');
  const rank = Array.from({ length: 6 }, (_, index) => {
    const member = structuredClone(index === 0 ? leader : wing);
    if (index >= 2) member.entityId = `${leader.entityId}-${index}`;
    member.positionMeters = {
      x: (0.5 - (index % 2)) * 0.9,
      y: 0,
      z: 16.5 + (Math.floor(index / 2) - 1) * 0.9,
    };
    return member;
  });
  const guards = scenario.entities
    .filter(({ factionId }) => factionId === 'hill')
    .map((guard, index) =>
      guardSetup !== 'clear'
        ? guard
        : {
            ...guard,
            positionMeters: { ...guard.positionMeters, x: 2.1, z: 1.75 - index * 0.9 },
          },
    );

  return {
    ...scenario,
    scenarioId:
      guardSetup === 'clear'
        ? KNIGHTS_TOWER_RANK_SCENARIO_ID
        : KNIGHTS_TOWER_GUARDED_RANK_SCENARIO_ID,
    ...(guardSetup === 'recovery' ? { rulesetId: TOWER_COMPANIES_RECOVERY_RULESET_ID } : {}),
    entities: [...rank, ...guards],
    groups: scenario.groups.map((group) =>
      group.groupId === KNIGHTS_TOWER_COMPANY_ID
        ? {
            ...group,
            memberIds: rank.map(({ entityId }) => entityId),
            initialFormation: { filesPerRank: 2, facingRadians: Math.PI },
            initialFormationSpacing: 'authored',
          }
        : group,
    ),
    surfaceAssignments: [
      ...rank.map(({ entityId }) => ({ entityId, supportId: RAISED_DECK_GROUND_ID })),
      ...scenario.surfaceAssignments!.filter(({ entityId }) =>
        guards.some((guard) => guard.entityId === entityId),
      ),
    ],
  };
}
