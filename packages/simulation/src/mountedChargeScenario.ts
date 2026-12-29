import type { Scenario } from '../../contracts/src/index.js';
import { createMountedScenario, MOUNTED_RIDER_ID } from './mountedScenario.js';
import { MOUNTED_CHARGE_RULESET_ID } from './rulesets.js';

export const MOUNTED_CHARGE_LAYOUTS = ['open', 'short', 'shield', 'blocked'] as const;
export type MountedChargeLayout = (typeof MOUNTED_CHARGE_LAYOUTS)[number];
export const MOUNTED_CHARGE_LOADS = ['standard', 'ballast', 'strained'] as const;
export type MountedChargeLoad = (typeof MOUNTED_CHARGE_LOADS)[number];

export function mountedChargeDestination(layout: MountedChargeLayout) {
  return { x: 0, z: layout === 'short' ? 0.5 : -13 };
}

export function createMountedChargeScenario(
  layout: MountedChargeLayout = 'open',
  load: MountedChargeLoad = 'standard',
): Scenario {
  const scenario = createMountedScenario();
  const rider = scenario.entities.find(({ entityId }) => entityId === MOUNTED_RIDER_ID)!;
  const target = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  target.positionMeters.z = layout === 'short' ? 4.7 : -8;
  target.facingRadians = layout === 'shield' ? 0 : Math.PI;
  if (load === 'strained') {
    rider.condition!.stamina = 0.66;
    rider.condition!.wounds = [
      { woundId: 'charge-arm-strain', region: 'right-arm', kind: 'blunt', severity: 0.28 },
    ];
  }
  if (layout === 'blocked')
    scenario.obstacles = [
      {
        obstacleId: 'charge-trial-cross-barrier',
        boundsMeters: {
          minX: scenario.arenaBoundsMeters.minX,
          maxX: scenario.arenaBoundsMeters.maxX,
          minZ: -0.5,
          maxZ: 0.5,
        },
        heightMeters: 2,
      },
    ];
  return {
    ...scenario,
    scenarioId: `mounted-charge-${layout}-${load}`,
    rulesetId: MOUNTED_CHARGE_RULESET_ID,
    seed: 136_962,
    ...(load === 'ballast'
      ? {
          mountedChargeLoads: [{ riderEntityId: rider.entityId, extraLoadKilograms: 38 }],
        }
      : {}),
  };
}
