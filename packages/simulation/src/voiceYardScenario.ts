import { TICK_HZ, type LivingEntity, type Scenario } from '../../contracts/src/index.js';
import { VOICE_ORDERS_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const VOICE_YARD_LAYOUTS = ['clear', 'rain', 'screen'] as const;
export type VoiceYardLayout = (typeof VOICE_YARD_LAYOUTS)[number];
export const VOICE_COMMANDER_ID = 'reed-voice-commander';
export const VOICE_COMMANDER_GROUP_ID = 'reed-command-post';
export const VOICE_RECEIVER_GROUP_ID = 'reed-drill-line';
export const VOICE_RESERVE_GROUP_ID = 'reed-reserve';
export const VOICE_DRILL_DESTINATION = { x: 4, z: -6 };
export const VOICE_APPROACH_DESTINATION = { x: 0, z: 0 };

const BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };

function infantry(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
  leadershipExpertise = 0,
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
    leadershipExpertise,
  };
}

export function createVoiceYardScenario(layout: VoiceYardLayout = 'clear'): Scenario {
  const environment = createWeatherDefinition('daylight');
  if (layout === 'rain') environment.keyframes[0].forcing.rainMillimetersPerHour = 36;
  const commander = infantry(VOICE_COMMANDER_ID, 'reed', 0, 5, Math.PI, 1);
  const line = [
    infantry('reed-line-leader', 'reed', 0, -6, 0, 1),
    infantry('reed-line-left', 'reed', -1.2, -6, 0),
    infantry('reed-line-right', 'reed', 1.2, -6, 0),
  ];
  const reserve = infantry('reed-reserve-1', 'reed', 5, -4, 0);
  const defender = infantry('hill-voice-commander', 'hill', -12, -12, 0, 1);
  return {
    schemaVersion: 1,
    rulesetId: VOICE_ORDERS_RULESET_ID,
    scenarioId: `voice-yard-${layout}`,
    seed: 56_601,
    tickHz: TICK_HZ,
    arenaBoundsMeters: BOUNDS,
    terrain: sampleTerrain(
      BOUNDS,
      16,
      16,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
    environment,
    contactPolicy: 'line-of-sight',
    factionIds: ['reed', 'hill'],
    entities: [commander, ...line, reserve, defender],
    groups: [
      { groupId: VOICE_COMMANDER_GROUP_ID, factionId: 'reed', memberIds: [commander.entityId] },
      {
        groupId: VOICE_RECEIVER_GROUP_ID,
        factionId: 'reed',
        memberIds: line.map(({ entityId }) => entityId),
        initialFormation: { filesPerRank: 3, facingRadians: 0 },
        initialFormationSpacing: 'authored',
      },
      { groupId: VOICE_RESERVE_GROUP_ID, factionId: 'reed', memberIds: [reserve.entityId] },
      { groupId: 'hill-command-post', factionId: 'hill', memberIds: [defender.entityId] },
    ],
    commanders: [
      { factionId: 'reed', groupId: VOICE_COMMANDER_GROUP_ID, entityId: commander.entityId },
      { factionId: 'hill', groupId: 'hill-command-post', entityId: defender.entityId },
    ],
    obstacles:
      layout === 'screen'
        ? [
            {
              obstacleId: 'voice-yard-screen',
              boundsMeters: { minX: -3, maxX: 3, minZ: -0.5, maxZ: 0.5 },
              heightMeters: 3,
            },
          ]
        : [],
    skirmish: {
      aiFactionIds: [],
      timeLimitTicks: 1_800,
      breakGraceTicks: 450,
      breakSteadyFraction: 0.25,
    },
  };
}
