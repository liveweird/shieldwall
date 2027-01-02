import { beforeAll, expect, it } from 'vitest';
import {
  parseCommand,
  parseCommandOutcome,
  parseFactionObservation,
  parseScenario,
  type CommandOrder,
  type GroundShield,
  type LivingEntity,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { getShieldProfile } from '../../packages/simulation/src/equipment.js';
import {
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createShieldDropScenario } from '../../packages/simulation/src/shieldDropScenario.js';
import {
  createShieldPickupScenario,
  SHIELD_PICKUP_FINISH_TICK as recoveredTick,
  SHIELD_PICKUP_OPENING_TICK as impactTick,
  SHIELD_PICKUP_RESERVE_GROUP_ID as RESERVE_GROUP,
  SHIELD_PICKUP_RESERVE_ID as RESERVE,
} from '../../packages/simulation/src/shieldPickupScenario.js';
import { shieldPickupLoadout } from '../../packages/simulation/src/shieldPossession.js';
import { observedWeaponPickupIsBlocked } from '../../packages/simulation/src/weaponPossession.js';

const battleId = 'shield-recovery-test';
const shieldId = 'battlefield-shield-3';
const hillReserve = 'hill-stance-reserve-1';
const hillReserveGroup = 'hill-stance-reserve';
const pickup: CommandOrder = { kind: 'pick-up-shield', entityId: RESERVE, shieldId };

beforeAll(initializeRapier);

function battle(scenario = createShieldPickupScenario()) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function submit(
  session: BattleSession,
  commandId: string,
  order: CommandOrder = pickup,
  groupId = RESERVE_GROUP,
  factionId = 'reed',
) {
  return session.submit(factionId, {
    schemaVersion: 1,
    battleId,
    issuerFactionId: factionId,
    commandId,
    groupId,
    groupRevision: 1,
    order,
  });
}

function warrior(session: BattleSession, entityId: string = RESERVE, factionId = 'reed') {
  return session.observe(factionId).ownEntities.find((entity) => entity.entityId === entityId)!;
}

function matchReplay(session: BattleSession) {
  const trace = session.exportTrace();
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

function atImpact(session: BattleSession): GroundShield {
  session.advanceTicks(impactTick);
  const reed = parseFactionObservation(session.observe('reed'));
  expect(reed.meleeEvents).toContainEqual(
    expect.objectContaining({
      tick: impactTick,
      targetId: ENGAGEMENT_DEFENDER_ID,
      region: 'left-arm',
      result: 'hit',
    }),
  );
  expect(reed.groundShields).toEqual([
    {
      shieldId,
      shieldProfileId: 'norse-round-shield',
      droppedTick: impactTick,
      positionMeters: { x: 0, y: 0, z: 0 },
    },
  ]);
  return reed.groundShields![0];
}

it('takes the physically dropped shield through a private timed order and publishes possession on the completion tick', () => {
  const session = battle();
  try {
    const before = warrior(session);
    expect(before.equipment?.shieldMissing).toBe(true);
    expect(submit(session, 'too-early')).toMatchObject({
      status: 'rejected',
      reason: 'shield-unavailable',
    });
    const shield = atImpact(session);
    expect(session.observe('hill').enemyContacts).toContainEqual(
      expect.objectContaining({
        entityId: RESERVE,
        visibility: 'visible',
        equipment: expect.objectContaining({ shieldMissing: true }),
      }),
    );
    expect(submit(session, 'recover')).toMatchObject({ status: 'accepted', executeTick: 10 });
    expect(session.advanceTicks(1)).toEqual([]);
    const pending = parseFactionObservation(session.observe('reed'));
    expect(pending.shieldPickups).toEqual([
      { entityId: RESERVE, shieldId, startTick: 10, finishTick: recoveredTick },
    ]);
    expect(session.observe('hill').shieldPickups).toEqual([]);
    expect(pending.groundShields).toEqual([shield]);
    expect(submit(session, 'duplicate-active')).toMatchObject({
      status: 'rejected',
      reason: 'shield-unavailable',
    });
    expect(
      submit(session, 'drop-during-recovery', { kind: 'drop-weapon', entityId: RESERVE }),
    ).toMatchObject({ status: 'rejected', reason: 'weapon-unavailable' });
    expect(session.advanceTicks(16)).toEqual([]);
    expect(warrior(session).equipment?.shieldMissing).toBe(true);
    const outcome = session.advanceTicks(1);
    expect(outcome).toHaveLength(1);
    expect(parseCommandOutcome(outcome[0])).toMatchObject({
      status: 'executed',
      executeTick: recoveredTick,
    });
    const after = warrior(session);
    expect(after.equipment).toEqual({
      weaponProfileId: before.equipment!.weaponProfileId,
      shieldProfileId: shield.shieldProfileId,
    });
    expect(warrior(session, ENGAGEMENT_DEFENDER_ID).equipment?.shieldMissing).toBe(true);
    expect(session.observe('reed').shieldPickups).toEqual([]);
    expect(session.observe('reed').groundShields).toEqual([]);
    expect(session.observe('hill').groundShields).toEqual([]);
    const contact = session
      .observe('hill')
      .enemyContacts.find(({ entityId }) => entityId === RESERVE);
    expect(contact).toMatchObject({
      visibility: 'visible',
      equipment: { shieldProfileId: shield.shieldProfileId },
    });
    expect(contact?.equipment?.shieldMissing).toBeUndefined();
    const mass = (entity: LivingEntity) =>
      characterReadiness(entity.equipment!, entity.condition!, entity.ammunition)
        .totalMassKilograms;
    expect(mass(after) - mass(before)).toBeCloseTo(
      getShieldProfile(shield.shieldProfileId)!.massKilograms,
    );
    expect(submit(session, 'recover')).toEqual(outcome[0]);
    matchReplay(session);
  } finally {
    session.dispose();
  }
});

it.each(['blocked', 'weak-grip'] as const)(
  'rejects recovery in the %s trial while the same shield is observed',
  (layout) => {
    const session = battle(createShieldPickupScenario(layout));
    try {
      const shield = atImpact(session);
      const own = warrior(session);
      const observed = session.observe('reed');
      expect(observed.groundShields).toEqual([shield]);
      expect(observedWeaponPickupIsBlocked(observed, own, shield)).toBe(layout === 'blocked');
      expect(Boolean(shieldPickupLoadout(own, shield))).toBe(layout === 'blocked');
      const unavailable = submit(session, 'recover');
      expect(unavailable).toMatchObject({ status: 'rejected', reason: 'shield-unavailable' });
      expect(submit(session, 'unknown', { ...pickup, shieldId: 'unknown-shield' })).toMatchObject({
        status: 'rejected',
        reason: unavailable.status === 'rejected' && unavailable.reason,
      });
      session.advanceTicks(20);
      expect(session.observe('reed').groundShields).toEqual([shield]);
      expect(warrior(session).equipment?.shieldMissing).toBe(true);
      matchReplay(session);
    } finally {
      session.dispose();
    }
  },
);

it('cancels the attempt on real movement without superseding or consuming the ground shield', () => {
  const session = battle();
  try {
    const shield = atImpact(session);
    expect(submit(session, 'recover')).toMatchObject({ status: 'accepted' });
    session.advanceTicks(1);
    expect(session.observe('reed').shieldPickups).toHaveLength(1);
    expect(
      submit(session, 'move-away', { kind: 'move', destinationMeters: { x: -3, z: -0.95 } }),
    ).toMatchObject({ status: 'accepted' });
    const outcomes = session.advanceTicks(10);
    const cancelled = outcomes.find(({ commandId }) => commandId === 'recover');
    expect(cancelled).toMatchObject({ status: 'cancelled', reason: 'shield-unavailable' });
    expect(outcomes.find(({ commandId }) => commandId === 'move-away')).toMatchObject({
      status: 'executed',
    });
    expect(session.observe('reed').shieldPickups).toEqual([]);
    expect(session.observe('reed').groundShields).toEqual([shield]);
    expect(warrior(session).positionMeters.x).toBeLessThan(-0.025);
    matchReplay(session);
  } finally {
    session.dispose();
  }
});

it('cancels when an active claimant becomes part of a different group', () => {
  const session = battle();
  try {
    const shield = atImpact(session);
    expect(submit(session, 'recover').status).toBe('accepted');
    session.advanceTicks(1);
    expect(session.observe('reed').shieldPickups).toHaveLength(1);
    expect(
      submit(
        session,
        'merge-claimant',
        { kind: 'merge', sourceGroupId: RESERVE_GROUP, sourceGroupRevision: 1 },
        ENGAGEMENT_DEFENDER_GROUP_ID,
      ).status,
    ).toBe('accepted');
    expect(session.advanceTicks(1)).toContainEqual(
      expect.objectContaining({ commandId: 'recover', status: 'cancelled', reason: 'stale-group' }),
    );
    expect(session.observe('reed').shieldPickups).toEqual([]);
    expect(session.observe('reed').groundShields).toEqual([shield]);
    expect(warrior(session).equipment?.shieldMissing).toBe(true);
    matchReplay(session);
  } finally {
    session.dispose();
  }
});

it('cancels after a real strike wounds the claimant before transfer', () => {
  const scenario = createShieldPickupScenario();
  const attacker = scenario.entities.find(({ entityId }) => entityId === hillReserve)!;
  attacker.positionMeters = { x: 0, y: 0, z: -1.9 };
  attacker.facingRadians = 0;
  scenario.groups.find(({ groupId }) => groupId === hillReserveGroup)!.initialEngagementStance =
    'remain-passive';
  const session = battle(scenario);
  try {
    const shield = atImpact(session);
    expect(submit(session, 'recover').status).toBe('accepted');
    session.advanceTicks(1);
    expect(session.observe('reed').shieldPickups).toHaveLength(1);
    expect(
      submit(session, 'strike-claimant', { kind: 'engage' }, hillReserveGroup, 'hill').status,
    ).toBe('accepted');
    const outcomes = session.advanceTicks(15);
    const hit = session
      .observe('hill')
      .meleeEvents?.find(
        ({ attackerId, targetId, result }) =>
          attackerId === hillReserve && targetId === RESERVE && result === 'hit',
      );
    expect(hit).toBeDefined();
    expect(warrior(session).condition?.wounds).toHaveLength(1);
    expect(outcomes).toContainEqual(
      expect.objectContaining({
        commandId: 'recover',
        status: 'cancelled',
        cancelledTick: hit?.tick,
        reason: 'shield-unavailable',
      }),
    );
    expect(session.observe('reed').shieldPickups).toEqual([]);
    expect(session.observe('reed').groundShields).toEqual([shield]);
    matchReplay(session);
  } finally {
    session.dispose();
  }
});

function contestedScenario(): Scenario {
  const scenario = createShieldPickupScenario();
  const reserve = scenario.entities.find(({ entityId }) => entityId === hillReserve)!;
  reserve.positionMeters = { x: 0, y: 0, z: 0.95 };
  reserve.equipment!.shieldMissing = true;
  scenario.groups.find(({ groupId }) => groupId === hillReserveGroup)!.initialEngagementStance =
    'remain-passive';
  return scenario;
}

it.each(['reed', 'hill'])(
  'awards the shield exactly once to the first valid claimant (%s)',
  (firstFaction) => {
    const session = battle(contestedScenario());
    try {
      atImpact(session);
      const request = (factionId: string) => {
        const entityId = factionId === 'reed' ? RESERVE : hillReserve;
        const groupId = factionId === 'reed' ? RESERVE_GROUP : hillReserveGroup;
        return submit(
          session,
          `recover-${factionId}`,
          { kind: 'pick-up-shield', entityId, shieldId },
          groupId,
          factionId,
        );
      };
      const secondFaction = firstFaction === 'reed' ? 'hill' : 'reed';
      expect(request(firstFaction).status).toBe('accepted');
      expect(request(secondFaction).status).toBe('accepted');
      session.advanceTicks(1);
      expect(session.observe('reed').shieldPickups?.map(({ entityId }) => entityId)).toEqual([
        RESERVE,
      ]);
      expect(session.observe('hill').shieldPickups?.map(({ entityId }) => entityId)).toEqual([
        hillReserve,
      ]);
      const outcomes = session.advanceTicks(17);
      expect(outcomes).toMatchObject([
        { commandId: `recover-${firstFaction}`, status: 'executed', executeTick: recoveredTick },
        {
          commandId: `recover-${secondFaction}`,
          status: 'cancelled',
          reason: 'shield-unavailable',
          cancelledTick: recoveredTick,
        },
      ]);
      const reedHasShield = warrior(session).equipment?.shieldMissing !== true;
      const hillHasShield = warrior(session, hillReserve, 'hill').equipment?.shieldMissing !== true;
      expect([reedHasShield, hillHasShield]).toEqual([
        firstFaction === 'reed',
        firstFaction === 'hill',
      ]);
      matchReplay(session);
    } finally {
      session.dispose();
    }
  },
);

it('cancels at battle end and clears the private pickup record', () => {
  const scenario = createShieldPickupScenario();
  scenario.skirmish!.timeLimitTicks = 30;
  scenario.skirmish!.breakGraceTicks = 30;
  const session = battle(scenario);
  try {
    const shield = atImpact(session);
    session.advanceTicks(6);
    expect(submit(session, 'recover').status).toBe('accepted');
    expect(session.advanceTicks(15)).toContainEqual(
      expect.objectContaining({ status: 'cancelled', cancelledTick: 30, reason: 'battle-ended' }),
    );
    expect(session.observe('reed').shieldPickups).toEqual([]);
    expect(session.observe('reed').groundShields).toEqual([shield]);
    expect(warrior(session).equipment?.shieldMissing).toBe(true);
    matchReplay(session);
  } finally {
    session.dispose();
  }
});

it('releases the same physical identifier after the shield changes hands', () => {
  const scenario = createShieldPickupScenario();
  const reserve = scenario.entities.find(({ entityId }) => entityId === RESERVE)!;
  reserve.condition!.wounds.push({
    woundId: 'earlier-claimant-shield-arm-bruise',
    kind: 'blunt',
    region: 'left-arm',
    severity: 0.34,
  });
  const attacker = scenario.entities.find(({ entityId }) => entityId === hillReserve)!;
  attacker.positionMeters = { x: -0.95, y: 0, z: -0.77 };
  attacker.facingRadians = Math.atan2(0.95, -0.18);
  scenario.groups.find(({ groupId }) => groupId === hillReserveGroup)!.initialEngagementStance =
    'remain-passive';
  const session = battle(scenario);
  try {
    const shield = atImpact(session);
    expect(submit(session, 'recover').status).toBe('accepted');
    session.advanceTicks(recoveredTick - impactTick);
    expect(warrior(session).equipment?.shieldMissing).toBeUndefined();
    expect(session.observe('reed').groundShields).toEqual([]);
    session.advanceTicks(3);
    expect(
      submit(session, 'flank-claimant', { kind: 'engage' }, hillReserveGroup, 'hill').status,
    ).toBe('accepted');
    session.advanceTicks(9);
    expect(session.observe('hill').meleeEvents).toContainEqual(
      expect.objectContaining({
        tick: 39,
        attackerId: hillReserve,
        targetId: RESERVE,
        region: 'left-arm',
        result: 'hit',
      }),
    );
    expect(warrior(session).equipment?.shieldMissing).toBe(true);
    expect(session.observe('reed').groundShields).toEqual([
      { ...shield, droppedTick: 39, positionMeters: reserve.positionMeters },
    ]);
    matchReplay(session);
  } finally {
    session.dispose();
  }
});

it('keeps new order fields, authored absence and projection scoped to the opt-in rule', () => {
  expect(parseScenario(createShieldPickupScenario())).toBeDefined();
  const old = battle(createShieldDropScenario());
  const fresh = battle();
  try {
    expect(submit(old, 'unsupported')).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    const legacy = createShieldDropScenario();
    legacy.entities[0].equipment!.shieldMissing = true;
    expect(() => parseScenario(legacy)).toThrow();
    expect(() => parseFactionObservation({ ...old.observe('reed'), shieldPickups: [] })).toThrow();
    const missing = fresh.observe('reed');
    delete missing.shieldPickups;
    expect(() => parseFactionObservation(missing)).toThrow();
    const command = {
      schemaVersion: 1,
      battleId,
      commandId: 'recover',
      issuerFactionId: 'reed',
      groupId: RESERVE_GROUP,
      groupRevision: 1,
      order: pickup,
    };
    expect(parseCommand(command).order).toEqual(pickup);
    expect(() =>
      parseCommand({ ...command, order: { kind: 'pick-up-shield', entityId: RESERVE } }),
    ).toThrow();
    expect(() =>
      parseCommand({ ...command, order: { ...pickup, weaponId: 'unexpected' } }),
    ).toThrow();
    atImpact(fresh);
    expect(submit(fresh, 'another-group', pickup, ENGAGEMENT_DEFENDER_GROUP_ID)).toMatchObject({
      status: 'rejected',
      reason: 'shield-unavailable',
    });
  } finally {
    old.dispose();
    fresh.dispose();
  }
});
