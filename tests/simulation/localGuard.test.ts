import { beforeAll, describe, expect, it } from 'vitest';
import type { Command, CommandOrder, Scenario } from '../../packages/contracts/src/index.js';
import { localGuardRun, runHeadless } from '../../packages/simulation/src/headless.js';
import {
  LOCAL_GUARD_TURN_RADIANS,
  LOCAL_GUARD_WARNING_TICKS,
} from '../../packages/simulation/src/localGuard.js';
import {
  createLocalGuardScenario,
  LOCAL_GUARD_ATTACKER_GROUP_ID,
  LOCAL_GUARD_ATTACKER_ID,
  LOCAL_GUARD_DEFENDER_ID,
  LOCAL_GUARD_GROUP_ID,
  LOCAL_GUARD_LAYOUTS,
  LOCAL_GUARD_LEFT_ID,
  LOCAL_GUARD_RIGHT_ID,
} from '../../packages/simulation/src/localGuardScenario.js';
import { shieldContact } from '../../packages/simulation/src/meleeGeometry.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function battle(scenario: Scenario): BattleSession {
  return new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
}

function warrior(session: BattleSession, entityId = LOCAL_GUARD_DEFENDER_ID) {
  return session.observe('reed').ownEntities.find((entity) => entity.entityId === entityId)!;
}

function order(
  session: BattleSession,
  factionId: string,
  groupId: string,
  action: CommandOrder,
): Command {
  return {
    schemaVersion: 1,
    battleId: session.battleId,
    commandId: `${groupId}-${action.kind}`,
    issuerFactionId: factionId,
    groupId,
    groupRevision: 1,
    order: action,
  };
}

function turnBetween(before: number, after: number): number {
  return Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before)));
}

