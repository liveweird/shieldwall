import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  type Command,
  type CommandOrder,
  type EngagementStance,
  type LivingEntity,
} from '../../packages/contracts/src/index.js';
import { createShieldwallScenario } from '../../packages/simulation/src/demoScenario.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
  type EngagementStanceLayout,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function duel(stance?: EngagementStance, layout?: EngagementStanceLayout): BattleSession {
  return new BattleSession(
    'engagement-stance-test',
    createEngagementStanceScenario(stance, layout),
    createRapierSpatialQueries,
  );
}

function defender(session: BattleSession): LivingEntity {
  return session
    .observe('reed')
    .ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
}

function submit(session: BattleSession, commandId: string, order: CommandOrder) {
  const command: Command = {
    schemaVersion: 1,
    battleId: 'engagement-stance-test',
    commandId,
    issuerFactionId: 'reed',
    groupId: ENGAGEMENT_DEFENDER_GROUP_ID,
    groupRevision: 1,
    order,
  };
  return session.submit('reed', command);
}

describe('L13 engagement stances', () => {
  it.each([
    ['engage-at-will', 'attack-on-sight', 'engage-at-will', 'wind-up'],
    ['engage-when-attacked', 'attack-when-engaged', 'engage-at-will', 'ready'],
    ['preserve-formation', 'attack-on-sight', 'preserve-formation', 'wind-up'],
  ] as const)('sets both axes of %s before the next decision', (mode, stance, policy, phase) => {
    const session = duel('remain-passive', 'idle');
    try {
      expect(submit(session, 'set-mode', { kind: 'set-engagement-mode', mode }).status).toBe(
        'accepted',
      );
      expect(session.observe('reed').ownGroups[0].engagementStance).toBe('remain-passive');
      expect(session.advanceTicks(1)).toMatchObject([
        { commandId: 'set-mode', status: 'executed' },
      ]);
      expect(session.observe('reed').ownGroups[0]).toMatchObject({
        engagementStance: stance,
        combatFormation: policy,
        activeOrder: { kind: 'hold' },
      });
      expect(defender(session).meleeState?.phase).toBe(phase);
      expect(defender(session).positionMeters).toEqual({ x: 0, y: 0, z: 0 });
      if (mode === 'engage-when-attacked') {
        expect(submit(session, 'explicit-attack', { kind: 'engage' }).status).toBe('accepted');
        session.advanceTicks(1);
        expect(defender(session).meleeState?.phase).toBe('wind-up');
      }
    } finally {
      session.dispose();
    }
  });

  it('resolves preset and single-axis changes in sequence without replacing queued Move', () => {
    const session = duel('remain-passive', 'idle');
    try {
      const move: Extract<CommandOrder, { kind: 'move' }> = {
        kind: 'move',
        destinationMeters: { x: 0, z: -5 },
        remainingWaypointsMeters: [{ x: 2, z: -6 }],
      };
      const submitOrder = (commandId: string, order: CommandOrder) =>
        expect(submit(session, commandId, order).status).toBe('accepted');
      submitOrder('march', move);
      submitOrder('old-formation', { kind: 'set-combat-formation', policy: 'preserve-formation' });
      submitOrder('earlier-mode', { kind: 'set-engagement-mode', mode: 'preserve-formation' });
      submitOrder('latest-mode', { kind: 'set-engagement-mode', mode: 'engage-when-attacked' });
      submitOrder('legacy-stance', { kind: 'set-engagement-stance', stance: 'remain-passive' });
      expect(session.advanceTicks(1).map(({ commandId, status }) => [commandId, status])).toEqual([
        ['march', 'executed'],
        ['old-formation', 'executed'],
        ['latest-mode', 'executed'],
        ['legacy-stance', 'executed'],
      ]);
      expect(session.observe('reed').ownGroups[0]).toMatchObject({
        engagementStance: 'remain-passive',
        combatFormation: 'engage-at-will',
        activeOrder: move,
        movement: { status: 'moving', commandId: 'march' },
      });
      submitOrder('preset-during-march', {
        kind: 'set-engagement-mode',
        mode: 'preserve-formation',
      });
      session.advanceTicks(1);
      expect(session.observe('reed').ownGroups[0]).toMatchObject({
        engagementStance: 'attack-on-sight',
        combatFormation: 'preserve-formation',
        activeOrder: move,
        movement: { status: 'moving', commandId: 'march' },
      });
      const trace = session.exportTrace();
      expect(
        trace.commands.find(({ command }) => command.commandId === 'earlier-mode')?.outcome,
      ).toMatchObject({ status: 'cancelled', reason: 'superseded' });
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    } finally {
      session.dispose();
    }
  });

  it('keeps combat formation controls available when automatic engagement modes are unsupported', () => {
    const session = new BattleSession(
      'shieldwall-modes',
      createShieldwallScenario(),
      createRapierSpatialQueries,
    );
    try {
      const command = {
        schemaVersion: 1,
        battleId: session.battleId,
        issuerFactionId: 'reed',
        groupId: 'reed-wall',
        groupRevision: 1,
      } as const;
      expect(
        session.submit('reed', {
          ...command,
          commandId: 'unsupported-mode',
          order: { kind: 'set-engagement-mode', mode: 'preserve-formation' },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      expect(
        session.submit('reed', {
          ...command,
          commandId: 'legacy-formation',
          order: { kind: 'set-combat-formation', policy: 'preserve-formation' },
        }).status,
      ).toBe('accepted');
    } finally {
      session.dispose();
    }
  });

  it('reacts to a personally observed wind-up before the first hit and keeps Hold fixed', () => {
    const session = duel();
    try {
      const position = defender(session).positionMeters;
      session.advanceTicks(1);
      expect(defender(session).meleeState?.phase).toBe('ready');
      expect(
        session
          .observe('hill')
          .ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)?.meleeState
          ?.phase,
      ).toBe('wind-up');
      session.advanceTicks(1);
      expect(defender(session).meleeState).toMatchObject({ phase: 'wind-up', phaseStartedTick: 2 });
      expect(defender(session).condition?.wounds).toEqual([]);
      expect(defender(session).positionMeters).toEqual(position);
      const group = parseFactionObservation(session.observe('reed')).ownGroups[0];
      expect(group.activeOrder.kind).toBe('hold');
      expect(group.engagementStance).toBe('attack-when-engaged');
      expect(group.formation?.stance).toBe('shieldwall');
    } finally {
      session.dispose();
    }
  });

  it('initiates against idle enemies only in Attack on sight', () => {
    const sight = duel('attack-on-sight', 'idle');
    const engaged = duel('attack-when-engaged', 'idle');
    const passive = duel('remain-passive', 'idle');
    try {
      for (const session of [sight, engaged, passive]) session.advanceTicks(1);
      expect(defender(sight).meleeState?.phase).toBe('wind-up');
      expect(defender(sight).positionMeters).toEqual({ x: 0, y: 0, z: 0 });
      expect(defender(engaged).meleeState?.phase).toBe('ready');
      expect(defender(passive).meleeState?.phase).toBe('ready');
    } finally {
      for (const session of [sight, engaged, passive]) session.dispose();
    }
  });

  it.each(['rear', 'screen'] as const)(
    'leaves a %s opponent outside personal detection',
    (layout) => {
      const session = duel('attack-on-sight', layout);
      try {
        expect(
          session
            .observe('reed')
            .enemyContacts.some(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID),
        ).toBe(layout === 'rear');
        session.advanceTicks(6);
        expect(defender(session).meleeState?.phase).toBe('ready');
      } finally {
        session.dispose();
      }
    },
  );

  it('allows physical shield interceptions while passive, until explicitly ordered to engage', () => {
    const session = duel('remain-passive', 'front');
    try {
      session.advanceTicks(24);
      expect(defender(session).shieldBraced).toBe(true);
      expect(defender(session).meleeState?.phase).toBe('ready');
      expect(session.observe('reed').meleeEvents).toEqual(
        expect.arrayContaining([expect.objectContaining({ result: 'shield-block' })]),
      );
      expect(submit(session, 'explicit-attack', { kind: 'engage' })).toMatchObject({
        status: 'accepted',
      });
      session.advanceTicks(2);
      expect(defender(session).meleeState?.phase).toBe('wind-up');
      expect(session.observe('reed').ownGroups[0].engagementStance).toBe('remain-passive');
    } finally {
      session.dispose();
    }
  });

  it('applies stance and withdrawal independently in the same tick', () => {
    const session = duel();
    try {
      expect(
        submit(session, 'withdraw', {
          kind: 'move',
          style: 'withdraw',
          destinationMeters: { x: 0, z: -5 },
        }),
      ).toMatchObject({ status: 'accepted' });
      expect(
        submit(session, 'stance', { kind: 'set-engagement-stance', stance: 'attack-on-sight' }),
      ).toMatchObject({ status: 'accepted' });
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({ commandId: 'withdraw', status: 'executed' }),
        expect.objectContaining({ commandId: 'stance', status: 'executed' }),
      ]);
      const group = session.observe('reed').ownGroups[0];
      expect(group).toMatchObject({
        engagementStance: 'attack-on-sight',
        activeOrder: { kind: 'move', style: 'withdraw' },
        movement: { status: 'moving', commandId: 'withdraw' },
      });
      session.advanceTicks(10);
      expect(defender(session).meleeState?.phase).toBe('ready');
      expect(defender(session).positionMeters.z).toBeLessThan(0);
      const trace = session.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    } finally {
      session.dispose();
    }
  });

  it('can defend with a depleted bowman’s sidearm and can shoot at distance on sight', () => {
    const depleted = duel('attack-when-engaged', 'depleted');
    const distant = duel('attack-on-sight', 'bow');
    try {
      depleted.advanceTicks(2);
      expect(defender(depleted)).toMatchObject({
        weaponState: { mode: 'melee' },
        meleeState: { phase: 'wind-up' },
        ammunition: { arrowsRemaining: 0 },
      });
      distant.advanceTicks(150);
      expect(defender(distant).ammunition?.arrowsRemaining).toBeLessThan(3);
      expect(defender(distant).positionMeters).toEqual({ x: 0, y: 0, z: 0 });
    } finally {
      depleted.dispose();
      distant.dispose();
    }
  });

  it.each(['shaken', 'routing'] as const)(
    'keeps %s defenders from starting an attack',
    (status) => {
      const session = duel('attack-on-sight');
      try {
        const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
        entityById.get(ENGAGEMENT_DEFENDER_ID)!.moraleState!.status = status;
        session.advanceTicks(2);
        expect(defender(session).meleeState?.phase).toBe('ready');
      } finally {
        session.dispose();
      }
    },
  );
});
