import type { LivingEntity, Scenario } from '../../contracts/src/index.js';
import {
  COURIER_LIFECYCLE_RULESET_ID,
  COURIER_ORDERS_RULESET_ID,
  COURIER_PURSUIT_RULESET_ID,
  COURIER_REGROUP_RULESET_ID,
  COURIER_SUCCESSION_RULESET_ID,
  COURIER_CPU_RULESET_ID,
} from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';
import { createVoiceYardScenario } from './voiceYardScenario.js';

export const COURIER_YARD_LAYOUTS = ['clear', 'guarded'] as const;
export type CourierYardLayout = (typeof COURIER_YARD_LAYOUTS)[number];
export const COURIER_COMMANDER_ID = 'reed-gate-commander';
export const COURIER_COMMANDER_GROUP_ID = 'reed-gate-command';
export const COURIER_RUNNER_ID = 'reed-gate-messenger';
export const COURIER_RUNNER_GROUP_ID = 'reed-gate-runner';
export const COURIER_RECEIVER_ID = 'reed-gate-receiver';
export const COURIER_RECEIVER_GROUP_ID = 'reed-gate-line';
export const COURIER_DRILL_DESTINATION = { x: 4, z: -10 };
export const COURIER_MUSTER_DESTINATION = { x: 0, z: 7.5 };
export const COURIER_PURSUIT_MARCH_DESTINATION = { x: 12, z: 9.5 };
export const COURIER_PURSUIT_DELIVERY_DESTINATION = { x: 4, z: 3.5 };
export const COURIER_REASSIGN_DESTINATION = { x: -4, z: -10 };
export const COURIER_LIFECYCLE_RESERVE_GROUP_ID = 'reed-gate-reserve';
export const COURIER_REGROUP_SOURCE_GROUP_ID = 'reed-gate-merge-source';
export const COURIER_REGROUP_SOURCE_ID = 'reed-gate-merge-source-1';
export const COURIER_REGROUP_SPLIT_MEMBER_ID = 'reed-gate-line-right';
export const COURIER_REGROUP_SPLIT_GROUP_ID = 'detachment-0-gate-line';
export const COURIER_SUCCESSOR_ID = 'reed-gate-successor-1';
export const COURIER_SUCCESSOR_GROUP_ID = 'reed-gate-successor';
export const COURIER_SUCCESSION_STATION = { x: 7, z: 12 };
export const COURIER_CPU_LAYOUTS = ['clear', 'rain', 'screen'] as const;
export type CourierCpuLayout = (typeof COURIER_CPU_LAYOUTS)[number];

const BOUNDS = { minX: -16, maxX: 16, minZ: -17, maxZ: 17 };