describe('L13c local shield guard', () => {
  it.each(LOCAL_GUARD_LAYOUTS)('exactly replays the matched %s guard drill', (layout) => {
    const trace = runHeadless(localGuardRun(layout), createRapierSpatialQueries);
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
      const defender = warrior(replay);
      if (layout.startsWith('side'))
        expect(defender.facingRadians).toBeCloseTo(Math.atan2(1.8, 0.1));
      else if (layout === 'rear-warning') expect(defender.facingRadians).toBeCloseTo(Math.PI);
      else expect(defender.facingRadians).toBe(0);
      if (layout.endsWith('-line'))
        expect(warrior(replay, LOCAL_GUARD_LEFT_ID).shieldBraced).toBe(true);
    } finally {
      replay.dispose();
    }
  });

  it('turns only within the per-tick allowance and loses actual frontal shield interception', () => {
    const session = battle(createLocalGuardScenario('side-lone'));
    const frontalContact = { from: { x: 0, y: 1.16, z: 1.5 }, to: { x: 0, y: 1.16, z: 0 } };
    try {
      expect(shieldContact(frontalContact, warrior(session))).toBeDefined();
      for (let tick = 0; tick < 30; tick++) {
        const before = warrior(session).facingRadians;
        session.advanceTicks(1);
        expect(turnBetween(before, warrior(session).facingRadians)).toBeLessThanOrEqual(
          LOCAL_GUARD_TURN_RADIANS + 1e-10,
        );
      }
      const guard = warrior(session);
      expect(guard.shieldBraced).toBe(false);
      expect(shieldContact(frontalContact, guard)).toBeUndefined();
      expect(guard.positionMeters).toMatchObject({ x: 0, z: 0 });
    } finally {
      session.dispose();
    }
  });

  it('never tracks an unseen approaching body behind a lone defender', () => {
    const scenario = createLocalGuardScenario('rear-lone');
    scenario.entities.find(
      ({ entityId }) => entityId === LOCAL_GUARD_ATTACKER_ID,
    )!.positionMeters.z = -5;
    const session = battle(scenario);
    try {
      expect(
        session.submit(
          'hill',
          order(session, 'hill', LOCAL_GUARD_ATTACKER_GROUP_ID, {
            kind: 'move',
            destinationMeters: { x: 0, z: -1.6 },
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      session.advanceTicks(90);
      expect(session.observe('hill').ownEntities[0].positionMeters.z).toBeCloseTo(-1.6);
      expect(session.observe('reed').enemyContacts).toEqual([]);
      expect(warrior(session)).toMatchObject({ facingRadians: 0, shieldBraced: true });
    } finally {
      session.dispose();
    }
  });

  it('waits for the local warning, preserves another ally’s frontage, and cannot relay through a screen', () => {
    const open = battle(createLocalGuardScenario('rear-warning'));
    const screenedScenario = createLocalGuardScenario('rear-warning');
    screenedScenario.obstacles = [
      {
        obstacleId: 'guard-warning-screen',
        boundsMeters: { minX: 0.4, maxX: 0.52, minZ: -0.13, maxZ: 0.13 },
        heightMeters: 3,
      },
    ];
    const screened = battle(screenedScenario);
    try {
      open.advanceTicks(LOCAL_GUARD_WARNING_TICKS);
      expect(warrior(open).facingRadians).toBe(0);
      open.advanceTicks(1);
      expect(warrior(open).facingRadians).toBeCloseTo(LOCAL_GUARD_TURN_RADIANS);
      open.advanceTicks(45);
      screened.advanceTicks(52);
      expect(warrior(open)).toMatchObject({ facingRadians: Math.PI, shieldBraced: false });
      expect(warrior(open, LOCAL_GUARD_LEFT_ID)).toMatchObject({
        facingRadians: 0,
        shieldBraced: true,
      });
      expect(warrior(open, LOCAL_GUARD_RIGHT_ID).facingRadians).toBe(Math.PI);
      expect(
        screened
          .observe('reed')
          .enemyContacts.some(({ entityId }) => entityId === LOCAL_GUARD_ATTACKER_ID),
      ).toBe(true);
      expect(warrior(screened)).toMatchObject({ facingRadians: 0, shieldBraced: true });
    } finally {
      screened.dispose();
      open.dispose();
    }
  });

  it('keeps a shieldwall withdrawal and a committed strike in control of facing', () => {
    const retreat = battle(createLocalGuardScenario('side-lone', 'attack-on-sight'));
    const combatScenario = createLocalGuardScenario('side-lone', 'attack-on-sight');
    const side = combatScenario.entities.find(
      ({ entityId }) => entityId === LOCAL_GUARD_ATTACKER_ID,
    )!;
    side.positionMeters.x = 1.03;
    const front = {
      ...structuredClone(side),
      entityId: 'hill-guard-committed-target',
      positionMeters: { x: 0, y: 0, z: 0.9 },
      facingRadians: Math.PI,
    };
    combatScenario.entities.push(front);
    combatScenario.groups.push({
      groupId: 'hill-guard-committed-target-group',
      factionId: 'hill',
      memberIds: [front.entityId],
      initialEngagementStance: 'remain-passive',
    });
    const combat = battle(combatScenario);
    try {
      expect(
        retreat.submit(
          'reed',
          order(retreat, 'reed', LOCAL_GUARD_GROUP_ID, {
            kind: 'move',
            style: 'withdraw',
            destinationMeters: { x: 0, z: -3 },
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      retreat.advanceTicks(20);
      expect(warrior(retreat)).toMatchObject({ facingRadians: 0, shieldBraced: true });
      expect(warrior(retreat).positionMeters.z).toBeLessThan(0);

      combat.advanceTicks(1);
      expect(warrior(combat).meleeState?.phase).toBe('wind-up');
      expect(
        combat.submit(
          'hill',
          order(combat, 'hill', LOCAL_GUARD_ATTACKER_GROUP_ID, {
            kind: 'move',
            destinationMeters: { x: 0.73, z: 0.1 },
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      combat.advanceTicks(5);
      expect(
        combat.observe('hill').ownEntities.find(({ entityId }) => entityId === side.entityId)!
          .positionMeters.x,
      ).toBeLessThan(0.9);
      expect(warrior(combat).meleeState?.phase).toBe('wind-up');
      expect(warrior(combat).facingRadians).toBe(0);
    } finally {
      retreat.dispose();
      combat.dispose();
    }
  });

  it('leaves passive Hold and an active Move in control', () => {
    const passive = battle(createLocalGuardScenario('side-lone', 'remain-passive'));
    const moving = battle(createLocalGuardScenario('side-lone'));
    try {
      passive.advanceTicks(20);
      expect(warrior(passive)).toMatchObject({ facingRadians: 0, shieldBraced: true });
      expect(
        moving.submit(
          'reed',
          order(moving, 'reed', LOCAL_GUARD_GROUP_ID, {
            kind: 'move',
            destinationMeters: { x: 0, z: -3 },
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      moving.advanceTicks(20);
      expect(warrior(moving).facingRadians).toBe(Math.PI);
      expect(warrior(moving).positionMeters.z).toBeLessThan(0);
    } finally {
      moving.dispose();
      passive.dispose();
    }
  });
});
