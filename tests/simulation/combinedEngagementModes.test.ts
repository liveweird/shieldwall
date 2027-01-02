import { beforeAll, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type CommandOrder,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  COMBINED_HILL_DOG_ID,
  COMBINED_HILL_HANDLER_GROUP_ID,
  COMBINED_HILL_HANDLER_ID,
  COMBINED_REED_DRAFT_DRIVER_ID,
  COMBINED_REED_DRAFT_GROUP_ID,
  COMBINED_REED_DRAFT_HORSE_ID,
  COMBINED_REED_MOUNT_ID,
  COMBINED_REED_RIDER_GROUP_ID,
  COMBINED_REED_RIDER_ID,
  COMBINED_REED_VEHICLE_ID,
  createCombinedEngagementModeScenario,
  createCombinedSharedAttackScenario,
  createCombinedSkirmishScenario,
} from '../../packages/simulation/src/combinedSkirmishScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  COMBINED_ENGAGEMENT_MODE_RULESET_ID,
  COMBINED_SHARED_ATTACK_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const battleId = 'combined-engagement-modes';
const reedLine = 'reed-line-1';
const hillLine = 'hill-line-1';
const reedArcher = 'reed-bow-1';
const hillArcher = 'hill-bow-1';
const reactive = { kind: 'set-engagement-mode', mode: 'engage-when-attacked' } as const;
const atWill = { kind: 'set-engagement-mode', mode: 'engage-at-will' } as const;
const keepRanks = { kind: 'set-engagement-mode', mode: 'preserve-formation' } as const;
const mount = {
  kind: 'mount',
  riderEntityId: COMBINED_REED_RIDER_ID,
  horseEntityId: COMBINED_REED_MOUNT_ID,
} as const;
const harness = {
  kind: 'harness',
  driverEntityId: COMBINED_REED_DRAFT_DRIVER_ID,
  horseEntityId: COMBINED_REED_DRAFT_HORSE_ID,
  vehicleId: COMBINED_REED_VEHICLE_ID,
} as const;

beforeAll(initializeRapier);

function battle(scenario = createCombinedEngagementModeScenario()) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function group(session: BattleSession, groupId: string, factionId = 'reed') {
  return parseFactionObservation(session.observe(factionId, false, true)).ownGroups.find(
    (entry) => entry.groupId === groupId,
  )!;
}

function submit(
  session: BattleSession,
  commandId: string,
  order: CommandOrder,
  groupId = reedLine,
  factionId = 'reed',
) {
  return session.submit(factionId, {
    schemaVersion: 1,
    battleId,
    issuerFactionId: factionId,
    commandId,
    groupId,
    groupRevision: group(session, groupId, factionId).revision,
    order,
  });
}

function warrior(session: BattleSession, entityId: string, factionId = 'reed') {
  return session.observe(factionId).ownEntities.find((entry) => entry.entityId === entityId)!;
}

