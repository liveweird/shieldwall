import { beforeAll, expect, it } from 'vitest';
import type {
  CommandOutcome,
  FactionObservation,
  HeardSound,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { cpuListeningPostRun, runHeadless } from '../../packages/simulation/src/headless.js';
import {
  LISTENING_CLASH_ARCHER_GROUP_ID,
  LISTENING_CLASH_SPEARMAN_GROUP_ID,
  LISTENING_SCOUT_GROUP_ID,
  LISTENING_SCOUT_ID,
} from '../../packages/simulation/src/listeningYardScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const station = { x: 0, y: 0, z: 5 };
const south = { kind: 'form', formation: { filesPerRank: 1, facingRadians: Math.PI } } as const;
const heardReason = 'turn in place toward a recently heard melee clash';

beforeAll(initializeRapier);

function postAt(tick: number) {
  return runHeadless(
    { ...cpuListeningPostRun('quiet'), finalTick: tick },
    createRapierSpatialQueries,
  ).finalObservations![0];
}

function decide(
  view: FactionObservation,
  previous = createAiCommanderState(),
  feedback: readonly CommandOutcome[] = [],
) {
  return decideAi(view, previous, feedback, undefined, [], 'listening-post');
}

it('turns the quiet scout once with a real ordinary order and leaves the rain scout at the same post', () => {
  const quiet = runHeadless(cpuListeningPostRun('quiet'), createRapierSpatialQueries);
  const rain = runHeadless(cpuListeningPostRun('rain'), createRapierSpatialQueries);
  const [quietReed, quietHill] = quiet.finalObservations!;
  const [rainReed, rainHill] = rain.finalObservations!;
  expect(quietHill.meleeEvents).toEqual(rainHill.meleeEvents);
  expect(quietHill.meleeEvents?.map(({ tick, result }) => [tick, result])).toEqual(
    [11, 37, 63, 89].map((tick) => [tick, 'shield-block']),
  );
  expect(quiet.commands).toEqual([
    expect.objectContaining({
      origin: 'ai',
      receivedTick: 11,
      command: expect.objectContaining({
        issuerFactionId: 'reed',
        groupId: LISTENING_SCOUT_GROUP_ID,
        order: south,
      }),
      outcome: expect.objectContaining({ status: 'executed', executeTick: 12 }),
    }),
  ]);
  expect(quiet.aiDecisions).toContainEqual(
    expect.objectContaining({
      tick: 11,
      groupId: LISTENING_SCOUT_GROUP_ID,
      action: 'form',
      reason: heardReason,
    }),
  );
  expect(
    quietReed.ownGroups.find(({ groupId }) => groupId === LISTENING_SCOUT_GROUP_ID),
  ).toMatchObject({
    activeOrder: south,
    movement: { status: 'arrived', changedTick: 12 },
  });
  expect(rain.commands).toEqual([]);
  expect(rainReed.heardSounds).toEqual([]);
  for (const [view, heading] of [
    [quietReed, Math.PI],
    [rainReed, Math.PI / 2],
  ] as const) {
    expect(view.tick).toBe(90);
    expect(view.ownEntities.find(({ entityId }) => entityId === LISTENING_SCOUT_ID)).toMatchObject({
      facingRadians: heading,
      positionMeters: station,
    });
    expect(
      view.ownGroups.find(({ groupId }) => groupId === LISTENING_CLASH_ARCHER_GROUP_ID)
        ?.activeOrder,
    ).toEqual({ kind: 'shoot' });
    expect(view.enemyContacts).toEqual([]);
    expect(view.meleeEvents).toEqual([]);
    expect(view.battleOutcome).toMatchObject({ status: 'draw', reason: 'time-limit' });
  }
  expect(postAt(11)).toMatchObject({
    heardSounds: [
      expect.objectContaining({
        listenerEntityId: LISTENING_SCOUT_ID,
        bearingSector: 4,
        observedTick: 11,
      }),
    ],
    ownEntities: expect.arrayContaining([
      expect.objectContaining({
        entityId: LISTENING_SCOUT_ID,
        positionMeters: station,
        facingRadians: Math.PI / 2,
      }),
    ]),
  });
  const { battleId, scenario, finalTick } = cpuListeningPostRun('quiet');
  const play = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    for (let tick = 1; tick <= finalTick; tick++) {
      play.advanceTicks(1);
      const scout = play
        .observe('reed')
        .ownEntities.find(({ entityId }) => entityId === LISTENING_SCOUT_ID);
      expect(scout).toMatchObject({
        positionMeters: station,
        facingRadians: tick < 12 ? Math.PI / 2 : Math.PI,
      });
    }
  } finally {
    play.dispose();
  }
  for (const trace of [quiet, rain]) {
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
  }
});

