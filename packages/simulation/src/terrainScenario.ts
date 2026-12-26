import type {
  ArenaBoundsMeters,
  Scenario,
  Terrain,
  TerrainCell,
} from '../../contracts/src/index.js';
import { createPerceptionScenario, createPerceptionSkirmishScenario } from './demoScenario.js';
import { TERRAIN_RULESET_ID } from './rulesets.js';
import { TerrainModel } from './terrain.js';

export function sampleTerrain(
  bounds: ArenaBoundsMeters,
  cellsX: number,
  cellsZ: number,
  height: (x: number, z: number) => number,
  cell: (x: number, z: number) => TerrainCell,
): Terrain {
  const spacingX = (bounds.maxX - bounds.minX) / cellsX;
  const spacingZ = (bounds.maxZ - bounds.minZ) / cellsZ;
  const heightsMeters: number[] = [];
  const cells: TerrainCell[] = [];
  for (let z = 0; z <= cellsZ; z += 1) {
    for (let x = 0; x <= cellsX; x += 1) {
      heightsMeters.push(
        Math.round(height(bounds.minX + x * spacingX, bounds.minZ + z * spacingZ) * 1000) / 1000,
      );
      if (x < cellsX && z < cellsZ) {
        cells.push(cell(bounds.minX + (x + 0.5) * spacingX, bounds.minZ + (z + 0.5) * spacingZ));
      }
    }
  }
  return { cellsX, cellsZ, heightsMeters, cells };
}

export function applyTerrain(scenario: Scenario, terrain: Terrain): Scenario {
  const model = new TerrainModel(scenario.arenaBoundsMeters, terrain);
  return {
    ...scenario,
    terrain,
    entities: scenario.entities.map((entity) => ({
      ...entity,
      positionMeters: {
        ...entity.positionMeters,
        y: model.sample(entity.positionMeters)!.heightMeters,
      },
    })),
  };
}

function tent(offset: number, halfWidth: number): number {
  return Math.max(0, 1 - Math.abs(offset) / halfWidth);
}

/** A shallow gravel ford with deeper channels on each side and a muddy approach. */
export function createFordScenario(): Scenario {
  const source = createPerceptionSkirmishScenario();
  const bounds = { minX: -32, maxX: 32, minZ: -30, maxZ: 30 };
  const terrain = sampleTerrain(
    bounds,
    32,
    30,
    (x, z) => {
      const ford = Math.min(1, Math.max(0, (10 - Math.abs(x)) / 4));
      const channel = Math.min(1, Math.max(0, (6 - Math.abs(z)) / 4));
      const bed = -1.38 + ford * 1.01;
      const ridge = 3.2 * tent(x + 18, 8) * tent(z + 15, 7);
      return 0.28 + (bed - 0.28) * channel + ridge;
    },
    (x, z) => {
      if (Math.abs(z) < 6) return { surface: 'stone', waterSurfaceMeters: 0 };
      if (z > 6 && z < 16 && x > -14 && x < -5) return { surface: 'mud' };
      if (x > 12 && x < 26 && z < -7 && z > -20)
        return { surface: 'earth', vegetation: 'woodland' };
      if (x < -14 && x > -26 && z < -9 && z > -21) return { surface: 'stone', vegetation: 'scrub' };
      return { surface: 'grass' };
    },
  );
  return applyTerrain(
    {
      ...source,
      scenarioId: 'reedwater-ford',
      rulesetId: TERRAIN_RULESET_ID,
      seed: 13_018,
      arenaBoundsMeters: bounds,
      obstacles: [
        {
          obstacleId: 'south-bank-boulder',
          boundsMeters: { minX: -23, maxX: -21, minZ: 9, maxZ: 11 },
          baseElevationMeters: 0.28,
          heightMeters: 0.9,
        },
      ],
      entities: source.entities.map((entity) => ({
        ...entity,
        positionMeters: {
          ...entity.positionMeters,
          x: entity.positionMeters.x + (entity.factionId === 'reed' ? -9 : 5),
        },
      })),
    },
    terrain,
  );
}

/** The scout sees one side around a real ridge and can skirt a separate grove. */
export function createTerrainSightScenario(): Scenario {
  const source = createPerceptionScenario();
  const bounds = { minX: -20, maxX: 20, minZ: -22, maxZ: 22 };
  const terrain = sampleTerrain(
    bounds,
    20,
    22,
    (x, z) => 3.9 * tent(x + 6, 8) * tent(z + 4, 9),
    (x, z) => {
      if (x > 1 && x < 15 && z > -11 && z < 1) return { surface: 'earth', vegetation: 'woodland' };
      if (x < -3 && x > -13 && z > -9 && z < 0) return { surface: 'stone' };
      return { surface: 'grass' };
    },
  );
  const archers = source.entities.filter(({ factionId }) => factionId === 'reed');
  const targets = source.entities.filter(({ factionId }) => factionId === 'hill');
  const western = targets.slice(0, 3);
  const eastern = targets.slice(3);
  for (const [index, archer] of archers.entries()) {
    archer.positionMeters = { x: index - 1.5, y: 0, z: 11 };
  }
  for (const [index, target] of western.entries()) {
    target.positionMeters = { x: -8 + (index - 1) * 0.75, y: 0, z: -16 };
  }
  for (const [index, target] of eastern.entries()) {
    target.positionMeters = { x: 9 + (index - 1) * 0.75, y: 0, z: -16 };
  }
  return applyTerrain(
    {
      ...source,
      scenarioId: 'ridge-and-grove-sight',
      rulesetId: TERRAIN_RULESET_ID,
      seed: 13_118,
      arenaBoundsMeters: bounds,
      obstacles: [],
      groups: [
        source.groups[0],
        ...[western, eastern].map((members, index) => ({
          groupId: index ? 'hill-grove' : 'hill-ridge',
          factionId: 'hill',
          memberIds: members.map(({ entityId }) => entityId),
          initialFormation: { filesPerRank: 3, facingRadians: 0, stance: 'shieldwall' as const },
        })),
      ],
    },
    terrain,
  );
}
