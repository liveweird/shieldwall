import { beforeAll, describe, expect, it } from 'vitest';
import type { Command, CommandOrder, LivingEntity } from '../../packages/contracts/src/index.js';
import {
  COURIER_COMMANDER_GROUP_ID,
  COURIER_COMMANDER_ID,
  COURIER_DRILL_DESTINATION,
  COURIER_MUSTER_DESTINATION,
  COURIER_REASSIGN_DESTINATION,
  COURIER_RECEIVER_GROUP_ID,
  COURIER_RUNNER_GROUP_ID,
  COURIER_RUNNER_ID,
  createCourierLifecycleScenario,
} from '../../packages/simulation/src/courierYardScenario.js';
import { courierLifecycleRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function command(
  battleId: string,
  commandId: string,
  groupId: string,
  order: CommandOrder,
  delivery?: 'courier',
): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
    ...(delivery ? { delivery } : {}),
  };
}

function createSession(battleId: string): BattleSession {
  return new BattleSession(battleId, createCourierLifecycleScenario(), createRapierSpatialQueries);
}

function firstPacket(session: BattleSession): Command {
  return command(
    session.battleId,
    'first-packet',
    COURIER_RECEIVER_GROUP_ID,
    { kind: 'move', destinationMeters: COURIER_DRILL_DESTINATION },
    'courier',
  );
}

function ownOrder(session: BattleSession, groupId: string) {
  return session.observe('reed').ownGroups.find((group) => group.groupId === groupId)?.activeOrder;
}

function position(session: BattleSession, entityId: string) {
  return session.observe('reed').ownEntities.find((entity) => entity.entityId === entityId)!
    .positionMeters;
}

