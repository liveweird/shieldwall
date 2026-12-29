import type { Scenario } from '../../contracts/src/index.js';
import { TERRAIN_GATES_V3_RULESET_ID } from './rulesets.js';
import { createTerrainGateScenario } from './terrainGateScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

const BOUNDS = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
const BANKS = [
  { groupId: 'reed-north-line', x: 4.5, z: 7.5 },
  { groupId: 'reed-south-line', x: -3.5, z: -7.5 },
] as const;

export const SHIFTING_CROSSING_LAYOUTS = ['shifting', 'straight', 'blocked'] as const;
export type ShiftingCrossingLayout = (typeof SHIFTING_CROSSING_LAYOUTS)[number];

export function shiftingCrossingOrders(layout: ShiftingCrossingLayout = 'shifting') {
  return BANKS.map(({ groupId }, index) => {
    const other = BANKS[1 - index];
    return { groupId, destinationMeters: { x: layout === 'straight' ? 0.5 : other.x, z: other.z } };
  });
}

/** Two friendly infantry lines trading banks through a laterally shifting ford. */
export function createShiftingCrossingScenario(
  layout: ShiftingCrossingLayout = 'shifting',
): Scenario {
  const base = createTerrainGateScenario('single');
  const shallowCell = (column: number, row: number): boolean => {
    const center = layout === 'straight' ? 10 : row + 1;
    return (
      row < 5 ||
      row >= 13 ||
      (Math.abs(column - center) <= 1 && (layout !== 'blocked' || row < 8 || row > 10))
    );
  };
  const terrain = sampleTerrain(
    BOUNDS,
    20,
    20,
    (x, z) => {
      const row = z - BOUNDS.minZ;
      const column = x - BOUNDS.minX;
      return [row - 1, row].some((j) => [column - 1, column].some((i) => shallowCell(i, j)))
        ? 0
        : -1.5;
    },
    () => ({ surface: 'stone', waterSurfaceMeters: 0 }),
  );
  return applyTerrain(
    {
      ...base,
      scenarioId: `shifting-crossing-${layout}`,
      rulesetId: TERRAIN_GATES_V3_RULESET_ID,
      arenaBoundsMeters: BOUNDS,
      entities: base.entities.map((entity) => {
        const bank = BANKS.find(({ groupId }) => entity.entityId.startsWith(groupId));
        const offset = entity.entityId.endsWith('-1') ? -0.425 : 0.425;
        return {
          ...entity,
          positionMeters: bank
            ? { x: (layout === 'straight' ? 0.5 : bank.x) + offset, y: 0, z: bank.z }
            : { x: -8.5, y: 0, z: 8.5 },
        };
      }),
      obstacles: [
        {
          obstacleId: 'bank-screen',
          boundsMeters: { minX: -7.5, maxX: -7, minZ: 4, maxZ: 10 },
          heightMeters: 3,
        },
      ],
    },
    terrain,
  );
}
