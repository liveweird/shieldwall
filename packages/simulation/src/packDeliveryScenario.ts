import type { Scenario, Terrain } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { PACK_DELIVERY_RULESET_ID } from './rulesets.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const PACK_DELIVERY_LAYOUTS = ['narrow', 'wide', 'occupied'] as const;
export type PackDeliveryLayout = (typeof PACK_DELIVERY_LAYOUTS)[number];

export const PACK_DELIVERY_CAMEL_ID = 'cairo-water-camel';
export const PACK_DELIVERY_HANDLER_ID = 'cairo-water-handler';
export const PACK_DELIVERY_CARGO_ID = 'cairo-water-pair';
export const PACK_DELIVERY_OBSERVER_GROUP_ID = 'reed-water-watch';
export const PACK_DELIVERY_GUARD_GROUP_ID = 'reed-water-yard-guard';
export const PACK_DELIVERY_GUARD_CLEAR = { x: 8, z: 10 } as const;
export const PACK_DELIVERY_RECEIVING_POINT = { x: 2.5, z: 9.5 } as const;
export const PACK_DELIVERY_SIDE_MASS_KG = 40;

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

/** A scripted Fatimid-Cairo water delivery. Player control remains with the observers. */
export function createPackDeliveryScenario(layout: PackDeliveryLayout = 'narrow'): Scenario {
  const source = createPerceptionScenario();
  const reedTemplate = source.entities.find(({ factionId }) => factionId === 'reed')!;
  const hillTemplate = source.entities.find(({ factionId }) => factionId === 'hill')!;
  const openingMeters = layout === 'narrow' ? 3.8 : 4.4;
  const halfOpening = openingMeters / 2;
  const observer = {
    ...structuredClone(reedTemplate),
    entityId: 'reed-water-observer',
    positionMeters: { x: -14, y: 0, z: 0 },
    facingRadians: Math.PI / 2,
  };
  const handler = {
    ...structuredClone(reedTemplate),
    entityId: PACK_DELIVERY_HANDLER_ID,
    positionMeters: { x: 0, y: 0, z: -12.1 },
    facingRadians: 0,
  };
  const distantObserver = {
    ...structuredClone(hillTemplate),
    entityId: 'hill-water-observer',
    positionMeters: { x: 13, y: 0, z: 12 },
    facingRadians: Math.PI,
  };
  const guard = {
    ...structuredClone(reedTemplate),
    entityId: 'reed-water-yard-guard',
    positionMeters: { x: 2.5, y: 0, z: 9.5 },
    facingRadians: Math.PI,
  };
  const occupied = layout === 'occupied';

  return {
    ...source,
    rulesetId: PACK_DELIVERY_RULESET_ID,
    scenarioId: `nile-water-delivery-${layout}`,
    seed: 104_739,
    arenaBoundsMeters: BOUNDS,
    terrain: yardTerrain(),
    environment: createWeatherDefinition('daylight'),
    fire: {
      patches: [
        {
          patchId: 'water-yard-hearth',
          positionMeters: { x: 14, z: -13 },
          radiusMeters: 0.6,
          materialId: 'timber',
          initialFuelFraction: 0.12,
          initialMoistureFraction: 0.7,
        },
      ],
    },
    obstacles: [
      {
        obstacleId: 'water-yard-west-wall',
        boundsMeters: { minX: -8, maxX: -halfOpening, minZ: -0.5, maxZ: 0.5 },
        heightMeters: 2.8,
      },
      {
        obstacleId: 'water-yard-east-wall',
        boundsMeters: { minX: halfOpening, maxX: 8, minZ: -0.5, maxZ: 0.5 },
        heightMeters: 2.8,
      },
    ],
    entities: [observer, handler, ...(occupied ? [guard] : []), distantObserver],
    groups: [
      {
        factionId: 'reed',
        groupId: PACK_DELIVERY_OBSERVER_GROUP_ID,
        memberIds: [observer.entityId],
      },
      {
        factionId: 'reed',
        groupId: 'reed-water-handler',
        memberIds: [handler.entityId],
      },
      ...(occupied
        ? [
            {
              factionId: 'reed',
              groupId: PACK_DELIVERY_GUARD_GROUP_ID,
              memberIds: [guard.entityId],
            },
          ]
        : []),
      {
        factionId: 'hill',
        groupId: 'hill-water-watch',
        memberIds: [distantObserver.entityId],
      },
    ],
    skirmish: { ...source.skirmish!, aiFactionIds: [], timeLimitTicks: 1_800 },
    animals: [
      {
        entityId: PACK_DELIVERY_CAMEL_ID,
        profileId: 'dromedary-v1',
        positionMeters: { x: 0, y: 0, z: -9.5 },
        facingRadians: 0,
        roamGait: 'walk',
      },
    ],
    packDelivery: {
      camelId: PACK_DELIVERY_CAMEL_ID,
      handlerId: PACK_DELIVERY_HANDLER_ID,
      cargoId: PACK_DELIVERY_CARGO_ID,
      leftMassKg: PACK_DELIVERY_SIDE_MASS_KG,
      rightMassKg: PACK_DELIVERY_SIDE_MASS_KG,
      source: {
        camelPositionMeters: { x: 0, z: -9.5 },
        handlerPositionMeters: { x: 0, z: -12.1 },
        packPositionMeters: { x: 2.5, z: -9.5 },
        facingRadians: 0,
      },
      destination: {
        camelPositionMeters: { x: 0, z: 9.5 },
        handlerPositionMeters: { x: 0, z: 6.9 },
        packPositionMeters: { ...PACK_DELIVERY_RECEIVING_POINT },
        facingRadians: 0,
      },
      routeMeters:
        layout === 'narrow'
          ? [
              { x: -10, z: -3 },
              { x: -10, z: 3 },
              { x: 0, z: 4.7 },
            ]
          : [],
    },
  };
}
