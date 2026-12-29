import { TICK_HZ, type LivingEntity, type Scenario } from '../../contracts/src/index.js';
import { INFANTRY_CHARGE_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const INFANTRY_CHARGE_LAYOUTS = [
  'walk-in',
  'rested',
  'fatigued',
  'blocked',
  'interrupted',
  'prepared',
  'mud',
  'screen',
] as const;
export type InfantryChargeLayout = (typeof INFANTRY_CHARGE_LAYOUTS)[number];
export const INFANTRY_CHARGER_ID = 'reed-charge-warrior';
export const INFANTRY_CHARGE_GROUP_ID = 'reed-charge-line';
export const INFANTRY_CHARGE_TARGET_ID = 'hill-charge-warrior';
export const INFANTRY_CHARGE_DESTINATION = { x: 0, z: -0.75 };

const BOUNDS = { minX: -11, maxX: 11, minZ: -14, maxZ: 14 };

function warrior(
  entityId: string,
  factionId: string,
  z: number,
  facingRadians: number,
  stamina = 1,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    positionMeters: { x: 0, y: 0, z },
    facingRadians,
    capabilities: ['group-movement'],
    leadershipExpertise: 0.75,
    equipment: { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
    condition: { stamina, wounds: [], morale: 1, bloodLossFraction: 0, incapacitated: false },
  };
}

export function createInfantryChargeScenario(layout: InfantryChargeLayout = 'rested'): Scenario {
  const prepared = layout === 'prepared';
  const defenderFacing = prepared ? Math.PI : 0;
  const terrain = sampleTerrain(
    BOUNDS,
    22,
    28,
    () => 0,
    (x, z) => ({
      surface: layout === 'mud' && Math.abs(x) < 3 && z < 0 && z > -7 ? 'mud' : 'grass',
    }),
  );
  const charger = warrior(INFANTRY_CHARGER_ID, 'reed', -5.35, 0, layout === 'fatigued' ? 0.44 : 1);
  const target = warrior(
    INFANTRY_CHARGE_TARGET_ID,
    'hill',
    layout === 'screen' ? 0.4 : 0,
    defenderFacing,
  );
  const marker = warrior('reed-charge-marker', 'reed', -2.6, 0);
  return applyTerrain(
    {
      schemaVersion: 1,
      scenarioId: `infantry-charge-${layout}`,
      rulesetId: INFANTRY_CHARGE_RULESET_ID,
      seed: 136_019,
      tickHz: TICK_HZ,
      arenaBoundsMeters: BOUNDS,
      factionIds: ['reed', 'hill'],
      entities: [charger, target, ...(layout === 'blocked' ? [marker] : [])],
      groups: [
        { groupId: INFANTRY_CHARGE_GROUP_ID, factionId: 'reed', memberIds: [charger.entityId] },
        {
          groupId: 'hill-charge-line',
          factionId: 'hill',
          memberIds: [target.entityId],
          initialFormation: {
            filesPerRank: 1,
            facingRadians: defenderFacing,
            ...(prepared ? { stance: 'shieldwall' } : {}),
          },
        },
        ...(layout === 'blocked'
          ? [{ groupId: 'reed-lane-marker', factionId: 'reed', memberIds: [marker.entityId] }]
          : []),
      ],
      obstacles:
        layout === 'screen'
          ? [
              {
                obstacleId: 'charge-lane-screen',
                boundsMeters: { minX: -1.5, maxX: 1.5, minZ: -0.19, maxZ: -0.09 },
                heightMeters: 1.37,
              },
            ]
          : [],
      terrain,
      contactPolicy: 'line-of-sight',
      skirmish: {
        aiFactionIds: [],
        timeLimitTicks: 540,
        breakGraceTicks: 150,
        breakSteadyFraction: 0.3,
      },
    },
    terrain,
  );
}
