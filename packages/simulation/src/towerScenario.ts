import type { ArenaObstacle, Scenario } from '../../contracts/src/index.js';
import {
  createRaisedDeckCombatScenario,
  RAISED_DECK_COMBAT_REED_ID,
} from './raisedDeckCombatScenario.js';
import { TOWER_RULESET_ID } from './rulesets.js';

export const TOWER_VISITOR_ID = RAISED_DECK_COMBAT_REED_ID;
export const TOWER_INTERIOR_DESTINATION = { x: 0, z: 0.6 } as const;
export const TOWER_PLATFORM_DESTINATION = { x: -0.75, z: 0 } as const;
export const TOWER_ENTRANCE = { x: 0, z: 3.2 } as const;

/** The north doorway opens into a covered room. The south stair reaches the fighting deck. */
export function createTowerScenario(): Scenario {
  const scenario = createRaisedDeckCombatScenario('screened');
  const visitor = scenario.entities.find(({ entityId }) => entityId === TOWER_VISITOR_ID)!;
  visitor.positionMeters = { x: 0, y: 0, z: 7 };
  visitor.facingRadians = Math.PI;
  const walls: ArenaObstacle[] = [
    {
      obstacleId: 'tower-west',
      boundsMeters: { minX: -3.4, maxX: -3, minZ: -3.4, maxZ: 3.4 },
      heightMeters: 4.2,
    },
    {
      obstacleId: 'tower-east',
      boundsMeters: { minX: 3, maxX: 3.4, minZ: -3.4, maxZ: 3.4 },
      heightMeters: 4.2,
    },
    {
      obstacleId: 'tower-entry-west',
      boundsMeters: { minX: -3, maxX: -1.05, minZ: 3, maxZ: 3.4 },
      heightMeters: 4.2,
    },
    {
      obstacleId: 'tower-entry-east',
      boundsMeters: { minX: 1.05, maxX: 3, minZ: 3, maxZ: 3.4 },
      heightMeters: 4.2,
    },
    {
      obstacleId: 'tower-stair-west',
      boundsMeters: { minX: -3, maxX: -1.05, minZ: -3.4, maxZ: -3 },
      heightMeters: 4.2,
    },
    {
      obstacleId: 'tower-stair-east',
      boundsMeters: { minX: 1.05, maxX: 3, minZ: -3.4, maxZ: -3 },
      heightMeters: 4.2,
    },
  ];
  return { ...scenario, scenarioId: 'watchtower', rulesetId: TOWER_RULESET_ID, obstacles: walls };
}