describe('L06 courier lifecycle', () => {
  it('physically returns, reopens voice, and reserves the runner until a fresh handoff', () => {
    const specification = courierLifecycleRun('return');
    const [first, voice, second] = specification.commands!;
    const session = createSession(specification.battleId);
    try {
      expect(session.submit('reed', first.command)).toMatchObject({ status: 'accepted' });
      expect(session.advanceTicks(289)).toEqual([
        expect.objectContaining({
          commandId: 'first-packet',
          status: 'executed',
          executeTick: 289,
        }),
      ]);
      const received = session.observe('reed').courierDeliveries![0];
      expect(received).toMatchObject({ status: 'delivered', finishedTick: 289 });
      expect(session.observe('reed').courierReturn).toMatchObject({
        commandId: 'first-packet',
        status: 'returning',
        target: 'commander',
        startTick: 289,
        deadlineTick: 1_188,
      });
      expect(session.observe('hill').courierReturn).toBeUndefined();
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'late-recall', COURIER_COMMANDER_GROUP_ID, {
            kind: 'cancel-delivery',
            targetCommandId: first.command.commandId,
          }),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'delivery-unavailable' });
      const turnPosition = position(session, COURIER_RUNNER_ID);
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'manual-return', COURIER_RUNNER_GROUP_ID, { kind: 'hold' }),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'courier-busy' });
      session.advanceTicks(voice.receivedTick - session.tick);
      expect(session.submit('reed', voice.command)).toMatchObject({ status: 'accepted' });
      expect(
        session.submit('reed', { ...second.command, commandId: 'early-second-packet' }),
      ).toMatchObject({ status: 'rejected', reason: 'courier-busy' });
      expect(session.advanceTicks(30)).toEqual([
        expect.objectContaining({ commandId: 'voice-during-return', status: 'executed' }),
      ]);
      expect(position(session, COURIER_RUNNER_ID).z).toBeGreaterThan(turnPosition.z);
      expect(session.observe('reed').courierReturn?.status).toBe('returning');
      expect(session.advanceTicks(second.receivedTick - session.tick)).toEqual([]);
      expect(session.observe('reed').courierReturn?.status).toBe('returned');
      expect(ownOrder(session, COURIER_RUNNER_GROUP_ID)).toEqual({ kind: 'hold' });
      expect(session.submit('reed', second.command)).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      expect(session.observe('reed').courierDeliveries).toEqual([
        received,
        expect.objectContaining({ commandId: 'second-packet', status: 'outbound', startTick: 601 }),
      ]);
      expect(session.advanceTicks(400)).toEqual([
        expect.objectContaining({ commandId: 'second-packet', status: 'executed' }),
      ]);
      expect(ownOrder(session, COURIER_RECEIVER_GROUP_ID)).toEqual({
        kind: 'move',
        destinationMeters: COURIER_REASSIGN_DESTINATION,
      });
      expect(session.submit('reed', first.command)).toMatchObject({
        status: 'executed',
        executeTick: 289,
      });
      expect(session.observe('reed').courierDeliveries![0]).toEqual(received);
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

  it.each(['move first', 'recall first'])(
    'recalls a packet before its same-tick receipt and keeps the commander moving with %s',
    (submissionOrder) => {
      const session = createSession('courier-recall-on-receipt');
      try {
        const first = firstPacket(session);
        session.submit('reed', first);
        session.advanceTicks(288);
        const commanderMove = { kind: 'move', destinationMeters: { x: 5, z: 9 } } as const;
        const move = command(
          session.battleId,
          'moving-command',
          COURIER_COMMANDER_GROUP_ID,
          commanderMove,
        );
        const recall = command(session.battleId, 'recall-packet', COURIER_COMMANDER_GROUP_ID, {
          kind: 'cancel-delivery',
          targetCommandId: first.commandId,
        });
        const moveFirst = submissionOrder === 'move first';
        for (const order of moveFirst ? [move, recall] : [recall, move]) {
          expect(session.submit('reed', order)).toMatchObject({
            status: 'accepted',
            executeTick: 289,
          });
        }
        const moveOutcome = expect.objectContaining({
          commandId: move.commandId,
          status: 'executed',
        });
        const recallOutcomes = [
          expect.objectContaining({
            commandId: first.commandId,
            status: 'cancelled',
            reason: 'delivery-cancelled',
          }),
          expect.objectContaining({ commandId: recall.commandId, status: 'executed' }),
        ];
        expect(session.advanceTicks(1)).toEqual(
          moveFirst ? [moveOutcome, ...recallOutcomes] : [...recallOutcomes, moveOutcome],
        );
        expect(ownOrder(session, COURIER_RECEIVER_GROUP_ID)).toEqual({ kind: 'hold' });
        expect(ownOrder(session, COURIER_COMMANDER_GROUP_ID)).toEqual(commanderMove);
        expect(session.submit('reed', { ...recall, commandId: 'recall-again' })).toMatchObject({
          status: 'rejected',
          reason: 'delivery-unavailable',
        });
        expect(session.advanceTicks(180)).toEqual([]);
        expect(session.observe('reed').courierReturn).toMatchObject({
          status: 'returning',
          destinationMeters: { z: 9 },
        });
        const commander = position(session, COURIER_COMMANDER_ID);
        const destination = session.observe('reed').courierReturn!.destinationMeters;
        expect(destination.x).toBeGreaterThan(4);
        expect(Math.hypot(destination.x - commander.x, destination.z - commander.z)).toBeLessThan(
          1,
        );
        session.advanceTicks(300);
        expect(session.observe('reed').courierReturn?.status).toBe('returned');
        const runner = position(session, COURIER_RUNNER_ID);
        expect(runner.z).toBeGreaterThan(0.55);
        expect(Math.hypot(runner.x - commander.x, runner.z - commander.z)).toBeLessThanOrEqual(2);
        expect(session.observe('reed').courierDeliveries).toEqual([
          expect.objectContaining({ status: 'cancelled', finishedTick: 289 }),
        ]);
      } finally {
        session.dispose();
      }
    },
  );

  it('uses the frozen handoff point when the commander becomes unavailable', () => {
    const session = createSession('courier-return-to-handoff');
    try {
      session.submit('reed', firstPacket(session));
      session.advanceTicks(1);
      const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
      const commander = entityById.get(COURIER_COMMANDER_ID)!;
      commander.condition!.incapacitated = true;
      commander.positionMeters.x = 5;
      session.advanceTicks(288);
      const destinationMeters = { ...COURIER_MUSTER_DESTINATION, y: 0 };
      expect(session.observe('reed').courierReturn).toMatchObject({
        status: 'returning',
        target: 'handoff-point',
        destinationMeters,
      });
      session.advanceTicks(400);
      expect(session.observe('reed').courierReturn).toMatchObject({
        status: 'returned',
        target: 'handoff-point',
        destinationMeters,
      });
      const runner = position(session, COURIER_RUNNER_ID);
      expect(
        Math.hypot(runner.x - destinationMeters.x, runner.z - destinationMeters.z),
      ).toBeLessThanOrEqual(2);
      expect(
        session.submit('reed', { ...firstPacket(session), commandId: 'fresh-packet' }),
      ).toMatchObject({
        status: 'rejected',
        reason: 'commander-unavailable',
      });
    } finally {
      session.dispose();
    }
  });

  it('ends a blocked return at its deadline and requires a fresh physical handoff', () => {
    const session = createSession('courier-return-deadline');
    try {
      const first = firstPacket(session);
      session.submit('reed', first);
      session.advanceTicks(289);
      const returning = session.observe('reed').courierReturn!;
      const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
      const runner = entityById.get(COURIER_RUNNER_ID)!;
      const stoppedPosition = { ...runner.positionMeters };
      while (session.tick < returning.deadlineTick) {
        expect(session.advanceTicks(1)).toEqual([]);
        runner.positionMeters = { ...stoppedPosition };
      }
      expect(session.observe('reed').courierReturn).toMatchObject({
        status: 'failed',
        finishedTick: returning.deadlineTick,
      });
      expect(session.submit('reed', first)).toMatchObject({ status: 'executed', executeTick: 289 });
      expect(session.submit('reed', { ...first, commandId: 'without-new-handoff' })).toMatchObject({
        status: 'accepted',
      });
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({ status: 'cancelled', reason: 'delivery-unavailable' }),
      ]);
      expect(session.observe('reed').courierDeliveries).toHaveLength(1);
    } finally {
      session.dispose();
    }
  });

  it('exports the scheduled recall and reassignment with exact replay', () => {
    const trace = runHeadless(courierLifecycleRun('recall'), createRapierSpatialQueries);
    expect(trace.commands.map(({ outcome }) => outcome)).toEqual([
      expect.objectContaining({
        status: 'cancelled',
        cancelledTick: 121,
        reason: 'delivery-cancelled',
      }),
      expect.objectContaining({ status: 'executed', executeTick: 121 }),
      expect.objectContaining({ status: 'executed', executeTick: 170 }),
      expect.objectContaining({ status: 'executed', executeTick: 880 }),
    ]);
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
  });
});
