import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation, type CommandOrder } from '../../packages/contracts/src/index.js';
import {
  createEngagementModeSkirmishScenario,
  createPerceptionSkirmishScenario,
  createTargetedChargeSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  ENGAGEMENT_MODE_SKIRMISH_RULESET_ID,
  PERCEPTION_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const battleId = 'fog-modes-test';
const reactive = { kind: 'set-engagement-mode', mode: 'engage-when-attacked' } as const;
const atWill = { kind: 'set-engagement-mode', mode: 'engage-at-will' } as const;
const keepRanks = { kind: 'set-engagement-mode', mode: 'preserve-formation' } as const;

beforeAll(initializeRapier);

function submit(
  battle: BattleSession,
  commandId: string,
  order: CommandOrder,
  groupId = ENGAGEMENT_DEFENDER_GROUP_ID,
  factionId = 'reed',
) {
  return battle.submit(factionId, {
    schemaVersion: 1,
    battleId,
    issuerFactionId: factionId,
    commandId,
    groupId,
    groupRevision: 1,
    order,
  });
}

function duel(layout: 'front' | 'idle' | 'rear') {
  const { entities, groups } = createEngagementStanceScenario(undefined, layout);
  const scenario = createEngagementModeSkirmishScenario();
  for (const group of groups) delete group.initialEngagementStance;
  return new BattleSession(
    battleId,
    {
      ...scenario,
      entities,
      groups,
      obstacles: [],
      skirmish: { ...scenario.skirmish!, aiFactionIds: [] },
    },
    createRapierSpatialQueries,
  );
}

function defender(battle: BattleSession) {
  return battle
    .observe('reed')
    .ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
}

function group(battle: BattleSession) {
  return parseFactionObservation(battle.observe('reed', false, true)).ownGroups.find(
    ({ groupId }) => groupId === ENGAGEMENT_DEFENDER_GROUP_ID,
  )!;
}

function expectExactReplay(battle: BattleSession) {
  const trace = battle.exportTrace();
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(replay.exportTrace()).toEqual(trace);
  } finally {
    replay.dispose();
  }
}

