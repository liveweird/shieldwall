import { TICK_HZ, type LivingEntity, type Scenario } from '../../contracts/src/index.js';
import { FERRY_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const FERRY_LAYOUTS = ['clear', 'occupied'] as const;
export type FerryLayout = (typeof FERRY_LAYOUTS)[number];

export const FERRY_ID = 'reed-ferry';
export const FERRY_CREW_ID = 'reed-ferry-crew';
export const FERRY_LANDING_GUARD_ID = 'reed-landing-guard';
export const FERRY_SOUTH_LANDING_ID = 'south-landing';
export const FERRY_NORTH_LANDING_ID = 'north-landing';
export const FERRY_STAGE = { x: 0, z: 8 } as const;
export const FERRY_NORTH_INLAND = { x: 0, z: -11 } as const;
export const FERRY_GUARD_CLEAR = { x: 6, z: -11 } as const;

const BOUNDS = { minX: -16, maxX: 16, minZ: -15, maxZ: 15 } as const;
const BANK_HEIGHT = 0.25;

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: BANK_HEIGHT, z },
    facingRadians,
    equipment: { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
    condition: {
      stamina: 1,
      morale: 0.85,
      wounds: [],
      bloodLossFraction: 0,
      incapacitated: false,
    },
    leadershipExpertise: 0,
  };
}

/** A deep channel with no foot route and an optional friendly group filling the north landing. */
export function createFerryScenario(layout: FerryLayout = 'clear'): Scenario {
  const terrain = sampleTerrain(
    BOUNDS,
    32,
    30,
    (_x, z) => (Math.abs(z) <= 6 ? -1.8 : BANK_HEIGHT),
    (x, z) => {
      if (Math.abs(z) < 7) return { surface: 'stone', waterSurfaceMeters: 0 };
      return { surface: Math.abs(x) < 3 && Math.abs(z) < 10 ? 'earth' : 'grass' };
    },
  );
  const shoreSlots = [-1.5, -0.5, 0.5, 1.5];
  const passengers = [-0.85, 0, 0.85].map((x, index) =>
    warrior(`reed-passenger-${index + 1}`, 'reed', x, 12.5, Math.PI),
  );
  const guard =
    layout === 'occupied'
      ? shoreSlots.map((x, index) => warrior(`reed-guard-${index + 1}`, 'reed', x, -8, 0))
      : [];
  const observer = warrior('hill-lookout-1', 'hill', -12, -12, Math.PI / 2);
  return applyTerrain(
    {
      schemaVersion: 1,
      scenarioId: layout === 'occupied' ? 'ferry-occupied-landing' : 'ferry-crossing',
      rulesetId: FERRY_RULESET_ID,
      seed: 92_001,
      tickHz: TICK_HZ,
      arenaBoundsMeters: BOUNDS,
      factionIds: ['reed', 'hill'],
      entities: [...passengers, ...guard, observer],
      groups: [
        { factionId: 'reed', groupId: FERRY_CREW_ID, memberIds: passengers.map((p) => p.entityId) },
        ...(guard.length
          ? [
              {
                factionId: 'reed',
                groupId: FERRY_LANDING_GUARD_ID,
                memberIds: guard.map((member) => member.entityId),
              },
            ]
          : []),
        { factionId: 'hill', groupId: 'hill-lookout', memberIds: [observer.entityId] },
      ],
      contactPolicy: 'line-of-sight',
      skirmish: {
        aiFactionIds: [],
        timeLimitTicks: 7_200,
        breakGraceTicks: 450,
        breakSteadyFraction: 0,
      },
      waterTransport: {
        landings: [
          {
            landingId: FERRY_SOUTH_LANDING_ID,
            berthPositionMeters: { x: 0, y: 0, z: 3 },
            facingRadians: Math.PI,
            shoreSlotsMeters: shoreSlots.map((x) => ({ x, y: BANK_HEIGHT, z: 8 })),
          },
          {
            landingId: FERRY_NORTH_LANDING_ID,
            berthPositionMeters: { x: 0, y: 0, z: -3 },
            facingRadians: 0,
            shoreSlotsMeters: shoreSlots.map((x) => ({ x, y: BANK_HEIGHT, z: -8 })),
          },
        ],
        corridors: [
          {
            corridorId: 'ford-channel',
            landingIds: [FERRY_SOUTH_LANDING_ID, FERRY_NORTH_LANDING_ID],
          },
        ],
        vessels: [
          {
            vesselId: FERRY_ID,
            factionId: 'reed',
            profileId: 'shuttle-ferry-v1',
            corridorId: 'ford-channel',
            landingId: FERRY_SOUTH_LANDING_ID,
          },
        ],
      },
    },
    terrain,
  );
}