it('makes the same observation and ordinary turn after renaming the hidden source actor and group', () => {
  const run = { ...cpuListeningPostRun('quiet'), finalTick: 11 };
  const renamed = structuredClone(run);
  const group = renamed.scenario.groups.find(
    ({ groupId }) => groupId === LISTENING_CLASH_SPEARMAN_GROUP_ID,
  )!;
  const hidden = renamed.scenario.entities.find(({ entityId }) =>
    group.memberIds.includes(entityId),
  )!;
  hidden.entityId = 'hidden-actor-control';
  group.groupId = 'hidden-group-control';
  group.memberIds = [hidden.entityId];
  const first = runHeadless(run, createRapierSpatialQueries);
  const second = runHeadless(renamed, createRapierSpatialQueries);
  expect(second.finalObservations![0]).toEqual(first.finalObservations![0]);
  expect(first.commands).toHaveLength(1);
  expect(second.commands).toEqual(first.commands);
  expect(second.aiDecisions?.filter(({ factionId }) => factionId === 'reed')).toEqual(
    first.aiDecisions?.filter(({ factionId }) => factionId === 'reed'),
  );
});

it('ignores reports that are stale, expired, displaced, unrelated, or already aligned', () => {
  const view = postAt(11);
  const report = view.heardSounds![0];
  const wrongGroup = view.ownEntities.find(({ entityId }) => entityId !== LISTENING_SCOUT_ID)!;
  const controls: readonly Partial<HeardSound>[] = [
    { observedTick: 1 },
    { expiresTick: 11 },
    { observedTick: 12 },
    { soundClass: 'footsteps' },
    { listenerEntityId: wrongGroup.entityId },
    { listenerPositionMeters: { ...station, x: 0.9 } },
    { bearingSector: 2 },
  ];
  expect(decide(view).commands).toEqual([expect.objectContaining({ order: south })]);
  for (const control of controls) {
    expect(decide({ ...view, heardSounds: [{ ...report, ...control }] }).commands).toEqual([]);
  }
  const disabled = decideAi(view, createAiCommanderState(), []);
  expect(disabled.decisions.some(({ reason }) => reason === heardReason)).toBe(false);
});

it('keeps ongoing movement and visual contacts ahead of a heard bearing', () => {
  const view = postAt(11);
  const scoutGroup = view.ownGroups.find(({ groupId }) => groupId === LISTENING_SCOUT_GROUP_ID)!;
  const moving = {
    ...scoutGroup,
    activeOrder: { kind: 'move', destinationMeters: { x: 2, z: 5 } } as const,
    movement: { status: 'moving', changedTick: 9 } as const,
  };
  const movingView = {
    ...view,
    ownGroups: [moving, ...view.ownGroups.filter((group) => group !== scoutGroup)],
  };
  expect(decide(movingView).decisions.some(({ reason }) => reason === heardReason)).toBe(false);
  for (const visibility of ['last-seen', 'visible'] as const) {
    const sighted: FactionObservation = {
      ...view,
      enemyContacts: [
        {
          entityId: 'threat',
          visibility,
          observedTick: 10,
          positionMeters: { ...station, x: 1.1 },
        },
      ],
    };
    expect(decide(sighted).decisions.some(({ reason }) => reason === heardReason)).toBe(false);
  }
});

it('keeps a wounded listener or an unsettled formation from turning for a report', () => {
  const view = postAt(11);
  const wounded = structuredClone(view);
  const scout = wounded.ownEntities.find(({ entityId }) => entityId === LISTENING_SCOUT_ID)!;
  scout.condition!.wounds.push({
    woundId: 'earlier-bruise',
    kind: 'blunt',
    region: 'left-arm',
    severity: 0.1,
  });
  expect(decide(wounded).commands).toEqual([]);

  const obstructed = structuredClone(view);
  const group = obstructed.ownGroups.find(({ groupId }) => groupId === LISTENING_SCOUT_GROUP_ID)!;
  group.activeOrder = { kind: 'form', formation: { filesPerRank: 1, facingRadians: Math.PI / 2 } };
  group.movement = { status: 'blocked', reason: 'occupied', changedTick: 10 };
  expect(decide(obstructed).commands).toEqual([]);
});

it('keeps an accepted turn and its commitment ahead of a different immediate bearing', () => {
  const view = postAt(11);
  const decision = decide(view);
  const [{ commandId }] = decision.commands;
  const accepted: CommandOutcome = {
    schemaVersion: 1,
    status: 'accepted',
    commandId,
    acceptedTick: 11,
    executeTick: 12,
    sequence: 0,
  };
  const report: HeardSound = {
    ...view.heardSounds![0],
    heardId: 'later-clash',
    observedTick: 21,
    bearingSector: 6,
  };
  const stationary = { ...view, tick: 21, heardSounds: [report] };
  const settled = { ...postAt(12), tick: 21, heardSounds: [report] };
  const executed: CommandOutcome = { ...accepted, status: 'executed' };
  expect(decide(stationary, decision.state, [accepted]).commands).toEqual([]);
  expect(decide(settled, decision.state, [executed]).commands).toEqual([]);
  const cancelled: CommandOutcome = {
    schemaVersion: 1,
    status: 'cancelled',
    commandId,
    acceptedTick: 11,
    cancelledTick: 12,
    sequence: 0,
    reason: 'superseded',
  };
  expect(decide(stationary, decision.state, [cancelled]).commands).toEqual([
    expect.objectContaining({
      order: { kind: 'form', formation: { filesPerRank: 1, facingRadians: Math.PI * 1.5 } },
    }),
  ]);
});
