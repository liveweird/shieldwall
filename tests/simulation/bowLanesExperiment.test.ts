import { beforeAll, expect, it, vi } from 'vitest';
import type {
  EnemyContact,
  FactionObservation,
  LivingEntity,
} from '../../packages/contracts/src/index.js';
import { parseFactionObservation, parseScenario } from '../../packages/contracts/src/index.js';
import {
  createAiCommanderState,
  decideAi,
  type AiCommanderState,
} from '../../packages/simulation/src/ai.js';
import { createCombinedSkirmishScenario } from '../../packages/simulation/src/combinedSkirmishScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { RangedCombat, type RangedDiagnosticEvent } from '../../packages/simulation/src/ranged.js';
import { RANGED_PROFILE } from '../../packages/simulation/src/rangedProfiles.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  BOW_COMMITMENT_RULESET_ID,
  BOW_LANES_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createWeatherDefinition } from '../../packages/simulation/src/weatherScenario.js';

const battleId = 'bow-lanes-lab';
const groupId = 'reed-bows';
const shootCommandId = 'ai-81-0';

function laneFixture() {
  const scenario = createCombinedSkirmishScenario(80);
  const archers = scenario.entities.filter(({ entityId }) => entityId.startsWith('reed-bow-'));
  const infantry = scenario.entities.find(({ entityId }) => entityId === 'reed-line-1')!;
  const targets = archers.map(({ entityId }, index): EnemyContact => ({
    entityId: `hill-${entityId}`,
    visibility: 'visible',
    observedTick: 111,
    positionMeters: { x: 4 * index - 14, y: 0, z: -16 },
  }));
  for (const [index, archer] of archers.entries()) {
    archer.positionMeters = { x: targets[index].positionMeters.x, y: 0, z: 0 };
    archer.moraleState = { status: 'steady', changedTick: 0, leaderInfluence: 0, support: 0 };
    archer.weaponState = { mode: 'bow', changedTick: 100 };
    archer.rangedState = { phase: 'drawing', phaseStartedTick: 100, phaseEndsTick: 148 };
  }
  const blocker: LivingEntity = {
    ...infantry,
    positionMeters: { x: archers.at(-1)!.positionMeters.x, y: 0, z: -8 },
  };
  const observation: FactionObservation = {
    schemaVersion: 1,
    rulesetId: BOW_LANES_RULESET_ID,
    scenarioId: scenario.scenarioId,
    battleId,
    factionId: 'reed',
    tick: 111,
    tickHz: 30,
    arenaBoundsMeters: scenario.arenaBoundsMeters,
    ownEntities: [...archers, blocker],
    ownGroups: [
      {
        groupId,
        revision: 1,
        memberIds: archers.map(({ entityId }) => entityId),
        activeOrder: { kind: 'shoot' },
        movement: { status: 'holding', changedTick: 82, commandId: shootCommandId },
      },
    ],
    enemyContacts: targets,
    archerFocus: archers.map(({ entityId }, index) => ({
      archerId: entityId,
      targetId: targets[index].entityId,
    })),
    projectiles: [],
  };
  const prior: AiCommanderState = {
    ...createAiCommanderState(),
    plan: 'advance',
    groups: [
      {
        groupId,
        revision: 1,
        participants: archers.map(({ entityId }) => entityId).join('\u0000'),
        action: 'shoot',
        score: 0.91,
        committedUntilTick: 101,
        pendingCommandId: shootCommandId,
      },
    ],
  };
  return { observation, prior, archers, blocker, targets };
}

it('keeps the existing Shoot for seven original clear lanes without adding or renewing an order', () => {
  const { observation, prior, archers } = laneFixture();
  const v1 = decideAi({ ...observation, rulesetId: BOW_COMMITMENT_RULESET_ID }, prior, []);
  expect(v1.commands[0]?.order.kind).toBe('move');

  const held = decideAi(observation, prior, []);
  expect(held.commands).toEqual([]);
  expect(held.decisions[0]).toMatchObject({ action: 'shoot', committedUntilTick: 171 });
  expect(held.state.groups[0].finishDrawWindow?.draws.map(({ entityId }) => entityId)).toEqual(
    archers.slice(0, -1).map(({ entityId }) => entityId),
  );
  expect(held.state.groups[0].finishDrawWindow?.blocksAcquisition).toBe(true);

  observation.tick = 151;
  for (const archer of archers.slice(0, -1)) {
    archer.rangedState = { phase: 'aiming', phaseStartedTick: 148, phaseEndsTick: 163 };
  }
  archers.at(-1)!.rangedState = { phase: 'drawing', phaseStartedTick: 150, phaseEndsTick: 198 };
  const continued = decideAi(observation, held.state, []);
  expect(continued.commands).toEqual([]);
  expect(continued.state.groups[0].finishDrawWindow).toEqual(held.state.groups[0].finishDrawWindow);

  observation.tick = 171;
  for (const archer of archers.slice(0, -1)) {
    archer.rangedState = { phase: 'recovery', phaseStartedTick: 163, phaseEndsTick: 193 };
  }
  expect(decideAi(observation, continued.state, []).commands[0]?.order.kind).toBe('move');
});

