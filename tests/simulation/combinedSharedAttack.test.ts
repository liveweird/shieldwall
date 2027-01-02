import { beforeAll, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type CommandOrder,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  COMBINED_HILL_DRAFT_DRIVER_ID,
  COMBINED_HILL_DRAFT_GROUP_ID,
  COMBINED_HILL_DRAFT_HORSE_ID,
  COMBINED_HILL_MOUNT_ID,
  COMBINED_HILL_RIDER_GROUP_ID,
  COMBINED_HILL_RIDER_ID,
  COMBINED_HILL_VEHICLE_ID,
  COMBINED_REED_MOUNT_ID,
  COMBINED_REED_RIDER_GROUP_ID,
  COMBINED_REED_RIDER_ID,
  createCombinedSharedAttackScenario,
  createCombinedSkirmishScenario,
} from '../../packages/simulation/src/combinedSkirmishScenario.js';
import { isObservedAttachedCombatTarget } from '../../packages/simulation/src/mountedCombat.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  BOW_COMMITMENT_RULESET_ID,
  COMBINED_SHARED_ATTACK_RULESET_ID,
  COMBINED_SKIRMISH_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const BATTLE_ID = 'combined-shared-attack';
const REED_LINE = 'reed-line-1';
const HILL_LINE_WARRIOR = 'hill-line-1';
const MOUNT = {
  kind: 'mount',
  riderEntityId: COMBINED_REED_RIDER_ID,
  horseEntityId: COMBINED_REED_MOUNT_ID,
} as const;
const ATTACK = { kind: 'attack', targetEntityId: HILL_LINE_WARRIOR } as const;

beforeAll(initializeRapier);

function battle(scenario = createCombinedSharedAttackScenario()): BattleSession {
  // Keep the authored roster and routes while issuing both sides' orders explicitly.
  scenario.skirmish!.aiFactionIds = [];
  return new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
}

function submit(
  session: BattleSession,
  order: CommandOrder,
  commandId: string,
  groupId = COMBINED_REED_RIDER_GROUP_ID,
  factionId = 'reed',
) {
  const group = session.observe(factionId).ownGroups.find((group) => group.groupId === groupId)!;
  return session.submit(factionId, {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    issuerFactionId: factionId,
    commandId,
    groupId,
    groupRevision: group.revision,
    order,
  });
}

function mountReed(session: BattleSession) {
  expect(submit(session, MOUNT, 'mount').status).toBe('accepted');
  session.advanceTicks(25);
  expect(session.observe('reed').mounts).toContainEqual(
    expect.objectContaining({ riderEntityId: MOUNT.riderEntityId, phase: 'mounted' }),
  );
}

function expectExactReplay(session: BattleSession) {
  const trace = parseReplayTrace(session.exportTrace());
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(replay.exportTrace()).toEqual(trace);
  } finally {
    replay.dispose();
  }
}

it('keeps the normal 24-actor setup and requires the same specialist collections', () => {
  const ordinary = createCombinedSkirmishScenario(24);
  expect(parseScenario(createCombinedSharedAttackScenario())).toEqual({
    ...ordinary,
    rulesetId: COMBINED_SHARED_ATTACK_RULESET_ID,
  });
  expect(parseScenario(createCombinedSharedAttackScenario({ seed: 35 })).seed).toBe(35);
  for (const size of [24, 80, 200] as const) {
    expect(createCombinedSkirmishScenario(size).rulesetId).toBe(COMBINED_SKIRMISH_RULESET_ID);
    expect(createCombinedSkirmishScenario(size, { bowCommitment: true }).rulesetId).toBe(
      BOW_COMMITMENT_RULESET_ID,
    );
  }
  const session = battle();
  try {
    const observation = parseFactionObservation(session.observe('reed'));
    for (const field of ['animalContacts', 'mounts', 'vehicleContacts', 'harnesses', 'warDogs']) {
      expect(() => parseFactionObservation({ ...observation, [field]: undefined })).toThrow();
    }
    expect(observation.rulesetId).toBe(COMBINED_SHARED_ATTACK_RULESET_ID);
  } finally {
    session.dispose();
  }
});

