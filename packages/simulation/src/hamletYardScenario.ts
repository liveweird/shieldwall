import type { ArenaObstacle, GroundPointMeters, Scenario } from '../../contracts/src/index.js';
import { createCliffHamletScenario } from './cliffHamletScenario.js';

export const HAMLET_YARD_SCENARIO_ID = 'hamlet-yard';
export const hamletYardOpenDestination: GroundPointMeters = { x: -5, z: -12.5 };
export const hamletYardGateDestination: GroundPointMeters = { x: 5.5, z: -12.5 };

const YARD_GROUND_METERS = 0.6;
const FENCE_HEIGHT_METERS = 1.8;

function yardObstacle(
  part: string,
  boundsMeters: ArenaObstacle['boundsMeters'],
  heightMeters = FENCE_HEIGHT_METERS,
): ArenaObstacle {
  return {
    obstacleId: `hamlet-yard-${part}`,
    boundsMeters,
    baseElevationMeters: YARD_GROUND_METERS,
    heightMeters,
  };
}

/** A working yard beside the east cottages with a genuinely open west gateway. */
export function createHamletYardScenario(seed?: number): Scenario {
  const cliffHamlet = createCliffHamletScenario(seed);
  const yard = [
    yardObstacle('fence-south', { minX: 2, maxX: 9, minZ: -18, maxZ: -17.65 }),
    yardObstacle('fence-north', { minX: 2, maxX: 9, minZ: -10.6, maxZ: -10.25 }),
    yardObstacle('fence-east', { minX: 8.65, maxX: 9, minZ: -17.65, maxZ: -10.6 }),
    yardObstacle('fence-southwest', { minX: 2, maxX: 2.35, minZ: -17.65, maxZ: -17.2 }),
    yardObstacle('gate-south', { minX: 2, maxX: 2.35, minZ: -17.2, maxZ: -16.8 }, 2),
    yardObstacle('gate-north', { minX: 2, maxX: 2.35, minZ: -14, maxZ: -13.6 }, 2),
    yardObstacle('fence-northwest', { minX: 2, maxX: 2.35, minZ: -13.6, maxZ: -10.6 }),
    yardObstacle('well', { minX: 6.45, maxX: 8.05, minZ: -15.5, maxZ: -13.9 }, 0.95),
  ];
  return {
    ...cliffHamlet,
    scenarioId: HAMLET_YARD_SCENARIO_ID,
    obstacles: [...(cliffHamlet.obstacles ?? []), ...yard],
  };
}