it.each(['missing', 'conflicting'] as const)(
  'keeps the existing deadline when one original focus becomes %s',
  (failure) => {
    const { observation, prior, archers, targets } = laneFixture();
    const initial: AiCommanderState = {
      ...prior,
      groups: [{ ...prior.groups[0], targetId: targets[0].entityId }],
    };
    const first = decideAi(observation, initial, []);
    expect(first.state.groups[0].finishDrawWindow?.untilTick).toBe(171);
    observation.tick = 121;
    if (failure === 'missing') {
      observation.archerFocus = observation.archerFocus!.filter(
        ({ archerId }) => archerId !== archers[0].entityId,
      );
      observation.enemyContacts = observation.enemyContacts.filter(
        ({ entityId }) => entityId !== targets[0].entityId,
      );
    } else {
      observation.archerFocus![0].targetId = targets[1].entityId;
    }
    const continued = decideAi(observation, first.state, []);
    expect(continued.commands).toEqual([]);
    expect(continued.state.groups[0].finishDrawWindow).toEqual(
      first.state.groups[0].finishDrawWindow,
    );

    observation.tick += 10;
    observation.archerFocus = [];
    expect(decideAi(observation, continued.state, []).commands[0]?.order.kind).toBe('move');
  },
);

it('bounds a mixed +50/+95 release window by the viable original that fits the cap', () => {
  const { observation, prior, archers } = laneFixture();
  const [fast, slow] = archers;
  fast.rangedState = { phase: 'drawing', phaseStartedTick: 100, phaseEndsTick: 146 };
  slow.rangedState = { phase: 'drawing', phaseStartedTick: 100, phaseEndsTick: 191 };
  for (const archer of archers.slice(2))
    archer.rangedState = { phase: 'ready', phaseStartedTick: 100 };
  const held = decideAi(observation, prior, []);
  expect(held.commands).toEqual([]);
  expect(held.state.groups[0].finishDrawWindow).toMatchObject({
    untilTick: 161,
    draws: [{ entityId: fast.entityId, releaseTick: 161 }],
  });

  observation.tick = 161;
  fast.rangedState = { phase: 'recovery', phaseStartedTick: 161, phaseEndsTick: 191 };
  expect(decideAi(observation, held.state, []).commands[0]?.order.kind).toBe('move');
});

it.each(['all blocked', 'close threat', 'failed focus', 'manual Shoot'] as const)(
  'allows replacement when %s applies',
  (failure) => {
    const { observation, prior, archers, blocker } = laneFixture();
    if (failure === 'all blocked') {
      observation.ownEntities.push(
        ...archers.slice(0, -1).map(({ positionMeters }, index) => ({
          ...structuredClone(blocker),
          entityId: `reed-blocker-${index}`,
          positionMeters: { ...positionMeters, z: -8 },
        })),
      );
    }
    if (failure === 'close threat') {
      observation.enemyContacts.push({
        entityId: 'near-hill',
        visibility: 'visible',
        observedTick: 111,
        positionMeters: { x: -14, y: 0, z: -3 },
      });
    }
    if (failure === 'failed focus') observation.archerFocus = [];
    if (failure === 'manual Shoot') observation.ownGroups[0].movement!.commandId = 'manual-shoot';
    const decision = decideAi(observation, prior, []);
    expect(decision.state.groups[0].finishDrawWindow).toBeUndefined();
    expect(decision.commands[0]?.order.kind).toBe('move');
  },
);

it('lets the fire safety decision take precedence over a held shot', () => {
  const { observation, prior } = laneFixture();
  observation.environment = {
    forcing: createWeatherDefinition('daylight').keyframes[0].forcing,
    groundWetnessFraction: 0,
    ambientSightRangeMeters: 80,
  };
  observation.fireEffects = [
    {
      effectId: 'visible-flame',
      kind: 'flame',
      observedTick: 111,
      firstObservedTick: 110,
      positionMeters: { x: 0, y: 0, z: 2 },
      radiusMeters: 1.5,
      heightMeters: 1,
      strengthFraction: 0.8,
    },
  ];
  const result = decideAi(observation, prior, []);
  expect(result.decisions[0]).toMatchObject({ reason: 'nearby observed fire', plan: 'withdraw' });
  expect(result.decisions[0].action).not.toBe('shoot');
  expect(result.state.groups[0].finishDrawWindow).toBeUndefined();
});

