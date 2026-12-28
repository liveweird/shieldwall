import {
  TICK_HZ,
  type ArenaObstacle,
  type GroundPointMeters,
  type Scenario,
} from '../../contracts/src/index.js';
import { FRANKISH_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const FRANKISH_ESTATE_SCENARIO_ID = 'frankish-estate';
export const FRANKISH_WALL_DESTINATION: GroundPointMeters = { x: -6, z: 3 };
export const FRANKISH_RESERVE_DESTINATION: GroundPointMeters = { x: 19, z: -6 };
export const FRANKISH_FLANK_DESTINATION: GroundPointMeters = { x: 17.5, z: -11 };

const BOUNDS = { minX: -22, maxX: 22, minZ: -24, maxZ: 24 };
const FACTIONS = ['reed', 'hill'];
const OBSTACLES: ArenaObstacle[] = [
  {
    obstacleId: 'estate-hall',
    boundsMeters: { minX: 0.5, maxX: 8.5, minZ: -5, maxZ: 4.5 },
    heightMeters: 4.4,
  },
  {
    obstacleId: 'estate-barn',
    boundsMeters: { minX: 9.8, maxX: 15, minZ: -2.5, maxZ: 7.5 },
    heightMeters: 4.1,
  },
  {
    obstacleId: 'estate-storehouse',
    boundsMeters: { minX: -17, maxX: -11.5, minZ: -9.5, maxZ: -4.5 },
    heightMeters: 3.2,
  },
];

function estateTerrain() {
  return sampleTerrain(
    BOUNDS,
    22,
    24,
    (x, z) => Math.max(0, 1 - Math.abs(x + 21) / 4) * Math.max(0, 1 - Math.abs(z + 9) / 12) * 0.9,
    (x, z) => {
      const westTrack = x >= -8.5 && x <= -3.5;
      const eastTrack = x >= 16 && z >= -12 && z <= 18;
      const courtyard = x >= -3.5 && x <= 10 && Math.abs(z) <= 8;
      if (westTrack || eastTrack || courtyard) return { surface: 'earth' };
      if (x < -10 && z >= 5 && z <= 15) return { surface: 'grass', vegetation: 'scrub' };
      return { surface: 'grass' };
    },
  );
}

/** An original two-retinue skirmish around the exterior of a Carolingian farmstead. */
export function createFrankishEstateScenario(seed = 84_001): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  for (const factionId of FACTIONS) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? Math.PI : 0;
    const lines = [
      { label: 'wall', x: -6, z: reed ? 19 : -16 },
      { label: 'reserve', x: reed ? 17.8 : 10.5, z: reed ? 17 : -17 },
    ];
    for (const { label, x, z } of lines) {
      const groupId = `${factionId}-${label}`;
      const memberIds = Array.from({ length: 6 }, (_, index) => `${groupId}-${index + 1}`);
      for (const [index, entityId] of memberIds.entries()) {
        const leader = index === 2;
        entities.push({
          entityId,
          factionId,
          speciesId: 'human',
          capabilities: ['group-movement'],
          positionMeters: { x: x + index - 2.5, y: 0, z },
          facingRadians,
          equipment: {
            weaponProfileId: leader ? 'frankish-sword-v1' : 'frankish-spear-v1',
            shieldProfileId: 'frankish-round-shield-v1',
          },
          condition: {
            stamina: 1,
            morale: 0.87,
            wounds: [],
            bloodLossFraction: 0,
            incapacitated: false,
          },
          leadershipExpertise: leader ? 0.8 : 0,
          ...(leader ? { leadershipRoleId: 'frankish-retinue-leader' } : {}),
        });
      }
      groups.push({
        groupId,
        factionId,
        memberIds,
        initialFormation: { filesPerRank: 6, facingRadians },
      });
    }
  }
  return applyTerrain(
    {
      schemaVersion: 1,
      rulesetId: FRANKISH_RULESET_ID,
      scenarioId: FRANKISH_ESTATE_SCENARIO_ID,
      seed,
      tickHz: TICK_HZ,
      arenaBoundsMeters: BOUNDS,
      factionIds: [...FACTIONS],
      contactPolicy: 'line-of-sight',
      environment: createWeatherDefinition('daylight'),
      obstacles: structuredClone(OBSTACLES),
      entities,
      groups,
      skirmish: {
        aiFactionIds: ['hill'],
        timeLimitTicks: 4_800,
        breakGraceTicks: 450,
        breakSteadyFraction: 0.25,
      },
    },
    estateTerrain(),
  );
}
