import type { Scenario } from '../../contracts/src/index.js';
import { TERRAIN_GATES_V7_RULESET_ID, TERRAIN_GATES_V8_RULESET_ID } from './rulesets.js';
import { createTerrainGateScenario } from './terrainGateScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

const BOUNDS = { minX: -26, maxX: 26, minZ: -19, maxZ: 20 };

export const RETURN_CROSSING_ORDERS = [
  { groupId: 'reed-west-return', start: { x: -15, z: -10 }, destinationMeters: { x: 15, z: -10 } },
  { groupId: 'reed-east-return', start: { x: 15, z: -12 }, destinationMeters: { x: -15, z: -12 } },
] as const;

/** Two parallel fords link separated south banks to the same broad north bank. */
export function createReturnCrossingScenario(routeAware = true): Scenario {
  const base = createTerrainGateScenario('single');
  const footman = base.entities.find(({ factionId }) => factionId === 'reed')!;
  const sentry = base.entities.find(({ factionId }) => factionId === 'hill')!;
  const shallow = (x: number, z: number) => {
    if (z >= 10) return true;
    if (z < -4 || z >= 3) return Math.abs(x) >= 5;
    return Math.min(Math.abs(x - (z - 11)), Math.abs(x - (z + 11))) <= 1;
  };
  const terrain = sampleTerrain(
    BOUNDS,
    52,
    39,
    (x, z) => ([z - 1, z].some((row) => [x - 1, x].some((col) => shallow(col, row))) ? 0 : -1.5),
    (x, z) =>
      z >= 10 || ((z < -4 || z >= 3) && Math.abs(x) >= 5)
        ? { surface: 'grass' }
        : { surface: 'stone', waterSurfaceMeters: 0 },
  );
  const entities: Scenario['entities'] = [];
  const groups = RETURN_CROSSING_ORDERS.map(({ start, groupId }) => {
    const memberIds = [0, 1].map((index) => {
      const entityId = `${groupId}-${index + 1}`;
      entities.push({
        ...structuredClone(footman),
        entityId,
        positionMeters: { x: start.x + (index - 0.5) * 0.85, y: 0, z: start.z },
        facingRadians: 0,
      });
      return entityId;
    });
    return {
      groupId,
      factionId: 'reed',
      memberIds,
      initialFormation: { filesPerRank: 2, facingRadians: 0 },
      initialFormationSpacing: 'authored' as const,
    };
  });
  return applyTerrain(
    {
      ...base,
      scenarioId: routeAware ? 'return-crossing' : 'return-crossing-v7',
      rulesetId: routeAware ? TERRAIN_GATES_V8_RULESET_ID : TERRAIN_GATES_V7_RULESET_ID,
      seed: 130_825,
      arenaBoundsMeters: BOUNDS,
      environment: createWeatherDefinition('daylight'),
      terrain,
      entities: [...entities, { ...sentry, positionMeters: { x: -23, y: 0, z: 17 } }],
      groups: [...groups, base.groups.find(({ factionId }) => factionId === 'hill')!],
      obstacles: [],
    },
    terrain,
  );
}
