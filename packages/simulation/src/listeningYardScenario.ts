import { TICK_HZ, type LivingEntity, type Scenario } from '../../contracts/src/index.js';
import { CLASHES_RULESET_ID, FOOTSTEPS_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const LISTENING_YARD_LAYOUTS = ['quiet', 'rain'] as const;
export type ListeningYardLayout = (typeof LISTENING_YARD_LAYOUTS)[number];
export const LISTENING_SCOUT_GROUP_ID = 'reed-listener';
export const LISTENING_SCOUT_ID = 'reed-listener-1';
export const LISTENING_PATROL_GROUP_ID = 'hill-patrol';
export const LISTENING_CLASH_ARCHER_GROUP_ID = 'reed-archer';
export const LISTENING_CLASH_SPEARMAN_GROUP_ID = 'hill-spearman';
export const LISTENING_NEAR_SCREEN = { x: 0, z: 2 };
export const CPU_LISTENING_POST_TERMINAL_TICK = 90;

const BOUNDS = { minX: -14, maxX: 14, minZ: -12, maxZ: 12 };

function infantry(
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
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
    condition: {
      stamina: 1,
      morale: 0.9,
      wounds: [],
      bloodLossFraction: 0,
      incapacitated: false,
    },
    leadershipExpertise: 0,
  };
}

export function createListeningYardScenario(layout: ListeningYardLayout = 'quiet'): Scenario {
  const environment = createWeatherDefinition('daylight');
  if (layout === 'rain') environment.keyframes[0].forcing.rainMillimetersPerHour = 32;
  const patrol = Array.from({ length: 3 }, (_, index) =>
    infantry(`${LISTENING_PATROL_GROUP_ID}-${index + 1}`, 'hill', -4, -7 + index, Math.PI / 2),
  );
  return {
    schemaVersion: 1,
    rulesetId: FOOTSTEPS_RULESET_ID,
    scenarioId: `listening-yard-${layout}`,
    seed: 56_501,
    tickHz: TICK_HZ,
    arenaBoundsMeters: BOUNDS,
    terrain: sampleTerrain(
      BOUNDS,
      14,
      12,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
    environment,
    contactPolicy: 'line-of-sight',
    factionIds: ['reed', 'hill'],
    entities: [infantry(LISTENING_SCOUT_ID, 'reed', 0, 5, Math.PI), ...patrol],
    groups: [
      { groupId: LISTENING_SCOUT_GROUP_ID, factionId: 'reed', memberIds: [LISTENING_SCOUT_ID] },
      {
        groupId: LISTENING_PATROL_GROUP_ID,
        factionId: 'hill',
        memberIds: patrol.map(({ entityId }) => entityId),
        initialFormation: { filesPerRank: 3, facingRadians: Math.PI / 2 },
      },
    ],
    obstacles: [
      {
        obstacleId: 'listening-storehouse',
        boundsMeters: { minX: -6, maxX: 6, minZ: -0.75, maxZ: 0.75 },
        heightMeters: 3,
      },
    ],
    listeningPatrol: { groupId: LISTENING_PATROL_GROUP_ID, destinationMeters: { x: 4, z: -6 } },
    skirmish: {
      aiFactionIds: [],
      timeLimitTicks: 1_800,
      breakGraceTicks: 450,
      breakSteadyFraction: 0.25,
    },
  };
}

/** The storehouse screens a real melee impact from the listening station. */
export function createListeningYardClashScenario(layout: ListeningYardLayout = 'quiet'): Scenario {
  const scenario = createListeningYardScenario(layout);
  const archer = infantry(`${LISTENING_CLASH_ARCHER_GROUP_ID}-1`, 'reed', 0, -5.6, 0);
  archer.equipment = {
    weaponProfileId: 'norse-sword',
    shieldProfileId: 'norse-round-shield',
    ranged: {
      bowProfileId: 'norse-yew-bow',
      arrowProfileId: 'norse-iron-arrow',
      quiverProfileId: 'norse-quiver',
    },
  };
  archer.ammunition = { arrowsRemaining: 18 };
  const spearman = infantry(`${LISTENING_CLASH_SPEARMAN_GROUP_ID}-1`, 'hill', 0, -7.1, 0);
  scenario.rulesetId = CLASHES_RULESET_ID;
  scenario.scenarioId = `listening-yard-clashes-${layout}`;
  scenario.seed = 56_504;
  scenario.entities = [scenario.entities[0], archer, spearman];
  scenario.groups = [
    scenario.groups[0],
    {
      groupId: LISTENING_CLASH_ARCHER_GROUP_ID,
      factionId: archer.factionId,
      memberIds: [archer.entityId],
      initialOrder: { kind: 'shoot' },
    },
    {
      groupId: LISTENING_CLASH_SPEARMAN_GROUP_ID,
      factionId: spearman.factionId,
      memberIds: [spearman.entityId],
      initialOrder: { kind: 'engage' },
    },
  ];
  delete scenario.listeningPatrol;
  return scenario;
}

export function createCpuListeningPostScenario(layout: ListeningYardLayout = 'quiet'): Scenario {
  const scenario = createListeningYardClashScenario(layout);
  const scout = scenario.entities.find(({ entityId }) => entityId === LISTENING_SCOUT_ID)!;
  scout.facingRadians = Math.PI / 2;
  return {
    ...scenario,
    scenarioId: `cpu-listening-post-${layout}`,
    skirmish: {
      aiFactionIds: [...scenario.factionIds],
      timeLimitTicks: CPU_LISTENING_POST_TERMINAL_TICK,
      breakGraceTicks: CPU_LISTENING_POST_TERMINAL_TICK,
      breakSteadyFraction: 0.25,
      aiDoctrine: 'listening-post',
    },
  };
}