describe('Persistent engagement modes in Fog Skirmish', () => {
  it('preserves the unconfigured 12v12 CPU and player decisions apart from ruleset identity', () => {
    const legacy = new BattleSession(
      battleId,
      createPerceptionSkirmishScenario(),
      createRapierSpatialQueries,
    );
    const enabled = new BattleSession(
      battleId,
      createEngagementModeSkirmishScenario(),
      createRapierSpatialQueries,
    );
    try {
      for (const battle of [legacy, enabled]) {
        expect(submit(battle, 'player-engage', { kind: 'engage' }, 'reed-wall').status).toBe(
          'accepted',
        );
        battle.advanceTicks(300);
      }
      const trace = enabled.exportTrace();
      expect(trace.build).toBe(ENGAGEMENT_MODE_SKIRMISH_RULESET_ID);
      expect(trace.aiDecisions!.length).toBeGreaterThan(0);
      expect({
        ...trace,
        build: PERCEPTION_RULESET_ID,
        rulesetId: PERCEPTION_RULESET_ID,
        initialScenario: { ...trace.initialScenario, rulesetId: PERCEPTION_RULESET_ID },
        finalObservations: trace.finalObservations!.map((view) => ({
          ...parseFactionObservation(view),
          rulesetId: PERCEPTION_RULESET_ID,
        })),
      }).toEqual(legacy.exportTrace());
      expectExactReplay(enabled);
    } finally {
      legacy.dispose();
      enabled.dispose();
    }
  });

  it.each([createPerceptionSkirmishScenario, createTargetedChargeSkirmishScenario])(
    'rejects new modes in earlier rulesets and replays the rejection',
    (makeScenario) => {
      const battle = new BattleSession(battleId, makeScenario(), createRapierSpatialQueries);
      try {
        expect(submit(battle, 'mode', atWill, 'reed-wall')).toMatchObject({
          status: 'rejected',
          reason: 'unsupported-order',
        });
        expect(
          submit(
            battle,
            'stance',
            { kind: 'set-engagement-stance', stance: 'attack-on-sight' },
            'reed-wall',
          ),
        ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
        const observation = battle.observe('reed');
        expect(() =>
          parseFactionObservation({
            ...observation,
            ownGroups: observation.ownGroups.map((entry) => ({
              ...entry,
              engagementStance: 'attack-on-sight',
            })),
          }),
        ).toThrow();
        expectExactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
  );

  it('initiates against idle enemies only in the sight modes and reacts before a personal threat lands', () => {
    const scenarios = [
      [duel('idle'), reactive],
      [duel('idle'), atWill],
      [duel('idle'), keepRanks],
      [duel('front'), reactive],
    ] as const;
    try {
      for (const [battle, order] of scenarios) {
        expect(group(battle).engagementStance).toBeUndefined();
        expect(submit(battle, 'mode', order).status).toBe('accepted');
        battle.advanceTicks(1);
        expect(defender(battle).positionMeters).toEqual({ x: 0, y: 0, z: 0 });
        expect(group(battle).activeOrder).toEqual({ kind: 'hold' });
      }
      expect(scenarios.map(([battle]) => defender(battle).meleeState?.phase)).toEqual([
        'ready',
        'wind-up',
        'wind-up',
        'ready',
      ]);
      const reacting = scenarios[3][0];
      expect(
        reacting
          .observe('reed')
          .enemyContacts.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)?.meleeState
          ?.phase,
      ).toBe('wind-up');
      reacting.advanceTicks(1);
      expect(defender(reacting)).toMatchObject({
        meleeState: { phase: 'wind-up', phaseStartedTick: 2 },
        condition: { wounds: [] },
        positionMeters: { x: 0, y: 0, z: 0 },
      });
      expectExactReplay(reacting);
    } finally {
      for (const [battle] of scenarios) battle.dispose();
    }
  });

  it('keeps Hold fixed with a scout contact outside the warrior’s personal sight', () => {
    const battle = duel('rear');
    try {
      expect(
        battle
          .observe('reed')
          .enemyContacts.some(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID),
      ).toBe(true);
      expect(submit(battle, 'mode', atWill).status).toBe('accepted');
      battle.advanceTicks(6);
      expect(defender(battle)).toMatchObject({
        meleeState: { phase: 'ready' },
        positionMeters: { x: 0, y: 0, z: 0 },
      });
      expect(group(battle).activeOrder).toEqual({ kind: 'hold' });
    } finally {
      battle.dispose();
    }
  });

  it('retains the active move and targeted Attack queue when modes change', () => {
    const battle = duel('idle');
    try {
      expect(
        submit(battle, 'march', { kind: 'move', destinationMeters: { x: 0, z: -5 } }).status,
      ).toBe('accepted');
      expect(
        submit(battle, 'attack', { kind: 'queue-attack', targetEntityId: ENGAGEMENT_ATTACKER_ID })
          .status,
      ).toBe('accepted');
      expect(submit(battle, 'set-during-march', keepRanks).status).toBe('accepted');
      battle.advanceTicks(1);
      const queued = group(battle);
      expect(queued).toMatchObject({
        engagementStance: 'attack-on-sight',
        combatFormation: 'preserve-formation',
        activeOrder: { kind: 'move', destinationMeters: { x: 0, z: -5 } },
        movement: { commandId: 'march' },
        moveWaypointRefs: [
          { commandId: 'march', index: 0 },
          { commandId: 'attack', index: 0 },
        ],
      });
      expect(submit(battle, 'change-mode', reactive).status).toBe('accepted');
      battle.advanceTicks(1);
      expect(group(battle)).toMatchObject({
        engagementStance: 'attack-when-engaged',
        combatFormation: 'engage-at-will',
        activeOrder: queued.activeOrder,
        movement: { commandId: 'march' },
        moveWaypointRefs: queued.moveWaypointRefs,
      });
      for (
        let tick = 0;
        tick < 160 && group(battle).moveWaypointRefs?.[0]?.commandId !== 'attack';
        tick += 1
      )
        battle.advanceTicks(1);
      const activeAttack = group(battle);
      expect(activeAttack.moveWaypointRefs).toEqual([{ commandId: 'attack', index: 0 }]);
      expect(submit(battle, 'change-mode-during-attack', keepRanks).status).toBe('accepted');
      battle.advanceTicks(1);
      expect(group(battle)).toMatchObject({
        combatFormation: 'preserve-formation',
        moveWaypointRefs: activeAttack.moveWaypointRefs,
        movement: { commandId: 'march' },
      });
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  });
});

const REPLY_ARCHER = 'reed-reserve-1';
const HOSTILE_ARCHER = 'hill-reserve-1';

function bowBattle(layout: 'front' | 'other-facing' | 'ally-only' | 'occluded-later' = 'front') {
  const scenario = createEngagementModeSkirmishScenario();
  const poses: Record<string, { x: number; z: number; facing: number }> = {
    [REPLY_ARCHER]: { x: 0, z: 0, facing: layout === 'ally-only' ? Math.PI : 0 },
    [HOSTILE_ARCHER]: { x: 0, z: 16, facing: layout === 'other-facing' ? Math.PI / 2 : Math.PI },
    'reed-wall-1':
      layout === 'other-facing'
        ? { x: 14, z: 16, facing: (Math.PI * 3) / 2 }
        : { x: 9, z: 2, facing: 0 },
    'hill-wall-1': { x: 5, z: 8, facing: Math.PI },
  };
  scenario.entities = scenario.entities.filter(({ entityId }) => poses[entityId]);
  for (const entity of scenario.entities) {
    const { x, z, facing } = poses[entity.entityId];
    entity.positionMeters = { x, y: 0, z };
    entity.facingRadians = facing;
  }
  for (const group of scenario.groups) {
    group.memberIds = group.memberIds.filter((id) => poses[id]);
    group.initialFormation = { filesPerRank: 1, facingRadians: poses[group.memberIds[0]].facing };
  }
  scenario.obstacles =
    layout === 'occluded-later'
      ? [
          {
            obstacleId: 'side-screen',
            boundsMeters: { minX: 0.7, maxX: 4, minZ: 11, maxZ: 12 },
            heightMeters: 3,
          },
        ]
      : [];
  scenario.skirmish!.aiFactionIds = [];
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function replyArcher(battle: BattleSession) {
  return battle.observe('reed').ownEntities.find(({ entityId }) => entityId === REPLY_ARCHER)!;
}

function visibleArcher(battle: BattleSession) {
  return battle.observe('reed').enemyContacts.find(({ entityId }) => entityId === HOSTILE_ARCHER);
}

describe('Reactive bows in Fog Skirmish', () => {
  it.each(['Hold', 'arrived Move'])(
    'replies from %s and releases after the threat stops',
    (order) => {
      const battle = bowBattle();
      try {
        expect(submit(battle, 'reactive-bow', reactive, 'reed-reserve').status).toBe('accepted');
        const position = { x: 0, y: 0, z: order === 'arrived Move' ? 2 : 0 };
        if (order === 'arrived Move')
          expect(
            submit(
              battle,
              'settle-reserve',
              { kind: 'move', destinationMeters: { x: position.x, z: position.z } },
              'reed-reserve',
            ).status,
          ).toBe('accepted');
        battle.advanceTicks(45);
        if (order === 'arrived Move')
          expect(
            battle.observe('reed').ownGroups.find(({ groupId }) => groupId === 'reed-reserve'),
          ).toMatchObject({
            activeOrder: { kind: 'move' },
            movement: { status: 'arrived', commandId: 'settle-reserve' },
          });
        expect(replyArcher(battle).positionMeters).toEqual(position);
        expect(replyArcher(battle).weaponState?.mode).toBe('melee');
        expect(
          submit(battle, 'hostile-shot', { kind: 'shoot' }, 'hill-reserve', 'hill').status,
        ).toBe('accepted');
        for (
          let tick = 0;
          tick < 76 && replyArcher(battle).rangedState?.phase !== 'drawing';
          tick += 1
        )
          battle.advanceTicks(1);
        expect(visibleArcher(battle)).toMatchObject({
          visibility: 'visible',
          rangedState: { phase: 'drawing' },
        });
        expect(replyArcher(battle)).toMatchObject({
          rangedState: { phase: 'drawing' },
          ammunition: { arrowsRemaining: 24 },
        });
        expect(
          submit(battle, 'cancel-hostile-draw', { kind: 'hold' }, 'hill-reserve', 'hill').status,
        ).toBe('accepted');
        battle.advanceTicks(1);
        expect(visibleArcher(battle)?.rangedState?.phase).toBe('recovery');
        expect(replyArcher(battle).rangedState?.phase).toBe('drawing');
        battle.advanceTicks(70);
        const responder = replyArcher(battle);
        expect(responder.ammunition?.arrowsRemaining).toBe(23);
        expect(Math.abs(Math.sin(responder.facingRadians))).toBeLessThan(0.01);
        expect(responder.positionMeters).toEqual(position);
        expectExactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
  );

  it('finishes switching into a reply when the enemy stops aiming before a draw can begin', () => {
    const battle = bowBattle();
    try {
      expect(submit(battle, 'hostile-shot', { kind: 'shoot' }, 'hill-reserve', 'hill').status).toBe(
        'accepted',
      );
      for (
        let tick = 0;
        tick < 90 && visibleArcher(battle)?.rangedState?.phase !== 'aiming';
        tick += 1
      )
        battle.advanceTicks(1);
      expect(visibleArcher(battle)?.rangedState?.phase).toBe('aiming');
      expect(replyArcher(battle).weaponState?.mode).toBe('melee');
      expect(submit(battle, 'react-to-aiming', reactive, 'reed-reserve').status).toBe('accepted');
      battle.advanceTicks(1);
      expect(replyArcher(battle)).toMatchObject({
        weaponState: { mode: 'switching', to: 'bow' },
        rangedState: { phase: 'ready' },
      });
      expect(submit(battle, 'stop-aiming', { kind: 'hold' }, 'hill-reserve', 'hill').status).toBe(
        'accepted',
      );
      battle.advanceTicks(1);
      expect(visibleArcher(battle)?.rangedState?.phase).toBe('recovery');
      battle.advanceTicks(100);
      expect(replyArcher(battle)).toMatchObject({
        ammunition: { arrowsRemaining: 23 },
        positionMeters: { x: 0, y: 0, z: 0 },
      });
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('cancels the reply when the moving target disappears behind a screen', () => {
    const battle = bowBattle('occluded-later');
    try {
      expect(submit(battle, 'reactive-bow', reactive, 'reed-reserve').status).toBe('accepted');
      expect(submit(battle, 'hostile-shot', { kind: 'shoot' }, 'hill-reserve', 'hill').status).toBe(
        'accepted',
      );
      for (
        let tick = 0;
        tick < 76 && replyArcher(battle).rangedState?.phase !== 'drawing';
        tick += 1
      )
        battle.advanceTicks(1);
      expect(replyArcher(battle).rangedState?.phase).toBe('drawing');
      expect(
        submit(
          battle,
          'move-behind-screen',
          { kind: 'move', destinationMeters: { x: 5, z: 16 } },
          'hill-reserve',
          'hill',
        ).status,
      ).toBe('accepted');
      for (
        let tick = 0;
        tick < 60 && replyArcher(battle).rangedState?.phase === 'drawing';
        tick += 1
      )
        battle.advanceTicks(1);
      expect(replyArcher(battle)).toMatchObject({
        rangedState: { phase: 'recovery' },
        ammunition: { arrowsRemaining: 24 },
      });
      battle.advanceTicks(70);
      expect(replyArcher(battle).ammunition?.arrowsRemaining).toBe(24);
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it.each(['other-facing', 'ally-only'] as const)('does not reply to a %s draw', (layout) => {
    const battle = bowBattle(layout);
    try {
      expect(submit(battle, 'reactive-bow', reactive, 'reed-reserve').status).toBe('accepted');
      expect(submit(battle, 'hostile-shot', { kind: 'shoot' }, 'hill-reserve', 'hill').status).toBe(
        'accepted',
      );
      battle.advanceTicks(45);
      expect(visibleArcher(battle)).toMatchObject({
        visibility: 'visible',
        rangedState: { phase: 'drawing' },
      });
      battle.advanceTicks(40);
      expect(replyArcher(battle)).toMatchObject({
        weaponState: { mode: 'melee' },
        ammunition: { arrowsRemaining: 24 },
        positionMeters: { x: 0, y: 0, z: 0 },
      });
    } finally {
      battle.dispose();
    }
  });
});
