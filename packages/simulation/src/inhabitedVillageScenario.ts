import type {
  ArenaObstacle,
  GroundPointMeters,
  MoveWaypoint,
  Scenario,
  TerrainCell,
} from '../../contracts/src/index.js';
import { createCliffHamletScenario } from './cliffHamletScenario.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

const ID = 'inhabited-village';
export const INHABITED_VILLAGE_SCENARIO_ID = ID;
export const INHABITED_VILLAGE_GROUP_ID = 'reed-wall';
export const INHABITED_VILLAGE_WALL_PREFIX = `${ID}-wall-`;
export const INHABITED_VILLAGE_BUILDING_PREFIX = `${ID}-building-`;
export const INHABITED_VILLAGE_CHAPEL_ID = `${INHABITED_VILLAGE_BUILDING_PREFIX}chapel`;
export const INHABITED_VILLAGE_PLOT_PREFIX = `${ID}-plot-`;
export const INHABITED_VILLAGE_WELL_PREFIX = `${ID}-well-`;
export const INHABITED_VILLAGE_COUNTER_ID = `${ID}-market-counter`;
export const INHABITED_VILLAGE_START = { x: 0, z: -20 } as const;
export const INHABITED_VILLAGE_DESTINATION = { x: 0, z: 2, facingRadians: 0 } as const;

const BOUNDS = { minX: -24, maxX: 24, minZ: -24, maxZ: 24 };
const GROUND_METERS = 0.3;

type Approach = 'south' | 'west';
type VillageRoute = readonly [MoveWaypoint, ...MoveWaypoint[]];

export const INHABITED_VILLAGE_ROUTES: Readonly<Record<Approach, VillageRoute>> = {
  south: [INHABITED_VILLAGE_DESTINATION],
  west: [
    { x: -21, z: -20, facingRadians: 0 },
    { x: -21, z: -4, facingRadians: 0 },
    { x: 0, z: -4, facingRadians: 0 },
    INHABITED_VILLAGE_DESTINATION,
  ],
};

const GROUP_CENTERS: Readonly<Record<string, GroundPointMeters>> = {
  'reed-wall': INHABITED_VILLAGE_START,
  'reed-reserve': { x: 8, z: -20 },
  'reed-archers': { x: 15, z: -21 },
  'hill-wall': { x: 0, z: 11.5 },
  'hill-reserve': { x: 7.5, z: 11.5 },
  'hill-archers': { x: 0, z: 9 },
};

function terrainCell(x: number, z: number): TerrainCell {
  if (x > -4.5 && x < 6.5 && z > -1 && z < 6) return { surface: 'stone' };
  if ((Math.abs(x) < 3.2 && z < 3) || (x < 3.2 && Math.abs(z + 4) < 1.7))
    return { surface: 'earth' };
  if (x < -19 && z > 1 && z < 10) return { surface: 'grass', vegetation: 'woodland' };
  if (x > 18.5 && z < 13 && z > 2) return { surface: 'grass', vegetation: 'scrub' };
  return { surface: 'grass' };
}

function solids(): ArenaObstacle[] {
  const wall = INHABITED_VILLAGE_WALL_PREFIX;
  const building = INHABITED_VILLAGE_BUILDING_PREFIX;
  const plot = INHABITED_VILLAGE_PLOT_PREFIX;
  const well = INHABITED_VILLAGE_WELL_PREFIX;
  const definitions = [
    [`${wall}south-west`, -18, -3.2, -14, -13.4, 2.2],
    [`${wall}south-east`, 3.2, 18, -14, -13.4, 2.2],
    [`${wall}north`, -18, 18, 13.4, 14, 2.2],
    [`${wall}east`, 17.4, 18, -13.4, 13.4, 2.2],
    [`${wall}west-south`, -18, -17.4, -13.4, -5.7, 2.2],
    [`${wall}west-north`, -18, -17.4, -2.3, 13.4, 2.2],
    [INHABITED_VILLAGE_CHAPEL_ID, -9.2, -5, -1, 5, 4.2],
    [`${building}south-home`, -15, -10, -12, -7, 3.6],
    [`${building}north-home`, -15.5, -10.5, 4, 9, 3.8],
    [`${building}storehouse`, 6, 14, -12, -7, 3.7],
    [`${building}barn`, 8, 14, 4, 9, 4],
    [`${well}square`, 4.4, 6, 2.2, 3.8, 0.95],
    [`${well}west-plot`, -8.2, -6.6, -11.5, -9.9, 0.95],
    [`${plot}west-front-west`, -10, -7.8, -7.4, -7, 1.1],
    [`${plot}west-front-east`, -5.8, -4, -7.4, -7, 1.1],
    [`${plot}west-side`, -4.4, -4, -13.4, -7.4, 1.1],
    [`${plot}east-side`, 13.6, 14, -7, -1, 1.1],
    [`${plot}east-front`, 8, 13.6, -1.4, -1, 1.1],
    [`${plot}east-partition`, 8, 8.4, -7, -3.8, 1.1],
    [INHABITED_VILLAGE_COUNTER_ID, 4.4, 6.8, -1.2, -0.2, 1.05],
  ] as const;
  return definitions.map(([obstacleId, minX, maxX, minZ, maxZ, heightMeters]) => ({
    obstacleId,
    boundsMeters: { minX, maxX, minZ, maxZ },
    baseElevationMeters: GROUND_METERS,
    heightMeters,
  }));
}

/** A village square with a broad front gate and a narrow screened side approach. */
export function createInhabitedVillageScenario(seed = 130_437): Scenario {
  const source = createCliffHamletScenario(seed);
  const positions = new Map(
    source.groups.flatMap(({ groupId, memberIds }) => {
      const center = GROUP_CENTERS[groupId];
      const spacing = groupId.endsWith('archers') ? 1 : 0.75;
      return memberIds.map(
        (id, index) =>
          [
            id,
            {
              x: center.x + (index - (memberIds.length - 1) / 2) * spacing,
              y: GROUND_METERS,
              z: center.z,
            },
          ] as const,
      );
    }),
  );
  return applyTerrain(
    {
      ...source,
      scenarioId: INHABITED_VILLAGE_SCENARIO_ID,
      arenaBoundsMeters: BOUNDS,
      entities: source.entities.map((entity) => ({
        ...entity,
        positionMeters: positions.get(entity.entityId)!,
      })),
      groups: source.groups.map((group) => ({ ...group, initialOrder: { kind: 'hold' } })),
      skirmish: { ...source.skirmish!, aiFactionIds: [] },
      obstacles: solids(),
    },
    sampleTerrain(BOUNDS, 48, 48, () => GROUND_METERS, terrainCell),
  );
}