it('inherits the existing routine Rally deferral', () => {
  const { observation, prior, archers } = laneFixture();
  for (const archer of archers) archer.condition!.stamina = 0.4;
  observation.ownEntities = archers;
  const rally = { ...prior, plan: 'rally' as const };
  const v1 = decideAi({ ...observation, rulesetId: BOW_COMMITMENT_RULESET_ID }, rally, []);
  const v2 = decideAi(observation, rally, []);
  expect(v2).toEqual(v1);
  expect(v2.decisions[0]).toMatchObject({
    reason: 'finish the current clear draw before a routine rally',
  });
});

it.each(['before', 'after'] as const)(
  'screens the blocked archer independently when an ally enters the lane %s draw',
  (timing) => {
    const { archers, blocker, targets } = laneFixture();
    const obstruction = { ...blocker.positionMeters };
    if (timing === 'after') blocker.positionMeters.x += 3;
    const entities = [...archers, blocker];
    const events: RangedDiagnosticEvent[] = [];
    const combat = new RangedCombat(13_120, { obstaclesForFaction: () => [] }, true, (event) =>
      events.push(event),
    );
    const shootIds = new Set(archers.map(({ entityId }) => entityId));
    const contacts = new Map([['reed', targets]]);
    combat.initialize(entities);
    combat.prepareEquipment(1, entities, shootIds, new Set());
    const readyTick = 1 + RANGED_PROFILE.switchTicks;
    combat.prepareEquipment(readyTick, entities, shootIds, new Set());
    combat.acquireAttacks(readyTick, entities, shootIds, contacts);
    const last = archers.at(-1)!;
    expect(last.rangedState?.phase).toBe(timing === 'before' ? 'ready' : 'drawing');
    if (timing === 'after') blocker.positionMeters = obstruction;
    const drawing = archers[0].rangedState;
    if (drawing?.phase !== 'drawing') throw new Error('Expected the clear lane to begin a draw.');
    const drawEnd = drawing.phaseEndsTick;
    expect(combat.resolveDueReleases(drawEnd, entities, shootIds, contacts)).toEqual([]);
    const released = combat.resolveDueReleases(
      drawEnd + RANGED_PROFILE.aimTicks,
      entities,
      shootIds,
      contacts,
    );
    expect(released.map(({ shooterId }) => shooterId)).toEqual(
      archers.slice(0, -1).map(({ entityId }) => entityId),
    );
    expect(last.ammunition?.arrowsRemaining).toBe(18);
    expect(last.rangedState?.phase).toBe(timing === 'before' ? 'ready' : 'recovery');
    const blockedEvents = events.filter(({ entityId }) => entityId === last.entityId);
    if (timing === 'before') expect(blockedEvents).toEqual([]);
    else
      expect(blockedEvents.at(-1)).toMatchObject({
        kind: 'cancelled',
        phase: 'aiming',
        reason: 'release-lane-obstructed',
      });
  },
);

beforeAll(initializeRapier);

it('enables the v2 observation and replay contract for 200 actors', () => {
  const scenario = parseScenario(createCombinedSkirmishScenario(200, { bowCommitment: 'lanes' }));
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    const observation = parseFactionObservation(session.observe('reed'));
    expect(observation).toMatchObject({ rulesetId: BOW_LANES_RULESET_ID, archerFocus: [] });
    expect(observation.ownEntities).toHaveLength(96);
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
    } finally {
      replay.dispose();
    }
  } finally {
    session.dispose();
  }
});

function seededBowBattle(
  commitment: true | 'lanes',
  listener?: (event: RangedDiagnosticEvent) => void,
): BattleSession {
  const scenario = createCombinedSkirmishScenario(80, { bowCommitment: commitment });
  scenario.seed = 13_120;
  scenario.skirmish!.aiFactionIds = [...scenario.factionIds];
  return new BattleSession(battleId, scenario, createRapierSpatialQueries, listener);
}