it.each([false, true])(
  'replays rejected direct Attack in the old bow variant %s',
  (bowCommitment) => {
    const session = battle(createCombinedSkirmishScenario(24, { bowCommitment }));
    try {
      mountReed(session);
      expect(submit(session, ATTACK, 'unsupported-attack')).toMatchObject({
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
  { stopX: 5, attacker: 'infantry' },
  { stopX: 11, attacker: 'rider' },
])(
  'approaches the same enemy with independent orders and $attacker reaches contact',
  ({ stopX, attacker }) => {
    const session = battle();
    try {
      mountReed(session);
      const before = session.observe('reed');
      expect(before.enemyContacts).toContainEqual(
        expect.objectContaining({ entityId: HILL_LINE_WARRIOR, visibility: 'visible' }),
      );
      const waypoint = { x: stopX, z: 8 };
      expect(
        submit(session, { kind: 'queue-waypoint', waypoint }, 'existing-stop', REED_LINE).status,
      ).toBe('accepted');
      expect(submit(session, ATTACK, 'mounted-attack').status).toBe('accepted');
      expect(
        submit(
          session,
          { kind: 'queue-attack', targetEntityId: HILL_LINE_WARRIOR },
          'foot-attack',
          REED_LINE,
        ).status,
      ).toBe('accepted');
      expect(session.advanceTicks(1)).toMatchObject([
        { commandId: 'existing-stop', status: 'executed' },
        { commandId: 'mounted-attack', status: 'executed' },
        { commandId: 'foot-attack', status: 'executed' },
      ]);
      const orders = session.observe('reed', false, true).ownGroups;
      expect(orders.find(({ groupId }) => groupId === REED_LINE)).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: waypoint },
        movement: { commandId: 'existing-stop' },
        moveWaypointRefs: [
          { commandId: 'existing-stop', index: 0 },
          { commandId: 'foot-attack', index: 0 },
        ],
        attackWaypoints: [
          { ref: { commandId: 'foot-attack', index: 0 }, targetEntityId: HILL_LINE_WARRIOR },
        ],
      });
      expect(orders.find(({ groupId }) => groupId === COMBINED_REED_RIDER_GROUP_ID)).toMatchObject({
        mountedAttackTargetId: HILL_LINE_WARRIOR,
        movement: { commandId: 'mounted-attack' },
      });
      session.advanceTicks(100);
      const after = session.observe('reed');
      const initialWarrior = before.ownGroups.find(({ groupId }) => groupId === REED_LINE)!
        .memberIds[0];
      for (const id of [initialWarrior, COMBINED_REED_RIDER_ID]) {
        const start = before.ownEntities.find(({ entityId }) => entityId === id)!.positionMeters;
        const end = after.ownEntities.find(({ entityId }) => entityId === id)!.positionMeters;
        expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThan(2);
      }
      const infantry = new Set(orders.find(({ groupId }) => groupId === REED_LINE)!.memberIds);
      let madeContact = false;
      for (let attempt = 0; attempt < 40 && !madeContact; attempt++) {
        session.advanceTicks(20);
        madeContact = (session.observe('reed').meleeEvents ?? []).some(
          ({ attackerId, targetId, result, mountedCharge }) =>
            targetId === HILL_LINE_WARRIOR &&
            (result === 'hit' || result === 'shield-block') &&
            mountedCharge === undefined &&
            (attacker === 'rider'
              ? attackerId === COMBINED_REED_RIDER_ID
              : infantry.has(attackerId)),
        );
      }
      expect(madeContact).toBe(true);
      expectExactReplay(session);
    } finally {
      session.dispose();
    }
  },
);

it.each([26, 40])(
  'rechecks the visible target at execution and during pursuit before fog at %s',
  (fogTick) => {
    const scenario = createCombinedSharedAttackScenario();
    const { forcing } = scenario.environment!.keyframes[0];
    scenario.environment!.keyframes.push(
      { tick: fogTick - 1, forcing },
      { tick: fogTick, forcing: { ...forcing, meteorologicalOpticalRangeMeters: 5 } },
    );
    const session = battle(scenario);
    try {
      mountReed(session);
      expect(submit(session, ATTACK, 'before-fog').status).toBe('accepted');
      expect(
        submit(session, { ...ATTACK, kind: 'queue-attack' }, 'foot-before-fog', REED_LINE).status,
      ).toBe('accepted');
      const outcomes = fogTick > 26 ? [...session.advanceTicks(fogTick - 26)] : [];
      const group = (id: string) =>
        session.observe('reed').ownGroups.find(({ groupId }) => groupId === id)!;
      const positions = (ids: string[]) =>
        session
          .observe('reed')
          .ownEntities.filter(({ entityId }) => ids.includes(entityId))
          .map(({ positionMeters }) => positionMeters);
      const footIds = group(REED_LINE).memberIds;
      const footBefore = positions(footIds);
      const riderBefore = positions([COMBINED_REED_RIDER_ID]);
      outcomes.push(...session.advanceTicks(1));
      for (const commandId of ['before-fog', 'foot-before-fog']) {
        expect(outcomes).toContainEqual(
          expect.objectContaining(
            fogTick === 26
              ? { commandId, status: 'cancelled', reason: 'target-unavailable' }
              : { commandId, status: 'executed' },
          ),
        );
      }
      expect(group(COMBINED_REED_RIDER_GROUP_ID).mountedAttackTargetId).toBeUndefined();
      expect(group(REED_LINE).activeOrder).toEqual({ kind: 'hold' });
      expect(positions(footIds)).toEqual(footBefore);
      if (fogTick === 26) expect(positions([COMBINED_REED_RIDER_ID])).toEqual(riderBefore);
    } finally {
      session.dispose();
    }
  },
);

