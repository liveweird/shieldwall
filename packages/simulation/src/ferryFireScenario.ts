import type { Scenario } from '../../contracts/src/index.js';
import { createFerryCargoScenario } from './ferryCargoScenario.js';
import { FERRY_LANDING_GUARD_ID, type FerryLayout } from './ferryScenario.js';
import { FERRY_FIRE_RULESET_ID } from './rulesets.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const FERRY_FIRE_IGNITION_TICK = 600;
export const FERRY_FIRE_GUARD_BLOCK = { x: -1.5, z: 8 } as const;
export const FERRY_FIRE_GUARD_CLEAR = { x: -6, z: 11 } as const;
export const FERRY_FIRE_CREW_INLAND = { x: 0, z: 12 } as const;

/** A damaged ferry stays moored while the crew loads cargo and a fire reaches the hull. */
export function createFerryFireScenario(layout: FerryLayout = 'clear'): Scenario {
  const source = createFerryCargoScenario();
  const crewTemplate = source.entities[0];
  const environment = createWeatherDefinition('daylight');
  environment.keyframes[0].forcing.windMetersPerSecond = { x: 1.8, z: 0 };
  const guard = {
    ...structuredClone(crewTemplate),
    entityId: 'reed-quay-guard-1',
    positionMeters: { ...FERRY_FIRE_GUARD_CLEAR, y: 0.25 },
    facingRadians: Math.PI / 2,
  };
  const watch = {
    ...structuredClone(crewTemplate),
    entityId: 'reed-quay-watch-1',
    positionMeters: { x: 11, y: 0.25, z: 13 },
    facingRadians: (5 * Math.PI) / 4,
  };
  const transport = source.waterTransport!;
  return {
    ...source,
    scenarioId: layout === 'occupied' ? 'quay-fire-occupied' : 'quay-fire-evacuation',
    rulesetId: FERRY_FIRE_RULESET_ID,
    seed: 92_004,
    entities: [...source.entities, watch, ...(layout === 'occupied' ? [guard] : [])],
    groups: [
      ...source.groups,
      { factionId: 'reed', groupId: 'reed-quay-watch', memberIds: [watch.entityId] },
      ...(layout === 'occupied'
        ? [{ factionId: 'reed', groupId: FERRY_LANDING_GUARD_ID, memberIds: [guard.entityId] }]
        : []),
    ],
    environment,
    fire: {
      patches: [
        {
          patchId: 'quay-timber',
          positionMeters: { x: 6.2, z: 7.25 },
          radiusMeters: 1.65,
          materialId: 'timber',
          initialFuelFraction: 0.94,
          initialMoistureFraction: 0.08,
          ignitionTick: FERRY_FIRE_IGNITION_TICK,
        },
      ],
    },
    waterTransport: {
      ...transport,
      vessels: [{ ...transport.vessels[0], moored: true, initialIntegrityFraction: 0.045 }],
    },
  };
}
