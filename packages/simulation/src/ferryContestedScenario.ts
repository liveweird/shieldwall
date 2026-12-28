import type { LivingEntity, Scenario } from '../../contracts/src/index.js';
import {
  createFerryRescueScenario,
  FERRY_RELIEF_GROUP_ID,
  FERRY_RELIEF_ID,
} from './ferryRescueScenario.js';
import { FERRY_CREW_ID, FERRY_NORTH_LANDING_ID } from './ferryScenario.js';
import { FERRY_CONTESTED_RULESET_ID } from './rulesets.js';

export const FERRY_CONTESTED_LAYOUTS = ['disabled', 'intact'] as const;
export type FerryContestedLayout = (typeof FERRY_CONTESTED_LAYOUTS)[number];
export const FERRY_CONTESTED_RELIEF_STAGE = { x: 4.5, z: -8 } as const;
export const FERRY_CONTESTED_INLAND = { x: 4.5, z: -12 } as const;
export const FERRY_CONTESTED_SHORE_GROUP_ID = 'reed-bank-guard';
export const FERRY_CONTESTED_OPPONENT_GROUP_ID = 'hill-bank-guard';

export function createFerryContestedScenario(
  layout: FerryContestedLayout = 'disabled',
  cpuTransport = false,
): Scenario {
  const source = createFerryRescueScenario(layout);
  const transport = source.waterTransport!;
  const reliefLandingId = `relief-${FERRY_NORTH_LANDING_ID}`;
  const shoreGroup = (
    groupId: string,
    factionId: string,
    x: number,
    facingRadians: number,
    count: number,
  ): LivingEntity[] =>
    Array.from({ length: count }, (_, index) => ({
      ...structuredClone(source.entities[0]),
      entityId: `${groupId}-${index + 1}`,
      factionId,
      positionMeters: { x, y: 0.25, z: -10.5 - index },
      facingRadians,
    }));
  const reed = shoreGroup(FERRY_CONTESTED_SHORE_GROUP_ID, 'reed', -3, (3 * Math.PI) / 2, 3);
  const hill = shoreGroup(FERRY_CONTESTED_OPPONENT_GROUP_ID, 'hill', -12, Math.PI / 2, 4);
  return {
    ...source,
    scenarioId: `ferry-contested-${layout}`,
    rulesetId: FERRY_CONTESTED_RULESET_ID,
    seed: 92_006,
    entities: [
      ...source.entities
        .filter(({ factionId }) => factionId === 'reed')
        .map((entity) =>
          entity.entityId === 'reed-relief-operator-1'
            ? {
                ...entity,
                positionMeters: { x: 4.5, y: 0.25, z: -12.5 },
                facingRadians: 0,
              }
            : entity,
        ),
      ...reed,
      ...hill,
    ],
    groups: [
      ...source.groups.filter(({ factionId }) => factionId === 'reed'),
      {
        groupId: FERRY_CONTESTED_SHORE_GROUP_ID,
        factionId: 'reed',
        memberIds: reed.map(({ entityId }) => entityId),
      },
      {
        groupId: FERRY_CONTESTED_OPPONENT_GROUP_ID,
        factionId: 'hill',
        memberIds: hill.map(({ entityId }) => entityId),
      },
    ],
    skirmish: {
      aiFactionIds: [cpuTransport ? 'reed' : 'hill'],
      timeLimitTicks: 5_400,
      breakGraceTicks: 450,
      breakSteadyFraction: 0,
    },
    waterTransport: {
      ...transport,
      landings: transport.landings.map((landing) =>
        landing.landingId === reliefLandingId ? { ...landing, facingRadians: Math.PI } : landing,
      ),
      vessels: transport.vessels.map((vessel) =>
        vessel.vesselId === FERRY_RELIEF_ID ? { ...vessel, landingId: reliefLandingId } : vessel,
      ),
    },
    ferryContested: { shuttleGroupId: FERRY_CREW_ID, reliefGroupId: FERRY_RELIEF_GROUP_ID },
  };
}
