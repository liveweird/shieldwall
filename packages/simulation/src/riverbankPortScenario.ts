import type { Scenario, Terrain } from '../../contracts/src/index.js';
import { createFerryCargoScenario } from './ferryCargoScenario.js';
import type { FerryLayout } from './ferryScenario.js';

export const RIVERBANK_PORT_SCENARIO_ID = 'riverbank-port';
export const RIVERBANK_PORT_NORTH_WAREHOUSE_ID = 'port-north-warehouse';
export const RIVERBANK_PORT_SOUTH_WAREHOUSE_ID = 'port-south-warehouse';

function portTerrain(terrain: Terrain, bounds: Scenario['arenaBoundsMeters']): Terrain {
  const { cells, cellsX, cellsZ } = terrain;
  const cellWidth = (bounds.maxX - bounds.minX) / cellsX;
  const cellLength = (bounds.maxZ - bounds.minZ) / cellsZ;
  return {
    ...terrain,
    cells: cells.map((cell, index) => {
      if (cell.waterSurfaceMeters !== undefined) return cell;
      const x = bounds.minX + ((index % cellsX) + 0.5) * cellWidth;
      const z = bounds.minZ + (Math.floor(index / cellsX) + 0.5) * cellLength;
      const bankDistance = Math.abs(z);
      const warehouseSideX = x * Math.sign(z);
      if (bankDistance >= 7 && bankDistance < 9 && warehouseSideX >= 4) {
        return { ...cell, surface: 'mud' };
      }
      const trackCenterX = 3.5 + (bankDistance - 8.5) * 2;
      if (bankDistance >= 8 && bankDistance < 10 && Math.abs(warehouseSideX - trackCenterX) <= 2) {
        return { ...cell, surface: 'earth' };
      }
      return cell;
    }),
  };
}

/** The ferry cargo drill with grounded warehouses beside the two landing approaches. */
export function createRiverbankPortScenario(layout: FerryLayout = 'clear'): Scenario {
  const source = createFerryCargoScenario(layout);
  return {
    ...source,
    scenarioId:
      layout === 'occupied' ? `${RIVERBANK_PORT_SCENARIO_ID}-occupied` : RIVERBANK_PORT_SCENARIO_ID,
    terrain: portTerrain(source.terrain!, source.arenaBoundsMeters),
    obstacles: [
      ...(source.obstacles ?? []),
      {
        obstacleId: RIVERBANK_PORT_NORTH_WAREHOUSE_ID,
        boundsMeters: { minX: -10, maxX: -5, minZ: -14, maxZ: -10 },
        baseElevationMeters: 0.25,
        heightMeters: 3,
      },
      {
        obstacleId: RIVERBANK_PORT_SOUTH_WAREHOUSE_ID,
        boundsMeters: { minX: 5, maxX: 11, minZ: 10, maxZ: 14 },
        baseElevationMeters: 0.25,
        heightMeters: 3,
      },
    ],
  };
}
