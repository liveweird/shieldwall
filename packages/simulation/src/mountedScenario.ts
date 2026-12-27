import type { ArenaObstacle, LivingEntity, Scenario, Terrain } from '../../contracts/src/index.js';
import { createFreeAnimalScenario } from './animalScenario.js';
import { MOUNTED_COMBAT_RULESET_ID } from './rulesets.js';

export const MOUNTED_LAYOUTS = ['open', 'barricaded'] as const;
export type MountedLayout = (typeof MOUNTED_LAYOUTS)[number];

export const MOUNTED_RIDER_ID = 'reed-rider-1';
export const MOUNTED_HORSE_ID = 'reed-mount-1';
export const MOUNTED_GROUP_ID = 'reed-rider';
export const MOUNTED_TARGET = { x: 0, z: -10 } as const;
export const MOUNTED_BARRICADE_ID = 'mounted-trial-barricade';

const BOUNDS = { minX: -18, maxX: 18, minZ: -16, maxZ: 16 } as const;
const CELLS_X = 18;
const CELLS_Z = 16;

const BARRICADE: ArenaObstacle = {
  obstacleId: MOUNTED_BARRICADE_ID,
  boundsMeters: { minX: -3.6, maxX: 3.6, minZ: -0.65, maxZ: 0.65 },
  heightMeters: 1.35,
};

function levelTerrain(): Terrain {
  return {
    cellsX: CELLS_X,
    cellsZ: CELLS_Z,
    heightsMeters: Array.from({ length: (CELLS_X + 1) * (CELLS_Z + 1) }, () => 0),
    cells: Array.from({ length: CELLS_X * CELLS_Z }, (_, index) => {
      const x = BOUNDS.minX + 2 * (index % CELLS_X) + 1;
      const z = BOUNDS.minZ + 2 * Math.floor(index / CELLS_X) + 1;
      return Math.abs(x) < 4.5 && Math.abs(z) < 3
        ? { surface: 'earth' as const }
        : { surface: 'grass' as const };
    }),
  };
}

/** One eligible rider, one free horse and one foot opponent for matched mounted approaches. */
export function createMountedScenario(layout: MountedLayout = 'open'): Scenario {
  const source = createFreeAnimalScenario();
  const reedSource = source.entities.find(({ factionId }) => factionId === 'reed')!;
  const hillSource = source.entities.find(({ factionId }) => factionId === 'hill')!;
  const rider: LivingEntity = {
    ...structuredClone(reedSource),
    entityId: MOUNTED_RIDER_ID,
    capabilities: ['group-movement', 'mount-horse'],
    positionMeters: { x: 0, y: 0, z: 11 },
    facingRadians: Math.PI,
    equipment: {
      weaponProfileId: 'norse-spear',
      shieldProfileId: 'norse-round-shield',
    },
  };
  delete rider.ammunition;
  const opponent: LivingEntity = {
    ...structuredClone(hillSource),
    entityId: 'hill-foot-1',
    positionMeters: { x: 0, y: 0, z: -10 },
    facingRadians: 0,
  };

  return {
    ...source,
    rulesetId: MOUNTED_COMBAT_RULESET_ID,
    scenarioId: `mounted-horses-${layout}`,
    seed: 77_101,
    arenaBoundsMeters: BOUNDS,
    terrain: levelTerrain(),
    obstacles: layout === 'barricaded' ? [structuredClone(BARRICADE)] : [],
    entities: [rider, opponent],
    groups: [
      {
        factionId: 'reed',
        groupId: MOUNTED_GROUP_ID,
        memberIds: [MOUNTED_RIDER_ID],
        initialOrder: { kind: 'hold' },
      },
      {
        factionId: 'hill',
        groupId: 'hill-foot',
        memberIds: ['hill-foot-1'],
        initialOrder: { kind: 'hold' },
      },
    ],
    animals: [
      {
        entityId: MOUNTED_HORSE_ID,
        profileId: 'horse-v1',
        positionMeters: { x: 0, y: 0, z: 9 },
        facingRadians: Math.PI,
      },
    ],
    skirmish: { ...source.skirmish!, aiFactionIds: [], timeLimitTicks: 1_800 },
  };
}
