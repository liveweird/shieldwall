import {
  parseSandboxConfiguration,
  TICK_HZ,
  type EnvironmentDefinition,
  type EquipmentLoadout,
  type LivingEntity,
  type SandboxArenaId,
  type SandboxConditions,
  type SandboxConfiguration,
  type Scenario,
} from '../../contracts/src/index.js';
import { getQuiverProfile } from './equipment.js';
import { STRUCTURES_V3_RULESET_ID, WEATHER_V2_RULESET_ID } from './rulesets.js';
import { createStructureScenario } from './structureScenario.js';
import { TerrainModel } from './terrain.js';
import {
  createWeatherDefinition,
  createWeatherFordScenario,
  createWeatherScenario,
} from './weatherScenario.js';

export const SANDBOX_ARENAS = [
  {
    id: 'open-meadow',
    label: 'Open Meadow',
    description: 'Open approaches with muddy ground and scrub along the flanks.',
  },
  {
    id: 'reedwater-ford',
    label: 'Reedwater Ford',
    description: 'A shallow crossing between deeper channels and wooded banks.',
  },
  {
    id: 'timber-gate',
    label: 'Timber Gate',
    description: 'An exposed approach to a combustible gate between two stone walls.',
  },
] as const satisfies readonly { id: SandboxArenaId; label: string; description: string }[];

export const SANDBOX_CONDITIONS = [
  { id: 'daylight', label: 'Daylight' },
  { id: 'passing-front', label: 'Passing front' },
  { id: 'heavy-rain', label: 'Heavy rain' },
  { id: 'fog', label: 'Fog' },
  { id: 'moonlight', label: 'Moonlight' },
] as const satisfies readonly { id: SandboxConditions; label: string }[];

export const DEFAULT_SANDBOX_CONFIGURATION: SandboxConfiguration = {
  schemaVersion: 1,
  name: 'Meadow skirmish',
  arenaId: 'open-meadow',
  conditions: 'daylight',
  seed: 130_193,
  timeLimitSeconds: 120,
  forces: {
    reed: { spearmen: 6, axemen: 2, bowmen: 4, leader: 'retinue-leader' },
    hill: { spearmen: 6, axemen: 2, bowmen: 4, leader: 'retinue-leader' },
  },
};

const ROSTER = [
  {
    id: 'spearmen',
    equipment: { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
  },
  {
    id: 'axemen',
    equipment: { weaponProfileId: 'norse-axe', shieldProfileId: 'norse-round-shield' },
  },
  {
    id: 'bowmen',
    equipment: {
      weaponProfileId: 'norse-sword',
      shieldProfileId: 'norse-round-shield',
      ranged: {
        bowProfileId: 'norse-yew-bow',
        arrowProfileId: 'norse-iron-arrow',
        quiverProfileId: 'norse-quiver',
      },
    },
  },
] as const satisfies readonly {
  id: 'spearmen' | 'axemen' | 'bowmen';
  equipment: EquipmentLoadout;
}[];

const FILE_LIMIT = 10;
const DEPLOYMENT_FRONT_METERS = 14;
const FORMATION_SPACING_METERS = 11;

function buildEnvironment(conditions: SandboxConditions): EnvironmentDefinition {
  if (conditions === 'passing-front') return createWeatherDefinition('front');
  if (conditions === 'moonlight') return createWeatherDefinition('night');
  const environment = createWeatherDefinition('daylight');
  const forcing = environment.keyframes[0].forcing;
  if (conditions === 'heavy-rain') {
    environment.initialWetnessFraction = 0.8;
    forcing.illuminanceLux = 2_500;
    forcing.meteorologicalOpticalRangeMeters = 55;
    forcing.rainMillimetersPerHour = 48;
    forcing.relativeHumidityFraction = 1;
    forcing.windMetersPerSecond = { x: 2.4, z: 0.2 };
  }
  if (conditions === 'fog') {
    environment.initialWetnessFraction = 0.24;
    forcing.illuminanceLux = 3_800;
    forcing.meteorologicalOpticalRangeMeters = 26;
    forcing.relativeHumidityFraction = 0.98;
  }
  return environment;
}

function createArena({ arenaId, conditions }: SandboxConfiguration): Scenario {
  switch (arenaId) {
    case 'open-meadow':
      return createWeatherScenario('daylight');
    case 'reedwater-ford':
      return { ...createWeatherFordScenario('daylight'), rulesetId: WEATHER_V2_RULESET_ID };
    case 'timber-gate':
      return {
        ...createStructureScenario(conditions === 'heavy-rain' ? 'wet' : 'dry'),
        rulesetId: STRUCTURES_V3_RULESET_ID,
      };
  }
}

/** Expand a portable setup into the same validated scenario shape used by built-in drills. */
export function createSandboxScenario(value: unknown): Scenario {
  const config = parseSandboxConfiguration(value);
  const arena = createArena(config);
  const terrain = new TerrainModel(arena.arenaBoundsMeters, arena.terrain!);
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  for (const factionId of ['reed', 'hill'] as const) {
    const force = config.forces[factionId];
    const side = factionId === 'reed' ? 1 : -1;
    const facingRadians = side > 0 ? Math.PI : 0;
    const roster = ROSTER.filter(({ id }) => force[id] > 0);
    for (const [groupIndex, { id, equipment }] of roster.entries()) {
      const count = force[id];
      const groupId = `${factionId}-${id}`;
      const memberIds: string[] = [];
      const filesPerRank = Math.min(FILE_LIMIT, count);
      const centerX = (groupIndex - (roster.length - 1) / 2) * FORMATION_SPACING_METERS;
      for (let index = 0; index < count; index++) {
        const rank = Math.floor(index / filesPerRank);
        const file = index % filesPerRank;
        const filesInRank = Math.min(filesPerRank, count - rank * filesPerRank);
        const point = {
          x: centerX + file - (filesInRank - 1) / 2,
          z: side * (DEPLOYMENT_FRONT_METERS + rank),
        };
        const leader =
          groupIndex === 0 && index === Math.floor((filesPerRank - 1) / 2) ? force.leader : 'none';
        const member: LivingEntity = {
          entityId: `${groupId}-${index + 1}`,
          factionId,
          speciesId: 'human',
          capabilities: ['group-movement'],
          positionMeters: { ...point, y: terrain.sample(point)!.heightMeters },
          facingRadians,
          equipment: structuredClone(equipment),
          condition: {
            stamina: 1,
            morale: 0.9,
            wounds: [],
            bloodLossFraction: 0,
            incapacitated: false,
          },
          leadershipExpertise: leader === 'none' ? 0 : leader === 'hersir' ? 0.9 : 0.75,
          ...(leader !== 'none'
            ? {
                leadershipRoleId: leader === 'hersir' ? 'norse-hersir' : 'norse-retinue-leader',
              }
            : {}),
          ...('ranged' in equipment
            ? {
                ammunition: {
                  arrowsRemaining: getQuiverProfile(equipment.ranged.quiverProfileId)!.capacity,
                },
              }
            : {}),
        };
        memberIds.push(member.entityId);
        entities.push(member);
      }
      groups.push({
        groupId,
        factionId,
        memberIds,
        initialFormation: { filesPerRank, facingRadians },
      });
    }
  }
  return {
    ...arena,
    scenarioId: `sandbox-${config.arenaId}-${config.seed}`,
    seed: config.seed,
    entities,
    groups,
    environment: buildEnvironment(config.conditions),
    skirmish: {
      ...arena.skirmish!,
      aiFactionIds: ['hill'],
      timeLimitTicks: config.timeLimitSeconds * TICK_HZ,
    },
  };
}
