import type { Scenario } from '../../contracts/src/index.js';
import { createFerryCargoScenario } from './ferryCargoScenario.js';
import { FERRY_ID, FERRY_LANDING_GUARD_ID } from './ferryScenario.js';
import { FERRY_RESCUE_RULESET_ID } from './rulesets.js';

export const FERRY_RESCUE_LAYOUTS = ['disabled', 'intact', 'occupied'] as const;
export type FerryRescueLayout = (typeof FERRY_RESCUE_LAYOUTS)[number];

export const FERRY_RELIEF_ID = 'reed-relief-ferry';
export const FERRY_RELIEF_GROUP_ID = 'reed-relief-operator';
export const FERRY_RELIEF_STAGE = { x: 4.5, z: 8 } as const;
export const FERRY_RELIEF_INLAND = { x: 4.5, z: 12 } as const;
export const FERRY_RELIEF_GUARD_BLOCK = { x: 4, z: 8 } as const;
export const FERRY_RELIEF_GUARD_CLEAR = { x: 9, z: 11 } as const;

/** Two independent berths serve the same deep channel and the fixed rescue station. */
export function createFerryRescueScenario(layout: FerryRescueLayout = 'disabled'): Scenario {
  const source = createFerryCargoScenario();
  const operator = {
    ...structuredClone(source.entities[0]),
    entityId: 'reed-relief-operator-1',
    positionMeters: { x: 4.5, y: 0.25, z: 12.5 },
  };
  const guard = {
    ...structuredClone(source.entities[0]),
    entityId: 'reed-relief-guard-1',
    positionMeters: { ...FERRY_RELIEF_GUARD_CLEAR, y: 0.25 },
  };
  const transport = source.waterTransport!;
  const reliefLandings = transport.landings.map((landing) => ({
    ...landing,
    landingId: `relief-${landing.landingId}`,
    berthPositionMeters: { ...landing.berthPositionMeters, x: 3.5 },
    shoreSlotsMeters: [4, 5].map((x) => ({ ...landing.shoreSlotsMeters[0], x })),
  }));
  const cargo = source.ferryCargo!;
  return {
    ...source,
    scenarioId: `midchannel-rescue-${layout}`,
    rulesetId: FERRY_RESCUE_RULESET_ID,
    seed: 92_005,
    entities: [...source.entities, operator, ...(layout === 'occupied' ? [guard] : [])],
    groups: [
      ...source.groups,
      { factionId: 'reed', groupId: FERRY_RELIEF_GROUP_ID, memberIds: [operator.entityId] },
      ...(layout === 'occupied'
        ? [{ factionId: 'reed', groupId: FERRY_LANDING_GUARD_ID, memberIds: [guard.entityId] }]
        : []),
    ],
    waterTransport: {
      landings: [...transport.landings, ...reliefLandings],
      corridors: [
        ...transport.corridors,
        {
          corridorId: 'relief-channel',
          landingIds: reliefLandings.map(({ landingId }) => landingId),
        },
      ],
      vessels: [
        ...transport.vessels,
        {
          vesselId: FERRY_RELIEF_ID,
          factionId: 'reed',
          profileId: 'shuttle-ferry-v1',
          corridorId: 'relief-channel',
          landingId: reliefLandings[0].landingId,
        },
      ],
      rescue: {
        disabledVesselId: FERRY_ID,
        reliefVesselId: FERRY_RELIEF_ID,
        stationMeters: { x: 0, y: 0, z: 0 },
        reliefPositionMeters: { x: 3.5, y: 0, z: 0 },
        facingRadians: Math.PI,
        ...(layout === 'intact' ? {} : { lossTick: 0 }),
      },
    },
    ferryCargo: {
      ...cargo,
      shoreSlots: [
        ...cargo.shoreSlots,
        ...reliefLandings.map(({ landingId, shoreSlotsMeters: [slot] }) => ({
          landingId,
          positionMeters: { ...slot, x: 6.5 },
        })),
      ],
    },
  };
}
