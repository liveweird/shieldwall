import type { Scenario } from '../../contracts/src/index.js';
import { createRaisedDeckRampScenario } from './raisedDeckRampScenario.js';
import {
  RAISED_DECK_GROUND_WALKER_ID,
  RAISED_DECK_HILL_OBSERVER_ID,
} from './raisedDeckScenario.js';
import { ROCK_SHELTER_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const ROCK_SHELTER_COVER_DESTINATION = { x: 0, z: 0.6 } as const;
export const ROCK_SHELTER_OPEN_DESTINATION = { x: 5.75, z: 0.6 } as const;

/** A dry stone floor opens into a covered approach below the traversable rock shelf. */
export function createRockShelterScenario(): Scenario {
  const scenario = createRaisedDeckRampScenario();
  scenario.scenarioId = 'split-rock-shelter';
  scenario.rulesetId = ROCK_SHELTER_RULESET_ID;
  scenario.walkableStructure!.platforms[0].thicknessMeters = 0.5;
  scenario.entities.find(
    ({ entityId }) => entityId === RAISED_DECK_GROUND_WALKER_ID,
  )!.positionMeters.z = 7;
  scenario.entities.find(
    ({ entityId }) => entityId === RAISED_DECK_HILL_OBSERVER_ID,
  )!.positionMeters = { x: 6.7, y: 0, z: -6 };
  scenario.terrain = sampleTerrain(
    scenario.arenaBoundsMeters,
    24,
    28,
    () => 0,
    (x, z) => ({
      surface: Math.abs(x) < (z < -3 ? 5 : 6) ? 'stone' : 'earth',
      ...(Math.abs(x) > 8 ? { vegetation: 'scrub' } : {}),
    }),
  );
  scenario.obstacles = [
    {
      obstacleId: 'west-abutment',
      boundsMeters: { minX: -4.7, maxX: -3, minZ: -3.1, maxZ: 2.4 },
      heightMeters: 3.5,
    },
    {
      obstacleId: 'east-abutment',
      boundsMeters: { minX: 3, maxX: 4.65, minZ: -3.5, maxZ: 2.8 },
      heightMeters: 3.1,
    },
    {
      obstacleId: 'west-scree',
      boundsMeters: { minX: -5.35, maxX: -4.7, minZ: -2.35, maxZ: 2.9 },
      heightMeters: 1.95,
    },
    {
      obstacleId: 'east-scree',
      boundsMeters: { minX: 4.65, maxX: 5.1, minZ: -1.7, maxZ: 3.1 },
      heightMeters: 1.65,
    },
  ];
  return scenario;
}
