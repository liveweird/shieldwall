import {
  TICK_HZ,
  type GroundPointMeters,
  type LivingEntity,
  type Scenario,
} from '../../contracts/src/index.js';
import { TERRAIN_GATES_V7_RULESET_ID } from './rulesets.js';
import { TerrainModel } from './terrain.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const GORGE_TRUNK_PREFIX = 'gorge-trunk-';
export const GORGE_APPROACHES = ['floor', 'ridge'] as const;
export type GorgeApproach = (typeof GORGE_APPROACHES)[number];
export const GORGE_ROUTE_GROUP = 'reed-wall';
export const GORGE_ROUTE_DESTINATIONS: Record<GorgeApproach, GroundPointMeters> = {
  floor: { x: -6, z: 8 },
  ridge: { x: 11, z: 8 },
};

const BOUNDS = { minX: -26, maxX: 26, minZ: -28, maxZ: 28 };
const DEFAULT_SEED = 140_017;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function elevation(x: number, z: number): number {
  const mouth = clamp((27 - Math.abs(z)) / 13);
  const pinch = Math.max(clamp((4 - Math.abs(z)) / 2), clamp((3 - Math.abs(Math.abs(z) - 12)) / 2));
  const eastFace = clamp((x + 1 + 4.3 * pinch) / 3.5);
  const westFace = clamp((-11 + 3.6 * pinch - x) / 3);
  const ridgeCrest = 1.65 * clamp((8 - Math.abs(z + 1)) / 7) * clamp((x - 3) / 3);
  return 0.2 + mouth * Math.max(7.5 * westFace, 5.4 * eastFace + ridgeCrest);
}

function warrior(
  entityId: string,
  factionId: string,
  point: GroundPointMeters,
  facingRadians: number,
  archer: boolean,
  leader: boolean,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { ...point, y: 0 },
    facingRadians,
    equipment: {
      weaponProfileId: archer ? 'norse-sword' : 'norse-spear',
      shieldProfileId: 'norse-round-shield',
      ...(archer
        ? {
            ranged: {
              bowProfileId: 'norse-yew-bow',
              arrowProfileId: 'norse-iron-arrow',
              quiverProfileId: 'norse-quiver',
            },
          }
        : {}),
    },
    condition: {
      stamina: 1,
      morale: 0.88,
      wounds: [],
      bloodLossFraction: 0,
      incapacitated: false,
    },
    leadershipExpertise: leader ? 0.82 : 0,
    ...(leader ? { leadershipRoleId: 'norse-retinue-leader' } : {}),
    ...(archer ? { ammunition: { arrowsRemaining: 18 } } : {}),
  };
}

/** A dry gorge and an exposed eastern ridge meet on broad ground at either end. */
export function createWoodedGorgeScenario(
  drill: 'defense' | 'survey' = 'defense',
  seed = DEFAULT_SEED,
): Scenario {
  const terrain = sampleTerrain(BOUNDS, 52, 56, elevation, (x, z) => {
    if (Math.abs(elevation(x + 0.5, z) - elevation(x - 0.5, z)) > 0.72) return { surface: 'stone' };
    const floor = x > -11 && x < -2;
    const floorWood = floor && Math.abs(z) < 14 && (x < -6.8 || z < -4);
    const eastWood = x > 14 && x < 23 && Math.abs(z) < 17;
    const westWood = x < -16 && Math.abs(z) < 15;
    if (floorWood || eastWood || westWood) return { surface: 'earth', vegetation: 'woodland' };
    if (floor) return { surface: 'earth' };
    if (x > 6 && x < 14) return { surface: 'grass' };
    return { surface: 'stone' };
  });
  const model = new TerrainModel(BOUNDS, terrain);
  const trunks: GroundPointMeters[] = [
    { x: -8.25, z: -11 },
    { x: -9.25, z: -8 },
    { x: -4, z: -7 },
    { x: -8.5, z: -2 },
    { x: -3.4, z: -2 },
    { x: -8.6, z: 6 },
    { x: -4, z: 12 },
    { x: 15.1, z: -12 },
    { x: 18.7, z: -9 },
    { x: 16.5, z: -5 },
    { x: 19, z: -1 },
    { x: 15.5, z: 4 },
    { x: 20.25, z: 7 },
    { x: 16.1, z: 11 },
  ];
  const obstacles = trunks.map(({ x, z }, index) => {
    const half = index % 3 === 0 ? 0.36 : 0.29;
    const corners = [-half, half].flatMap((dx) =>
      [-half, half].map((dz) => model.sample({ x: x + dx, z: z + dz })!.heightMeters),
    );
    const baseElevationMeters = Math.min(...corners, model.sample({ x, z })!.heightMeters) - 0.02;
    return {
      obstacleId: `${GORGE_TRUNK_PREFIX}${index + 1}`,
      boundsMeters: { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half },
      baseElevationMeters,
      heightMeters: 3.8 + (index % 4) * 0.3,
    };
  });

  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const add = (
    factionId: string,
    key: string,
    count: number,
    point: GroundPointMeters,
    facing: number,
    archer: boolean,
    files = count,
  ) => {
    const groupId = `${factionId}-${key}`;
    const memberIds = Array.from({ length: count }, (_, index) => {
      const entityId = `${groupId}-${index + 1}`;
      entities.push(
        warrior(
          entityId,
          factionId,
          {
            x: point.x + ((index % files) - (files - 1) / 2) * 0.85,
            z: point.z - Math.floor(index / files) * 0.92 * Math.cos(facing),
          },
          facing,
          archer,
          index === Math.floor(count / 2),
        ),
      );
      return entityId;
    });
    groups.push({
      groupId,
      factionId,
      memberIds,
      initialOrder: { kind: archer ? 'shoot' : 'hold' },
      initialFormation: { filesPerRank: files, facingRadians: facing },
      initialFormationSpacing: 'authored',
    });
  };
  if (drill === 'survey') {
    add('reed', 'wall', 6, { x: -6, z: -21 }, 0, false);
    add('hill', 'watch', 2, { x: 9, z: 17 }, Math.PI, false);
  } else {
    add('reed', 'wall', 6, { x: -6, z: -21 }, 0, false);
    add('reed', 'bow', 2, { x: 8, z: -12 }, 0, true);
    add('hill', 'floor', 6, { x: -6, z: 15.5 }, Math.PI, false, 2);
    add('hill', 'ridge', 6, { x: 10, z: 11 }, Math.PI, false);
    add('hill', 'bow', 4, { x: 10, z: 2 }, Math.PI, true);
  }
  return applyTerrain(
    {
      schemaVersion: 1,
      scenarioId: `wooded-gorge-${drill}`,
      rulesetId: TERRAIN_GATES_V7_RULESET_ID,
      tickHz: TICK_HZ,
      seed,
      arenaBoundsMeters: BOUNDS,
      factionIds: ['reed', 'hill'],
      entities,
      groups,
      terrain,
      obstacles,
      contactPolicy: 'line-of-sight',
      environment: createWeatherDefinition('daylight'),
      skirmish: {
        aiFactionIds: drill === 'defense' ? ['hill'] : [],
        timeLimitTicks: 3_600,
        breakGraceTicks: 180,
        breakSteadyFraction: 0.3,
      },
    },
    terrain,
  );
}