it('matches early commands and replays the v1 and v2 80-actor battle outcomes', () => {
  const originalEvents: RangedDiagnosticEvent[] = [];
  const trialEvents: RangedDiagnosticEvent[] = [];
  const v1 = seededBowBattle(true, (event) => originalEvents.push(event));
  const v2 = seededBowBattle('lanes', (event) => trialEvents.push(event));
  try {
    for (const battle of [v1, v2]) battle.advanceTicks(3_600);
    const first = v1.exportTrace();
    const second = v2.exportTrace();
    const earlyCommands = (trace: typeof first) =>
      trace.commands.filter(({ receivedTick }) => receivedTick <= 770);
    expect(earlyCommands(second)).toEqual(earlyCommands(first));
    expect(originalEvents.filter(({ kind }) => kind === 'released')).toHaveLength(0);
    expect(originalEvents.filter(({ kind }) => kind === 'cancelled')).toEqual(
      Array.from({ length: 8 }, (_, index) =>
        expect.objectContaining({
          kind: 'cancelled',
          tick: 772,
          entityId: `reed-bow-${index + 1}`,
          phase: 'drawing',
          reason: 'shoot-intent-ended',
        }),
      ),
    );
    expect(first.commands).toContainEqual(
      expect.objectContaining({
        command: expect.objectContaining({
          groupId: 'reed-bow-1',
          order: expect.objectContaining({ kind: 'move' }),
        }),
        outcome: expect.objectContaining({ status: 'executed', executeTick: 772 }),
      }),
    );
    expect(trialEvents.filter(({ kind }) => kind === 'released')).toHaveLength(8);
    expect(trialEvents.filter(({ kind }) => kind === 'draw-started')).toHaveLength(8);
    const arrowWounds = (trace: typeof second) =>
      trace.finalObservations!.reduce(
        (total, view) =>
          total +
          view.ownEntities
            .flatMap(({ condition }) => condition?.wounds ?? [])
            .filter(({ woundId }) => woundId.startsWith('arrow-')).length,
        0,
      );
    expect(arrowWounds(first)).toBe(0);
    expect(arrowWounds(second)).toBe(5);
    expect(first.finalObservations![0].battleOutcome).toMatchObject({
      status: 'draw',
      reason: 'mutual-break',
      resolvedTick: 2394,
    });
    expect(second.finalObservations![0].battleOutcome).toMatchObject({
      status: 'draw',
      reason: 'mutual-break',
      resolvedTick: 2342,
    });
    for (const trace of [first, second]) {
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
    }
  } finally {
    v1.dispose();
    v2.dispose();
  }
}, 90_000);

it('does not acquire a new draw for a ready archer outside the retained cohort', () => {
  const archerId = 'reed-bow-1';
  const acquire = RangedCombat.prototype.acquireAttacks;
  const run = (restoreEligibility: boolean) => {
    const events: RangedDiagnosticEvent[] = [];
    const readyDuringHold: boolean[] = [];
    const spy = vi.spyOn(RangedCombat.prototype, 'acquireAttacks').mockImplementation(function (
      this: RangedCombat,
      tick,
      entities,
      shooters,
      ...argumentsAfterShooters
    ) {
      // Keep one otherwise eligible archer in reserve during the original acquisition.
      const eligible = new Set(shooters);
      if (tick >= 742 && tick <= 771) eligible.delete(archerId);
      if (tick === 772) {
        const archer = entities.find(({ entityId }) => entityId === archerId)!;
        readyDuringHold.push(archer.rangedState?.phase === 'ready' && !shooters.has(archerId));
        // Positive control: this same archer would draw if the session included him.
        if (restoreEligibility) eligible.add(archerId);
      }
      return acquire.call(this, tick, entities, eligible, ...argumentsAfterShooters);
    });
    const battle = seededBowBattle('lanes', (event) => events.push(event));
    try {
      battle.advanceTicks(772);
      const observation = battle.observe('reed');
      expect(
        observation.ownGroups.find(({ groupId: id }) => id === 'reed-bow-1')?.activeOrder.kind,
      ).toBe('shoot');
      expect(battle.exportTrace().aiDecisions).toContainEqual(
        expect.objectContaining({
          tick: 771,
          groupId: 'reed-bow-1',
          action: 'shoot',
          reason: 'finish the current clear draw before moving around a blocked shooting lane',
        }),
      );
      expect(readyDuringHold).toEqual([true]);
      return events.filter(
        ({ kind, entityId }) => kind === 'draw-started' && entityId === archerId,
      );
    } finally {
      battle.dispose();
      spy.mockRestore();
    }
  };
  expect(run(false)).toEqual([]);
  expect(run(true)).toEqual([expect.objectContaining({ tick: 772 })]);
}, 90_000);