function pullHillTransportForward(scenario: Scenario) {
  for (const actor of [
    ...scenario.entities.filter(({ entityId }) =>
      [COMBINED_HILL_RIDER_ID, COMBINED_HILL_DRAFT_DRIVER_ID].includes(entityId),
    ),
    ...scenario.animals!.filter(({ entityId }) =>
      [COMBINED_HILL_MOUNT_ID, COMBINED_HILL_DRAFT_HORSE_ID].includes(entityId),
    ),
    ...scenario.vehicles!.filter(({ vehicleId }) => vehicleId === COMBINED_HILL_VEHICLE_ID),
  ]) {
    actor.positionMeters.x += 23;
    actor.positionMeters.z += 18;
  }
}

it('ends pursuit when a transport pair becomes jointly visible and leaves a foot Attack available', () => {
  const scenario = createCombinedSharedAttackScenario();
  pullHillTransportForward(scenario);
  const session = battle(scenario);
  try {
    mountReed(session);
    const targetId = COMBINED_HILL_RIDER_ID;
    const attackRider = { kind: 'attack', targetEntityId: targetId } as const;
    expect(submit(session, attackRider, 'target-before-mount').status).toBe('accepted');
    session.advanceTicks(1);
    expect(
      submit(
        session,
        { kind: 'mount', riderEntityId: targetId, horseEntityId: COMBINED_HILL_MOUNT_ID },
        'hill-mount',
        COMBINED_HILL_RIDER_GROUP_ID,
        'hill',
      ).status,
    ).toBe('accepted');
    expect(
      submit(
        session,
        {
          kind: 'harness',
          driverEntityId: COMBINED_HILL_DRAFT_DRIVER_ID,
          horseEntityId: COMBINED_HILL_DRAFT_HORSE_ID,
          vehicleId: COMBINED_HILL_VEHICLE_ID,
        },
        'hill-harness',
        COMBINED_HILL_DRAFT_GROUP_ID,
        'hill',
      ).status,
    ).toBe('accepted');
    session.advanceTicks(70);
    const observation = session.observe('reed');
    expect(isObservedAttachedCombatTarget(targetId, observation)).toBe(true);
    expect(isObservedAttachedCombatTarget(COMBINED_HILL_DRAFT_DRIVER_ID, observation)).toBe(true);
    expect(isObservedAttachedCombatTarget(HILL_LINE_WARRIOR, observation)).toBe(false);
    expect(
      observation.ownGroups.find(({ groupId }) => groupId === COMBINED_REED_RIDER_GROUP_ID)
        ?.mountedAttackTargetId,
    ).toBeUndefined();
    for (const id of [targetId, COMBINED_HILL_DRAFT_DRIVER_ID]) {
      expect(
        submit(session, { kind: 'attack', targetEntityId: id }, `attached-${id}`),
      ).toMatchObject({ status: 'rejected', reason: 'target-unavailable' });
    }
    expect(
      submit(
        session,
        { kind: 'queue-attack', targetEntityId: targetId },
        'foot-on-rider',
        REED_LINE,
      ).status,
    ).toBe('accepted');
  } finally {
    session.dispose();
  }
});

it('does not disclose an enemy mount concealed by a screen', () => {
  const scenario = createCombinedSharedAttackScenario();
  pullHillTransportForward(scenario);
  scenario.obstacles!.push({
    obstacleId: 'concealed-horse-screen',
    boundsMeters: { minX: -5, maxX: 4, minZ: -7, maxZ: -6.5 },
    heightMeters: 1.95,
  });
  const session = battle(scenario);
  try {
    mountReed(session);
    expect(
      submit(
        session,
        {
          kind: 'mount',
          riderEntityId: COMBINED_HILL_RIDER_ID,
          horseEntityId: COMBINED_HILL_MOUNT_ID,
        },
        'hill-mount',
        COMBINED_HILL_RIDER_GROUP_ID,
        'hill',
      ).status,
    ).toBe('accepted');
    session.advanceTicks(25);
    expect(session.observe('hill').mounts).toContainEqual(
      expect.objectContaining({ riderEntityId: COMBINED_HILL_RIDER_ID, phase: 'mounted' }),
    );
    const observation = session.observe('reed');
    expect(observation.enemyContacts).toContainEqual(
      expect.objectContaining({ entityId: COMBINED_HILL_RIDER_ID, visibility: 'visible' }),
    );
    expect(observation.animalContacts).not.toContainEqual(
      expect.objectContaining({ entityId: COMBINED_HILL_MOUNT_ID, visibility: 'visible' }),
    );
    expect(isObservedAttachedCombatTarget(COMBINED_HILL_RIDER_ID, observation)).toBe(false);
    expect(
      submit(session, { kind: 'attack', targetEntityId: COMBINED_HILL_RIDER_ID }, 'visible-rider')
        .status,
    ).toBe('accepted');
    expect(session.advanceTicks(1)).toMatchObject([
      { commandId: 'visible-rider', status: 'executed' },
    ]);
  } finally {
    session.dispose();
  }
});
