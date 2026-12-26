import {
  TICK_HZ,
  type EquipmentLoadout,
  type LivingEntity,
  type Scenario,
  type TerrainCell,
} from '../../contracts/src/index.js';
import { COVER_ROUTING_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const COVER_ROUTE_ARCHER_STATES = ['visible', 'hidden', 'absent'] as const;
export type CoverRouteArcherState = (typeof COVER_ROUTE_ARCHER_STATES)[number];

export const COVER_ROUTE_BUILDING_ID = 'cover-route-building';

const DEFAULT_SEED = 130_205;
const BOUNDS = { minX: -24, maxX: 24, minZ: -24, maxZ: 24 } as const;

const SPEAR_LOADOUT: EquipmentLoadout = {
  weaponProfileId: 'norse-spear',
  shieldProfileId: 'norse-round-shield',
};

const BOW_LOADOUT: EquipmentLoadout = {
  weaponProfileId: 'norse-sword',
  shieldProfileId: 'norse-round-shield',
  ranged: {
    bowProfileId: 'norse-yew-bow',
    arrowProfileId: 'norse-iron-arrow',
    quiverProfileId: 'norse-quiver',
  },
};

function terrainHeight(x: number, z: number): number {
  const northernShelf = 4 * Math.min(1, Math.max(0, (z - 4) / 10));
  const rollingGround = 0.22 + 0.1 * Math.sin((x + 3) * 0.28) * Math.cos((z - 1) * 0.22);
  return northernShelf + rollingGround;
}

function terrainCell(x: number, z: number): TerrainCell {
  if (z > 7 && Math.abs(x) < 7) return { surface: 'earth' };
  if (x < -9 && z > -5 && z < 11) return { surface: 'grass', vegetation: 'scrub' };
  return { surface: 'grass' };
}

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
  equipment: EquipmentLoadout,
  leader: boolean,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: structuredClone(equipment),
    condition: {
      stamina: 1,
      morale: 0.88,
      wounds: [],
      bloodLossFraction: 0,
      incapacitated: false,
    },
    leadershipExpertise: leader ? 0.8 : 0,
    ...(leader ? { leadershipRoleId: 'norse-retinue-leader' } : {}),
    ...(equipment.ranged ? { ammunition: { arrowsRemaining: 18 } } : {}),
  };
}

/** A matched route-choice trial with a short exposed lane and a longer covered lane. */
export function createCoverRouteScenario(
  archers: CoverRouteArcherState = 'visible',
  seed: number = DEFAULT_SEED,
): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const hillIds = Array.from({ length: 6 }, (_, index) => `hill-wall-${index + 1}`);
  const reedIds = Array.from({ length: 6 }, (_, index) => `reed-wall-${index + 1}`);

  for (const [index, entityId] of hillIds.entries()) {
    entities.push(
      warrior(entityId, 'hill', (index - 2.5) * 0.75, -17, 0, SPEAR_LOADOUT, index === 2),
    );
  }
  for (const [index, entityId] of reedIds.entries()) {
    entities.push(
      warrior(entityId, 'reed', (index - 2.5) * 0.75, 15, Math.PI, SPEAR_LOADOUT, index === 2),
    );
  }

  groups.push(
    {
      groupId: 'hill-wall',
      factionId: 'hill',
      memberIds: hillIds,
      initialOrder: { kind: 'engage' },
      initialFormation: { filesPerRank: 6, facingRadians: 0, stance: 'shieldwall' },
    },
    {
      groupId: 'reed-wall',
      factionId: 'reed',
      memberIds: reedIds,
      initialOrder: { kind: 'hold' },
      initialFormation: { filesPerRank: 6, facingRadians: Math.PI, stance: 'shieldwall' },
    },
  );

  if (archers !== 'absent') {
    const archerIds = Array.from({ length: 4 }, (_, index) => `reed-reserve-${index + 1}`);
    const hidden = archers === 'hidden';
    for (const [index, entityId] of archerIds.entries()) {
      entities.push(
        warrior(
          entityId,
          'reed',
          (hidden ? 0 : 12) + (index - 1.5),
          hidden ? 6.8 : 18,
          Math.PI,
          BOW_LOADOUT,
          index === 1,
        ),
      );
    }
    groups.push({
      groupId: 'reed-reserve',
      factionId: 'reed',
      memberIds: archerIds,
      initialOrder: { kind: 'shoot' },
      initialFormation: { filesPerRank: 4, facingRadians: Math.PI },
    });
  }

  const terrain = sampleTerrain(BOUNDS, 24, 24, terrainHeight, terrainCell);
  return applyTerrain(
    {
      schemaVersion: 1,
      scenarioId: `cover-route-${archers}`,
      rulesetId: COVER_ROUTING_RULESET_ID,
      seed,
      tickHz: TICK_HZ,
      arenaBoundsMeters: BOUNDS,
      factionIds: ['reed', 'hill'],
      entities,
      groups,
      contactPolicy: 'line-of-sight',
      terrain,
      environment: createWeatherDefinition('daylight'),
      obstacles: [
        {
          obstacleId: COVER_ROUTE_BUILDING_ID,
          boundsMeters: { minX: -5, maxX: 4, minZ: -4, maxZ: 6 },
          heightMeters: 3.1,
        },
      ],
      skirmish: {
        aiFactionIds: ['hill'],
        timeLimitTicks: 2_250,
        breakGraceTicks: 300,
        breakSteadyFraction: 0.25,
      },
    },
    terrain,
  );
}
