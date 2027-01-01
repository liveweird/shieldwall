import type {
  ArenaObstacle,
  FirePatchDefinition,
  Scenario,
  Terrain,
  VehicleProfileId,
} from '../../contracts/src/index.js';
import { createMountedScenario, MOUNTED_RIDER_ID } from './mountedScenario.js';
import { DRAFT_TRANSPORT_RULESET_ID } from './rulesets.js';
import { vehicleProfile } from './vehicleProfiles.js';

export const DRAFT_LAYOUTS = ['lane', 'grade', 'gate', 'fire'] as const;
export type DraftLayout = (typeof DRAFT_LAYOUTS)[number];

export const DRAFT_GROUP_ID = 'reed-draft';
export const DRAFT_DRIVER_ID = 'reed-driver-1';
export const DRAFT_HORSE_ID = 'draft-horse-1';
export const DRAFT_VEHICLE_ID = 'draft-vehicle-1';
export const DRAFT_TARGET = { x: 0, z: -10 } as const;

const BOUNDS = { minX: -18, maxX: 18, minZ: -16, maxZ: 16 } as const;
const CELLS_X = 18;
const CELLS_Z = 16;
const HORSE_START_Z = 9;
const GATE_HALF_WIDTH_METERS = 1.38;

function draftTerrain(layout: DraftLayout): Terrain {
  return {
    cellsX: CELLS_X,
    cellsZ: CELLS_Z,
    heightsMeters: Array.from({ length: (CELLS_X + 1) * (CELLS_Z + 1) }, (_, index) => {
      const z = BOUNDS.minZ + 2 * Math.floor(index / (CELLS_X + 1));
      return groundHeight(layout, z);
    }),
    cells: Array.from({ length: CELLS_X * CELLS_Z }, (_, index) => {
      const z = BOUNDS.minZ + 2 * Math.floor(index / CELLS_X) + 1;
      return { surface: layout === 'grade' && z < 4 ? 'mud' : 'earth' };
    }),
  };
}

function groundHeight(layout: DraftLayout, z: number): number {
  return layout === 'grade' ? Math.min(16, Math.max(0, 4 - z)) * 0.19 : 0;
}

function gateObstacles(): ArenaObstacle[] {
  return [
    { minX: BOUNDS.minX, maxX: -GATE_HALF_WIDTH_METERS },
    { minX: GATE_HALF_WIDTH_METERS, maxX: BOUNDS.maxX },
  ].map(({ minX, maxX }, index) => ({
    obstacleId: `draft-gate-${index + 1}`,
    boundsMeters: { minX, maxX, minZ: -0.5, maxZ: 0.5 },
    heightMeters: 1.5,
  }));
}

/** Match the team, starting poses and destination across authored draft trials. */
export function createDraftScenario(
  profileId: VehicleProfileId = 'cart-v1',
  loaded = true,
  layout: DraftLayout = 'lane',
): Scenario {
  const source = createMountedScenario();
  const vehicleZ = HORSE_START_Z + vehicleProfile(profileId).body.hitchOffsetMeters;
  // Leave foot clearance beside the wider parked carriage while keeping the hitch in reach.
  const driverPosition = { x: profileId === 'carriage-v1' ? 2.1 : 1.7, y: 0, z: 10.4 };
  const observerPosition = { x: 9, y: groundHeight(layout, -10), z: -10 };
  const entities = source.entities.map<Scenario['entities'][number]>((entity) =>
    entity.entityId === MOUNTED_RIDER_ID
      ? {
          ...entity,
          entityId: DRAFT_DRIVER_ID,
          positionMeters: driverPosition,
          facingRadians: Math.PI * 1.25,
          capabilities: ['group-movement', 'drive-vehicle', 'mount-horse'],
        }
      : { ...entity, positionMeters: observerPosition, facingRadians: Math.PI * 1.85 },
  );
  const groups = source.groups.map((group) =>
    group.factionId === 'reed'
      ? { ...group, groupId: DRAFT_GROUP_ID, memberIds: [DRAFT_DRIVER_ID] }
      : group,
  );
  if (layout === 'fire') {
    const sentryId = 'reed-draft-yard-sentry';
    entities.push({
      ...structuredClone(source.entities[0]),
      entityId: sentryId,
      capabilities: ['group-movement'],
      positionMeters: { x: 12, y: 0, z: 8 },
    });
    groups.push({
      factionId: 'reed',
      groupId: 'reed-draft-sentry',
      memberIds: [sentryId],
      initialOrder: { kind: 'hold' },
    });
  }
  const patch: FirePatchDefinition = {
    patchId: 'draft-yard-fire',
    positionMeters: layout === 'fire' ? { x: 0, z: vehicleZ + 1.05 } : { x: -14, z: -12 },
    radiusMeters: 1.4,
    materialId: 'timber',
    initialFuelFraction: 1,
    initialMoistureFraction: 0.03,
    ignitionTick: layout === 'fire' ? 100 : 1_798,
  };

  return {
    ...source,
    scenarioId: `draft-${profileId}-${loaded ? 'loaded' : 'empty'}-${layout}`,
    rulesetId: DRAFT_TRANSPORT_RULESET_ID,
    seed: 77_261,
    arenaBoundsMeters: BOUNDS,
    terrain: draftTerrain(layout),
    obstacles: layout === 'gate' ? gateObstacles() : [],
    fire: { patches: [patch] },
    entities,
    groups,
    animals: [
      {
        entityId: DRAFT_HORSE_ID,
        profileId: 'horse-v1',
        positionMeters: { x: 0, y: 0, z: HORSE_START_Z },
        facingRadians: Math.PI,
      },
    ],
    vehicles: [
      {
        vehicleId: DRAFT_VEHICLE_ID,
        factionId: 'reed',
        profileId,
        positionMeters: { x: 0, y: 0, z: vehicleZ },
        facingRadians: Math.PI,
        cargoMassKilograms: loaded ? (profileId === 'cart-v1' ? 120 : 180) : 0,
      },
    ],
  };
}
