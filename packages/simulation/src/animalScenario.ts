import type { FirePatchDefinition, Scenario, Terrain } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { FREE_ANIMALS_RULESET_ID } from './rulesets.js';
import { createWeatherDefinition } from './weatherScenario.js';

const BOUNDS = { minX: -18, maxX: 18, minZ: -16, maxZ: 16 };
const CELLS_X = 18;
const CELLS_Z = 16;

function groundHeight(x: number): number {
  return Math.max(0, x - 10) * 0.12;
}

function yardTerrain(): Terrain {
  return {
    cellsX: CELLS_X,
    cellsZ: CELLS_Z,
    heightsMeters: Array.from({ length: (CELLS_X + 1) * (CELLS_Z + 1) }, (_, index) =>
      groundHeight(BOUNDS.minX + 2 * (index % (CELLS_X + 1))),
    ),
    cells: Array.from({ length: CELLS_X * CELLS_Z }, (_, index) => {
      const x = BOUNDS.minX + 2 * (index % CELLS_X) + 1;
      const z = BOUNDS.minZ + 2 * Math.floor(index / CELLS_X) + 1;
      return { surface: x >= 9 && z >= -5 && z <= 3 ? 'mud' : 'grass' };
    }),
  };
}

export type FreeAnimalDrill = 'yard' | 'hazard';

/** Human observers watch a free horse through cover and a dog crossing the narrow paddock gate. */
export function createFreeAnimalScenario(drill: FreeAnimalDrill = 'yard'): Scenario {
  const source = createPerceptionScenario();
  const hazard = drill === 'hazard';
  const animals: NonNullable<Scenario['animals']> = [
    {
      entityId: 'yard-horse',
      profileId: 'horse-v1',
      positionMeters: { x: hazard ? -6 : -12, y: 0, z: 4 },
      facingRadians: Math.PI / 2,
      ...(hazard
        ? {}
        : {
            roamGait: 'trot' as const,
            roamWaypointsMeters: [
              { x: 13, z: 4 },
              { x: -12, z: 4 },
            ],
          }),
    },
    {
      entityId: 'yard-dog',
      profileId: 'dog-v1',
      positionMeters: { x: 10, y: 0, z: -7 },
      facingRadians: 0,
      roamGait: 'walk',
      roamWaypointsMeters: [
        { x: 10, z: 9 },
        { x: 10, z: -7 },
      ],
    },
  ];
  const fire: FirePatchDefinition = {
    patchId: 'yard-brush',
    positionMeters: hazard ? { x: -6, z: 4 } : { x: 14, z: 7 },
    radiusMeters: 1.6,
    materialId: 'grass',
    initialFuelFraction: hazard ? 0.65 : 0.85,
    initialMoistureFraction: 0.08,
    ignitionTick: hazard ? 12 : 360,
  };
  const entities = source.factionIds.map((factionId, index) => {
    const observer = source.entities.find((entity) => entity.factionId === factionId)!;
    return {
      ...observer,
      entityId: `${factionId}-yard-observer`,
      positionMeters: { x: 0, y: 0, z: index === 0 ? -11 : 12 },
      facingRadians: index === 0 ? 0 : Math.PI,
    };
  });
  return {
    ...source,
    rulesetId: FREE_ANIMALS_RULESET_ID,
    scenarioId: `free-animals-${drill}`,
    seed: 56_201,
    arenaBoundsMeters: BOUNDS,
    terrain: yardTerrain(),
    environment: createWeatherDefinition('daylight'),
    fire: { patches: [fire] },
    obstacles: [
      {
        obstacleId: 'yard-screen',
        boundsMeters: { minX: -3.2, maxX: 3.2, minZ: -1, maxZ: 0.5 },
        heightMeters: 2.6,
      },
      {
        obstacleId: 'yard-west-fence',
        boundsMeters: { minX: 7, maxX: 9.15, minZ: -0.5, maxZ: 0.3 },
        heightMeters: 0.9,
      },
      {
        obstacleId: 'yard-east-fence',
        boundsMeters: { minX: 10.85, maxX: 13, minZ: -0.5, maxZ: 0.3 },
        heightMeters: 0.9,
      },
    ],
    entities,
    groups: entities.map(({ factionId, entityId }) => ({
      factionId,
      groupId: `${factionId}-yard-watch`,
      memberIds: [entityId],
    })),
    skirmish: { ...source.skirmish!, aiFactionIds: [], timeLimitTicks: 1_800 },
    animals,
  };
}