function expectExactReplay(session: BattleSession) {
  const trace = parseReplayTrace(session.exportTrace());
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

function stageWarrior(
  scenario: Scenario,
  groupId: string,
  x: number,
  z: number,
  facingRadians: number,
) {
  const group = scenario.groups.find((entry) => entry.groupId === groupId)!;
  const [entityId, ...otherMembers] = group.memberIds;
  scenario.entities = scenario.entities.filter((entry) => !otherMembers.includes(entry.entityId));
  const member = scenario.entities.find((entry) => entry.entityId === entityId)!;
  member.positionMeters = { x, y: 0, z };
  member.facingRadians = facingRadians;
  group.memberIds = [entityId];
  group.initialFormation = { filesPerRank: 1, facingRadians };
}

function combatScenario(): Scenario {
  const scenario = createCombinedEngagementModeScenario();
  scenario.obstacles = [];
  scenario.skirmish!.aiFactionIds = [];
  return scenario;
}

it('keeps the authored CPU and shared Attack trace unchanged until a mode is configured', () => {
  const previous = createCombinedSharedAttackScenario({ seed: 351 });
  const current = createCombinedEngagementModeScenario({ seed: 351 });
  expect(parseScenario(current)).toEqual({
    ...previous,
    rulesetId: COMBINED_ENGAGEMENT_MODE_RULESET_ID,
  });
  expect(() =>
    parseScenario({
      ...current,
      groups: current.groups.map((entry) => ({
        ...entry,
        initialEngagementStance: 'attack-on-sight',
      })),
    }),
  ).toThrow();
  const legacy = battle(previous);
  const enabled = battle(current);
  try {
    for (const session of [legacy, enabled]) {
      expect(group(session, reedLine).engagementStance).toBeUndefined();
      expect(submit(session, 'mount', mount, COMBINED_REED_RIDER_GROUP_ID).status).toBe('accepted');
      session.advanceTicks(25);
      expect(
        submit(
          session,
          'mounted-attack',
          { kind: 'attack', targetEntityId: hillLine },
          COMBINED_REED_RIDER_GROUP_ID,
        ).status,
      ).toBe('accepted');
      expect(
        submit(session, 'foot-attack', { kind: 'queue-attack', targetEntityId: hillLine }).status,
      ).toBe('accepted');
      const outcomes = session.advanceTicks(1);
      for (const commandId of ['mounted-attack', 'foot-attack']) {
        expect(outcomes).toContainEqual(expect.objectContaining({ commandId, status: 'executed' }));
      }
      session.advanceTicks(220);
    }
    const trace = enabled.exportTrace();
    const oldRuleset = COMBINED_SHARED_ATTACK_RULESET_ID;
    expect(trace.build).toBe(COMBINED_ENGAGEMENT_MODE_RULESET_ID);
    expect(trace.aiDecisions!.length).toBeGreaterThan(0);
    expect({
      ...trace,
      build: oldRuleset,
      rulesetId: oldRuleset,
      initialScenario: { ...trace.initialScenario, rulesetId: oldRuleset },
      finalObservations: trace.finalObservations!.map((view) => ({
        ...view,
        rulesetId: oldRuleset,
      })),
    }).toEqual(legacy.exportTrace());
    expectExactReplay(enabled);
  } finally {
    legacy.dispose();
    enabled.dispose();
  }
});

it.each([() => createCombinedSkirmishScenario(24), createCombinedSharedAttackScenario])(
  'still rejects mode commands in the older Combined rulesets',
  (factory) => {
    const session = battle(factory());
    try {
      expect(submit(session, 'unsupported-mode', reactive)).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expectExactReplay(session);
    } finally {
      session.dispose();
    }
  },
);

it.each([
  [reactive, 'ready', 'engage-at-will'],
  [atWill, 'wind-up', 'engage-at-will'],
  [keepRanks, 'wind-up', 'preserve-formation'],
] as const)(
  'sets $mode and keeps Hold fixed against a nearby idle opponent',
  (mode, phase, formation) => {
    const scenario = combatScenario();
    stageWarrior(scenario, reedLine, 0, 0, 0);
    stageWarrior(scenario, hillLine, 0, 1.65, Math.PI);
    const session = battle(scenario);
    try {
      expect(submit(session, 'mode', mode).status).toBe('accepted');
      session.advanceTicks(1);
      expect(group(session, reedLine)).toMatchObject({
        activeOrder: { kind: 'hold' },
        combatFormation: formation,
        engagementStance: mode === reactive ? 'attack-when-engaged' : 'attack-on-sight',
      });
      expect(warrior(session, reedLine)).toMatchObject({
        meleeState: { phase },
        positionMeters: { x: 0, y: 0, z: 0 },
      });
    } finally {
      session.dispose();
    }
  },
);

it.each([true, false])(
  'keeps reactive melee on the threatening warrior instead of a closer dog (%s)',
  (reacts) => {
    const scenario = combatScenario();
    stageWarrior(scenario, reedLine, 0, 0, 0);
    stageWarrior(scenario, hillLine, 0, 1.7, Math.PI);
    stageWarrior(scenario, COMBINED_HILL_HANDLER_GROUP_ID, 3.2, 1.1, Math.PI);
    const dog = scenario.animals!.find(({ entityId }) => entityId === COMBINED_HILL_DOG_ID)!;
    dog.positionMeters = { x: 0.6, y: 0, z: 0.86 };
    dog.facingRadians = 0;
    const session = battle(scenario);
    try {
      expect(
        submit(
          session,
          'hold-dog',
          {
            kind: 'war-dog',
            handlerEntityId: COMBINED_HILL_HANDLER_ID,
            dogEntityId: COMBINED_HILL_DOG_ID,
            action: 'hold',
          },
          COMBINED_HILL_HANDLER_GROUP_ID,
          'hill',
        ).status,
      ).toBe('accepted');
      expect(submit(session, 'reactive', reactive).status).toBe('accepted');
      expect(session.observe('reed').animalContacts).toContainEqual(
        expect.objectContaining({ entityId: COMBINED_HILL_DOG_ID, visibility: 'visible' }),
      );
      if (reacts) {
        expect(submit(session, 'threaten', { kind: 'engage' }, hillLine, 'hill').status).toBe(
          'accepted',
        );
        session.advanceTicks(1);
        expect(warrior(session, reedLine).meleeState?.phase).toBe('ready');
      } else {
        expect(submit(session, 'explicit-engage', { kind: 'engage' }).status).toBe('accepted');
      }
      session.advanceTicks(1);
      expect(warrior(session, reedLine).meleeState?.phase).toBe('wind-up');
      session.advanceTicks(24);
      const firstSwing = session
        .observe('reed')
        .meleeEvents!.find(({ attackerId }) => attackerId === reedLine);
      expect(firstSwing).toMatchObject({ targetId: reacts ? hillLine : COMBINED_HILL_DOG_ID });
      if (reacts) {
        expect(['hit', 'shield-block']).toContain(firstSwing?.result);
        expectExactReplay(session);
      }
    } finally {
      session.dispose();
    }
  },
);

it.each([true, false])('answers a bow threat only when the archer sees the draw (%s)', (sees) => {
  const scenario = combatScenario();
  stageWarrior(scenario, reedArcher, 0, 0, sees ? 0 : Math.PI);
  stageWarrior(scenario, hillArcher, 0, 16, Math.PI);
  stageWarrior(scenario, reedLine, 9, 2, 0);
  const session = battle(scenario);
  try {
    expect(submit(session, 'reactive-bow', reactive, reedArcher).status).toBe('accepted');
    expect(submit(session, 'hostile-shot', { kind: 'shoot' }, hillArcher, 'hill').status).toBe(
      'accepted',
    );
    const enemy = () =>
      session.observe('reed').enemyContacts.find(({ entityId }) => entityId === hillArcher);
    for (
      let attempt = 0;
      attempt < 75 &&
      (sees
        ? warrior(session, reedArcher).rangedState?.phase !== 'drawing'
        : enemy()?.rangedState?.phase !== 'drawing');
      attempt++
    ) {
      session.advanceTicks(1);
    }
    expect(enemy()).toMatchObject({ visibility: 'visible', rangedState: { phase: 'drawing' } });
    expect(warrior(session, reedArcher).rangedState?.phase).toBe(sees ? 'drawing' : 'ready');
    expect(submit(session, 'stop-hostile-shot', { kind: 'hold' }, hillArcher, 'hill').status).toBe(
      'accepted',
    );
    session.advanceTicks(70);
    expect(warrior(session, reedArcher)).toMatchObject({
      ammunition: { arrowsRemaining: sees ? 17 : 18 },
      positionMeters: { x: 0, y: 0, z: 0 },
    });
    if (sees) expectExactReplay(session);
  } finally {
    session.dispose();
  }
});

it('retains the configured group policy across transport while rejecting changes aboard', () => {
  const session = battle(combatScenario());
  try {
    const riderGroup = COMBINED_REED_RIDER_GROUP_ID;
    const driverGroup = COMBINED_REED_DRAFT_GROUP_ID;
    expect(submit(session, 'rider-mode', reactive, riderGroup).status).toBe('accepted');
    expect(submit(session, 'driver-mode', keepRanks, driverGroup).status).toBe('accepted');
    session.advanceTicks(1);
    expect(submit(session, 'mount', mount, riderGroup).status).toBe('accepted');
    expect(submit(session, 'harness', harness, driverGroup).status).toBe('accepted');
    session.advanceTicks(1);
    expect(session.observe('reed').harnesses).toContainEqual(
      expect.objectContaining({ phase: 'harnessing' }),
    );
    expect(submit(session, 'change-during-hitch', atWill, driverGroup)).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    session.advanceTicks(61);
    const attached = session.observe('reed');
    expect(attached.mounts).toContainEqual(expect.objectContaining({ phase: 'mounted' }));
    expect(attached.harnesses).toContainEqual(expect.objectContaining({ phase: 'harnessed' }));
    for (const id of [riderGroup, driverGroup]) {
      expect(submit(session, `change-${id}`, atWill, id)).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
    }
    expect(
      submit(
        session,
        'dismount',
        { kind: 'dismount', riderEntityId: COMBINED_REED_RIDER_ID },
        riderGroup,
      ).status,
    ).toBe('accepted');
    session.advanceTicks(30);
    expect(session.observe('reed').mounts).toEqual([]);
    expect(group(session, riderGroup)).toMatchObject({
      engagementStance: 'attack-when-engaged',
      combatFormation: 'engage-at-will',
    });
    expect(group(session, driverGroup)).toMatchObject({
      engagementStance: 'attack-on-sight',
      combatFormation: 'preserve-formation',
    });
    expectExactReplay(session);
  } finally {
    session.dispose();
  }
});

it('keeps the configured mode and existing foot stop while both roles recover the visible target rule', () => {
  const scenario = combatScenario();
  const { forcing } = scenario.environment!.keyframes[0];
  scenario.environment!.keyframes.push(
    { tick: 26, forcing },
    { tick: 27, forcing: { ...forcing, meteorologicalOpticalRangeMeters: 5 } },
  );
  const session = battle(scenario);
  try {
    const waypoint = { x: 5, z: 8 };
    expect(submit(session, 'plan', { kind: 'queue-waypoint', waypoint }).status).toBe('accepted');
    expect(submit(session, 'mode', keepRanks).status).toBe('accepted');
    expect(submit(session, 'mount', mount, COMBINED_REED_RIDER_GROUP_ID).status).toBe('accepted');
    session.advanceTicks(26);
    expect(group(session, reedLine)).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: waypoint },
      combatFormation: 'preserve-formation',
      moveWaypointRefs: [{ commandId: 'plan', index: 0 }],
    });
    expect(
      submit(
        session,
        'mounted-attack',
        { kind: 'attack', targetEntityId: hillLine },
        COMBINED_REED_RIDER_GROUP_ID,
      ).status,
    ).toBe('accepted');
    expect(
      submit(session, 'foot-attack', { kind: 'queue-attack', targetEntityId: hillLine }).status,
    ).toBe('accepted');
    expect(session.advanceTicks(1)).toMatchObject([
      { commandId: 'mounted-attack', status: 'cancelled', reason: 'target-unavailable' },
      { commandId: 'foot-attack', status: 'cancelled', reason: 'target-unavailable' },
    ]);
    expect(group(session, reedLine)).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: waypoint },
      combatFormation: 'preserve-formation',
      moveWaypointRefs: [{ commandId: 'plan', index: 0 }],
    });
    expect(group(session, COMBINED_REED_RIDER_GROUP_ID).mountedAttackTargetId).toBeUndefined();
    expectExactReplay(session);
  } finally {
    session.dispose();
  }
});