export function createCourierYardScenario(layout: CourierYardLayout = 'clear'): Scenario {
  const voice = createVoiceYardScenario();
  const makeWarrior = (
    entityId: string,
    factionId: string,
    x: number,
    z: number,
    facingRadians: number,
    leadershipExpertise = 0,
  ): LivingEntity => {
    const template = voice.entities.find((entity) => entity.factionId === factionId)!;
    return {
      ...structuredClone(template),
      entityId,
      positionMeters: { x, y: 0, z },
      facingRadians,
      leadershipExpertise,
    };
  };
  const commander = makeWarrior(COURIER_COMMANDER_ID, 'reed', 0, 9, Math.PI, 1);
  const runner = makeWarrior(COURIER_RUNNER_ID, 'reed', 0, 7.5, Math.PI);
  runner.equipment = { weaponProfileId: 'norse-sword', shieldProfileId: 'norse-round-shield' };
  const line = [
    makeWarrior(COURIER_RECEIVER_ID, 'reed', 0, -10, 0, 1),
    makeWarrior('reed-gate-line-left', 'reed', -1.2, -10, 0),
    makeWarrior('reed-gate-line-right', 'reed', 1.2, -10, 0),
  ];
  const hillCommander = makeWarrior('hill-gate-commander', 'hill', 10, -13, 0, 1);
  const hillRunner = makeWarrior('hill-gate-runner', 'hill', 11.5, -13, 0);
  const guards =
    layout === 'guarded'
      ? [
          makeWarrior('hill-gate-watch-1', 'hill', 0, -1.55, 0, 1),
          makeWarrior('hill-gate-watch-2', 'hill', -0.75, -2.35, 0),
          makeWarrior('hill-gate-watch-3', 'hill', 0.75, -2.35, 0),
        ]
      : [];
  return {
    ...voice,
    scenarioId: `messenger-gate-${layout}`,
    rulesetId: COURIER_ORDERS_RULESET_ID,
    seed: 56_701,
    arenaBoundsMeters: BOUNDS,
    terrain: sampleTerrain(
      BOUNDS,
      16,
      17,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
    entities: [commander, runner, ...line, hillCommander, hillRunner, ...guards],
    groups: [
      { groupId: COURIER_COMMANDER_GROUP_ID, factionId: 'reed', memberIds: [commander.entityId] },
      { groupId: COURIER_RUNNER_GROUP_ID, factionId: 'reed', memberIds: [runner.entityId] },
      {
        groupId: COURIER_RECEIVER_GROUP_ID,
        factionId: 'reed',
        memberIds: line.map(({ entityId }) => entityId),
        initialFormation: { filesPerRank: 3, facingRadians: 0 },
        initialFormationSpacing: 'authored',
      },
      {
        groupId: 'hill-gate-command',
        factionId: 'hill',
        memberIds: [hillCommander.entityId],
      },
      { groupId: 'hill-runner-group', factionId: 'hill', memberIds: [hillRunner.entityId] },
      ...(guards.length
        ? [
            {
              groupId: 'hill-gate-watch',
              factionId: 'hill',
              memberIds: guards.map(({ entityId }) => entityId),
              initialOrder: { kind: 'engage' as const },
            },
          ]
        : []),
    ],
    commanders: [
      { factionId: 'reed', groupId: COURIER_COMMANDER_GROUP_ID, entityId: commander.entityId },
      { factionId: 'hill', groupId: 'hill-gate-command', entityId: hillCommander.entityId },
    ],
    couriers: [
      { factionId: 'reed', groupId: COURIER_RUNNER_GROUP_ID, entityId: runner.entityId },
      { factionId: 'hill', groupId: 'hill-runner-group', entityId: hillRunner.entityId },
    ],
    obstacles: [
      {
        obstacleId: 'messenger-gate-west-wall',
        boundsMeters: { minX: -16, maxX: -1.2, minZ: -0.55, maxZ: 0.55 },
        heightMeters: 3,
      },
      {
        obstacleId: 'messenger-gate-east-wall',
        boundsMeters: { minX: 1.2, maxX: 16, minZ: -0.55, maxZ: 0.55 },
        heightMeters: 3,
      },
    ],
  };
}

export function createCourierPursuitScenario(): Scenario {
  const scenario = createCourierYardScenario();
  const line = scenario.groups.find(({ groupId }) => groupId === COURIER_RECEIVER_GROUP_ID)!;
  for (const entity of scenario.entities) {
    if (line.memberIds.includes(entity.entityId)) {
      entity.positionMeters.z = 3.5;
    }
  }
  return {
    ...scenario,
    scenarioId: 'messenger-pursuit',
    rulesetId: COURIER_PURSUIT_RULESET_ID,
  };
}

export function createCourierLifecycleScenario(): Scenario {
  const scenario = createCourierYardScenario();
  const reserve = structuredClone(
    scenario.entities.find(({ entityId }) => entityId === 'reed-gate-line-right')!,
  );
  reserve.entityId = 'reed-gate-reserve-1';
  reserve.positionMeters = { x: 2, y: 0, z: 5 };
  scenario.entities.push(reserve);
  scenario.groups.push({
    groupId: COURIER_LIFECYCLE_RESERVE_GROUP_ID,
    factionId: reserve.factionId,
    memberIds: [reserve.entityId],
  });
  return {
    ...scenario,
    scenarioId: 'messenger-lifecycle',
    rulesetId: COURIER_LIFECYCLE_RULESET_ID,
  };
}

export function createCourierRegroupScenario(): Scenario {
  const scenario = createCourierPursuitScenario();
  const source = structuredClone(
    scenario.entities.find(({ entityId }) => entityId === COURIER_REGROUP_SPLIT_MEMBER_ID)!,
  );
  source.entityId = COURIER_REGROUP_SOURCE_ID;
  source.positionMeters = { x: 8, y: 0, z: 3.5 };
  scenario.entities.push(source);
  scenario.groups.push({
    groupId: COURIER_REGROUP_SOURCE_GROUP_ID,
    factionId: source.factionId,
    memberIds: [source.entityId],
  });
  return { ...scenario, scenarioId: 'messenger-regroup', rulesetId: COURIER_REGROUP_RULESET_ID };
}

export function createCourierSuccessionScenario(): Scenario {
  const scenario = createCourierLifecycleScenario();
  const line = scenario.groups.find(({ groupId }) => groupId === COURIER_RECEIVER_GROUP_ID)!;
  for (const entity of scenario.entities) {
    if (line.memberIds.includes(entity.entityId)) entity.positionMeters.z = -14;
  }
  const commander = scenario.entities.find(({ entityId }) => entityId === COURIER_COMMANDER_ID)!;
  const successor = structuredClone(commander);
  successor.entityId = COURIER_SUCCESSOR_ID;
  successor.positionMeters = { x: 1.5, y: 0, z: 9 };
  const guard = structuredClone(
    scenario.entities.find(({ entityId }) => entityId === 'hill-gate-commander')!,
  );
  guard.entityId = 'hill-succession-guard-1';
  guard.positionMeters = { x: 7, y: 0, z: 13.5 };
  guard.facingRadians = Math.PI;
  scenario.entities.push(successor, guard);
  scenario.groups.push(
    { groupId: COURIER_SUCCESSOR_GROUP_ID, factionId: 'reed', memberIds: [successor.entityId] },
    {
      groupId: 'hill-succession-guard',
      factionId: 'hill',
      memberIds: [guard.entityId],
      initialOrder: { kind: 'engage' },
    },
  );
  return {
    ...scenario,
    scenarioId: 'messenger-succession',
    rulesetId: COURIER_SUCCESSION_RULESET_ID,
    commanderSuccessors: [
      { factionId: 'reed', groupId: COURIER_SUCCESSOR_GROUP_ID, entityId: successor.entityId },
    ],
  };
}

export function createCourierCpuScenario(layout: CourierCpuLayout = 'clear'): Scenario {
  const scenario = createCourierLifecycleScenario();
  const line = scenario.groups.find(({ groupId }) => groupId === COURIER_RECEIVER_GROUP_ID)!;
  for (const entity of scenario.entities) {
    if (line.memberIds.includes(entity.entityId)) entity.positionMeters.z = -4;
  }
  if (layout === 'rain') scenario.environment!.keyframes[0].forcing.rainMillimetersPerHour = 35;
  if (layout === 'screen')
    scenario.obstacles!.push({
      obstacleId: 'cpu-messenger-screen',
      boundsMeters: { minX: -4, maxX: 4, minZ: 2, maxZ: 2.4 },
      heightMeters: 3,
    });
  const reserve = scenario.groups.find(
    ({ groupId }) => groupId === COURIER_LIFECYCLE_RESERVE_GROUP_ID,
  )!;
  return {
    ...scenario,
    scenarioId: `messenger-cpu-${layout}`,
    rulesetId: COURIER_CPU_RULESET_ID,
    commanderSuccessors: [
      { factionId: reserve.factionId, groupId: reserve.groupId, entityId: reserve.memberIds[0] },
    ],
    skirmish: { ...scenario.skirmish!, aiFactionIds: ['reed', 'hill'] },
  };
}
