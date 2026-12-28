import type { Scenario, Terrain } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { DROMEDARY_RULESET_ID } from './rulesets.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const DROMEDARY_LAYOUTS = ['narrow', 'wide'] as const;
export type DromedaryLayout = (typeof DROMEDARY_LAYOUTS)[number];
export const DROMEDARY_ID = 'yard-dromedary';
export const DROMEDARY_WATCH_ID = 'reed-dromedary-watch';

const BOUNDS = { minX: -16, maxX: 16, minZ: -14, maxZ: 14 };

function yardTerrain(): Terrain {
  const cellsX = 16;
  const cellsZ = 14;
  return {
    cellsX,
    cellsZ,
    heightsMeters: Array.from({ length: (cellsX + 1) * (cellsZ + 1) }, () => 0),
    cells: Array.from({ length: cellsX * cellsZ }, () => ({ surface: 'earth' })),
  };
}

export function createDromedaryScenario(layout: DromedaryLayout = 'narrow'): Scenario {
  const source = createPerceptionScenario();
  const halfGate = layout === 'narrow' ? 1.4 : 1.9;
  const entities = source.factionIds.map((factionId, index) => {
    const observer = source.entities.find((entity) => entity.factionId === factionId)!;
    return {
      ...observer,
      entityId: `${factionId}-dromedary-observer`,
      positionMeters: index === 0 ? { x: -5, y: 0, z: -11 } : { x: 12, y: 0, z: 12 },
      facingRadians: index === 0 ? 0.5 : 0,
    };
  });
  return {
    ...source,
    rulesetId: DROMEDARY_RULESET_ID,
    scenarioId: `dromedary-yard-${layout}`,
    seed: 56_301,
    arenaBoundsMeters: BOUNDS,
    terrain: yardTerrain(),
    environment: createWeatherDefinition('daylight'),
    fire: {
      patches: [
        {
          patchId: 'yard-hearth',
          positionMeters: { x: 13, z: -11 },
          radiusMeters: 1,
          materialId: 'timber',
          initialFuelFraction: 0.5,
          initialMoistureFraction: 0.2,
        },
      ],
    },
    obstacles: [
      {
        obstacleId: 'dromedary-west-screen',
        boundsMeters: { minX: -8, maxX: -halfGate, minZ: -0.5, maxZ: 0.5 },
        heightMeters: 2.85,
      },
      {
        obstacleId: 'dromedary-east-wall',
        boundsMeters: { minX: halfGate, maxX: 8, minZ: -0.5, maxZ: 0.5 },
        heightMeters: 1.65,
      },
    ],
    entities,
    groups: entities.map(({ factionId, entityId }) => ({
      factionId,
      groupId: `${factionId}-dromedary-watch`,
      memberIds: [entityId],
    })),
    skirmish: { ...source.skirmish!, aiFactionIds: [], timeLimitTicks: 1_800 },
    animals: [
      {
        entityId: DROMEDARY_ID,
        profileId: 'dromedary-v1',
        positionMeters: { x: 0, y: 0, z: -8 },
        facingRadians: 0,
        roamGait: 'pace',
        roamWaypointsMeters: [
          { x: 0, z: 10 },
          { x: -6, z: 10 },
          { x: 0, z: -8 },
        ],
      },
    ],
  };
}
