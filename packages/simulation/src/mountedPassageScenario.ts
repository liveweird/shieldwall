import type { Scenario } from '../../contracts/src/index.js';
import { createMountedScenario } from './mountedScenario.js';
import { TERRAIN_GATES_V10_RULESET_ID, TERRAIN_GATES_V11_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const MOUNTED_PASSAGE_CASES = [
  'south-first',
  'north-first',
  'deep',
  'on-foot',
  'held',
] as const;
export type MountedPassageCase = (typeof MOUNTED_PASSAGE_CASES)[number];

export const MOUNTED_PASSAGE_RIDERS = [
  {
    bank: 'south',
    groupId: 'reed-south-rider',
    riderId: 'reed-south-rider-1',
    horseId: 'reed-south-horse',
    horseStart: { x: -3.5, z: -8 },
    riderStart: { x: -3.5, z: -9.65 },
    facing: 0,
    destinationMeters: { x: -1, z: 9 },
  },
  {
    bank: 'north',
    groupId: 'reed-north-rider',
    riderId: 'reed-north-rider-1',
    horseId: 'reed-north-horse',
    horseStart: { x: 8, z: 8.5 },
    riderStart: { x: 8, z: 10.15 },
    facing: Math.PI,
    destinationMeters: { x: 1.5, z: -9.5 },
  },
] as const;

const BOUNDS = { minX: -11, maxX: 11, minZ: -13, maxZ: 13 };

/** A single shifting ford whose bed requires the mounted wading capability. */
export function createMountedPassageScenario(
  control: MountedPassageCase = 'south-first',
): Scenario {
  const base = createMountedScenario();
  const [rider, sentry] = base.entities;
  const depth = control === 'deep' ? 0.96 : 0.82;
  const shallow = (x: number, z: number) => z < -5 || z >= 3 || Math.abs(x - (z + 1)) <= 2;
  const terrain = sampleTerrain(
    BOUNDS,
    22,
    26,
    (x, z) => {
      if (![z - 1, z].some((row) => [x - 1, x].some((col) => shallow(col, row)))) return -1.6;
      return -Math.max(0, depth - Math.max(0, Math.abs(z) - 1) * 0.24);
    },
    (_x, z) =>
      Math.abs(z) <= 5 ? { surface: 'stone', waterSurfaceMeters: 0 } : { surface: 'grass' },
  );
  return applyTerrain(
    {
      ...base,
      scenarioId: `mounted-passage-${control}`,
      rulesetId: TERRAIN_GATES_V10_RULESET_ID,
      seed: 130_829,
      arenaBoundsMeters: BOUNDS,
      terrain,
      entities: [
        ...MOUNTED_PASSAGE_RIDERS.map(({ riderId, riderStart, facing }) => ({
          ...structuredClone(rider),
          entityId: riderId,
          positionMeters: { ...riderStart, y: 0 },
          facingRadians: facing,
        })),
        { ...sentry, positionMeters: { x: -9.5, z: 10.8, y: 0 } },
      ],
      groups: [
        ...MOUNTED_PASSAGE_RIDERS.map(({ groupId, riderId }) => ({
          groupId,
          factionId: 'reed',
          memberIds: [riderId],
        })),
        base.groups.find(({ factionId }) => factionId === 'hill')!,
      ],
      animals: MOUNTED_PASSAGE_RIDERS.map(({ horseId, horseStart, facing }) => ({
        entityId: horseId,
        profileId: 'horse-v1',
        positionMeters: { ...horseStart, y: 0 },
        facingRadians: facing,
      })),
      fire: {
        patches: [
          {
            patchId: 'mounted-ford-bank-grass',
            materialId: 'grass',
            positionMeters: { x: -9.5, z: -10.5 },
            radiusMeters: 0.5,
            initialFuelFraction: 0.2,
            initialMoistureFraction: 0.08,
          },
        ],
      },
      obstacles: [],
    },
    terrain,
  );
}

/** The authored mounted passage with singleton mounted waypoint editing. */
export function createMountedPassageWaypointsScenario(control?: MountedPassageCase): Scenario {
  return { ...createMountedPassageScenario(control), rulesetId: TERRAIN_GATES_V11_RULESET_ID };
}
