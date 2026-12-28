import { beforeAll, describe, expect, it } from 'vitest';
import type {
  Command,
  CommandOrder,
  LivingEntity,
  Scenario,
} from '../../packages/contracts/src/index.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createVoiceYardScenario,
  VOICE_COMMANDER_GROUP_ID,
  VOICE_COMMANDER_ID,
  VOICE_DRILL_DESTINATION,
  VOICE_RECEIVER_GROUP_ID,
  VOICE_RESERVE_GROUP_ID,
} from '../../packages/simulation/src/voiceYardScenario.js';

beforeAll(initializeRapier);

function battle(id: string, scenario: Scenario = createVoiceYardScenario()): BattleSession {
  return new BattleSession(id, scenario, createRapierSpatialQueries);
}

function command(
  battleId: string,
  commandId: string,
  groupId: string,
  order: CommandOrder,
  issuerFactionId = 'reed',
): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId,
    groupId,
    groupRevision: 1,
    order,
  };
}

function remoteMove(battleId: string, commandId: string, groupId = VOICE_RECEIVER_GROUP_ID) {
  return command(battleId, commandId, groupId, {
    kind: 'move',
    destinationMeters: VOICE_DRILL_DESTINATION,
  });
}

function group(session: BattleSession, groupId = VOICE_RECEIVER_GROUP_ID) {
  return session.observe('reed').ownGroups.find((candidate) => candidate.groupId === groupId)!;
}

describe('L06 authoritative voice order delivery', () => {
  it('samples thirty ticks, installs at the deadline, and moves on the following tick', () => {
    const session = battle('voice-clear');
    try {
      expect(session.submit('reed', remoteMove(session.battleId, 'remote-move'))).toMatchObject({
        status: 'accepted',
        executeTick: 1,
      });
      session.advanceTicks(1);
      expect(session.observe('reed').orderDeliveries).toEqual([
        expect.objectContaining({
          commandId: 'remote-move',
          recipientGroupId: VOICE_RECEIVER_GROUP_ID,
          receiverEntityId: 'reed-line-leader',
          startTick: 1,
          deadlineTick: 30,
          status: 'speaking',
        }),
      ]);
      expect(group(session).activeOrder).toEqual({ kind: 'hold' });

      session.advanceTicks(28);
      const beforeDelivery = session
        .observe('reed')
        .ownEntities.find(({ entityId }) => entityId === 'reed-line-leader')!.positionMeters;
      expect(session.commandOutcomes('reed')[0].status).toBe('accepted');
      session.advanceTicks(1);

      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        commandId: 'remote-move',
        status: 'executed',
        executeTick: 30,
      });
      expect(session.observe('reed').orderDeliveries?.[0]).toMatchObject({
        status: 'delivered',
        finishedTick: 30,
      });
      expect(group(session).activeOrder).toMatchObject({ kind: 'move' });
      expect(
        session.observe('reed').ownEntities.find(({ entityId }) => entityId === 'reed-line-leader')!
          .positionMeters,
      ).toEqual(beforeDelivery);

      session.advanceTicks(1);
      expect(
        session.observe('reed').ownEntities.find(({ entityId }) => entityId === 'reed-line-leader')!
          .positionMeters.x,
      ).toBeGreaterThan(beforeDelivery.x);
    } finally {
      session.dispose();
    }
  });

  it.each(['rain', 'screen'] as const)(
    'retains the recipient order after a continuously masked %s delivery',
    (layout) => {
      const session = battle(`voice-${layout}`, createVoiceYardScenario(layout));
      try {
        session.submit('reed', remoteMove(session.battleId, `masked-${layout}`));
        session.advanceTicks(30);
        expect(session.commandOutcomes('reed')[0]).toMatchObject({
          status: 'cancelled',
          cancelledTick: 30,
          reason: 'delivery-failed',
        });
        expect(session.observe('reed').orderDeliveries?.[0]).toMatchObject({
          status: 'failed',
          finishedTick: 30,
        });
        expect(group(session).activeOrder).toEqual({ kind: 'hold' });
      } finally {
        session.dispose();
      }
    },
  );

  it('delivers through heavy rain when the entire utterance begins inside the reduced range', () => {
    const scenario = createVoiceYardScenario('rain');
    scenario.entities.find(({ entityId }) => entityId === VOICE_COMMANDER_ID)!.positionMeters.z = 0;
    const session = battle('voice-rain-close', scenario);
    try {
      session.submit('reed', remoteMove(session.battleId, 'rain-close'));
      session.advanceTicks(30);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'executed',
        executeTick: 30,
      });
      expect(session.observe('reed').orderDeliveries?.[0].status).toBe('delivered');
    } finally {
      session.dispose();
    }
  });

  it.each([
    [VOICE_COMMANDER_ID, 'commander-unavailable'],
    ['reed-line-leader', 'receiver-unavailable'],
  ] as const)('cancels immediately when %s loses eligibility', (entityId, reason) => {
    const session = battle(`voice-ineligible-${entityId}`);
    try {
      session.submit('reed', remoteMove(session.battleId, 'ineligible'));
      session.advanceTicks(1);
      const state = session as unknown as { entityById: Map<string, LivingEntity> };
      state.entityById.get(entityId)!.condition!.incapacitated = true;
      session.advanceTicks(1);

      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'cancelled',
        cancelledTick: 2,
        reason,
      });
      expect(session.observe('reed').orderDeliveries?.[0]).toMatchObject({
        status: 'cancelled',
        finishedTick: 2,
      });
      expect(group(session).activeOrder).toEqual({ kind: 'hold' });
    } finally {
      session.dispose();
    }
  });

  it('allows same-recipient replacement but rejects a different recipient while speaking', () => {
    const session = battle('voice-replacement');
    try {
      session.submit('reed', remoteMove(session.battleId, 'first'));
      session.advanceTicks(1);

      expect(
        session.submit('reed', remoteMove(session.battleId, 'busy', VOICE_RESERVE_GROUP_ID)),
      ).toMatchObject({ status: 'rejected', reason: 'commander-busy' });
      expect(session.submit('reed', remoteMove(session.battleId, 'replacement'))).toMatchObject({
        status: 'accepted',
        executeTick: 2,
      });
      expect(session.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: 'first',
            status: 'cancelled',
            reason: 'superseded',
          }),
        ]),
      );
      expect(session.observe('reed').orderDeliveries?.[0]).toMatchObject({
        commandId: 'first',
        status: 'cancelled',
        finishedTick: 1,
      });

      session.advanceTicks(30);
      expect(session.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: 'replacement',
            status: 'executed',
            executeTick: 31,
          }),
        ]),
      );
    } finally {
      session.dispose();
    }
  });

  it('cancels explicitly before deadline and leaves the recipient holding', () => {
    const session = battle('voice-cancel');
    try {
      session.submit('reed', remoteMove(session.battleId, 'target'));
      session.advanceTicks(1);
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'cancel', VOICE_COMMANDER_GROUP_ID, {
            kind: 'cancel-delivery',
            targetCommandId: 'target',
          }),
        ),
      ).toMatchObject({ status: 'accepted', executeTick: 2 });
      session.advanceTicks(1);

      expect(session.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: 'target',
            status: 'cancelled',
            reason: 'delivery-cancelled',
          }),
          expect.objectContaining({ commandId: 'cancel', status: 'executed', executeTick: 2 }),
        ]),
      );
      expect(session.observe('reed').orderDeliveries?.[0]).toMatchObject({
        commandId: 'target',
        status: 'cancelled',
        finishedTick: 2,
      });
      expect(group(session).activeOrder).toEqual({ kind: 'hold' });
    } finally {
      session.dispose();
    }
  });

  it('cancels an active utterance when the battle ends', () => {
    const scenario = createVoiceYardScenario();
    scenario.skirmish!.timeLimitTicks = 30;
    scenario.skirmish!.breakGraceTicks = 30;
    const session = battle('voice-battle-end', scenario);
    try {
      session.submit('reed', remoteMove(session.battleId, 'battle-end'));
      session.advanceTicks(30);

      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'cancelled',
        cancelledTick: 30,
        reason: 'battle-ended',
      });
      expect(session.observe('reed').orderDeliveries?.[0]).toMatchObject({
        status: 'cancelled',
        finishedTick: 30,
      });
      expect(group(session).activeOrder).toEqual({ kind: 'hold' });
    } finally {
      session.dispose();
    }
  });

  it('keeps command delivery state private and makes duplicate submission idempotent', () => {
    const session = battle('voice-private');
    try {
      const submitted = remoteMove(session.battleId, 'duplicate');
      const accepted = session.submit('reed', submitted);
      expect(session.submit('reed', submitted)).toEqual(accepted);
      expect(
        session.submit('reed', {
          ...submitted,
          order: { kind: 'hold' },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'id-conflict' });
      session.advanceTicks(1);

      expect(session.observe('reed').orderDeliveries).toHaveLength(1);
      expect(session.observe('reed').commander).toMatchObject({ factionId: 'reed' });
      expect(session.observe('hill').commander).toMatchObject({ factionId: 'hill' });
      expect(session.observe('hill').orderDeliveries).toEqual([]);
      expect(session.commandOutcomes('hill')).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('scopes identical active command IDs by faction through independent cancellation', () => {
    const scenario = createVoiceYardScenario();
    const hillCommander = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
    const hillReceiver = structuredClone(hillCommander);
    hillReceiver.entityId = 'hill-line-leader';
    hillReceiver.positionMeters = { x: -12, y: 0, z: -4 };
    scenario.entities.push(hillReceiver);
    scenario.groups.push({
      groupId: 'hill-drill-line',
      factionId: 'hill',
      memberIds: [hillReceiver.entityId],
    });
    const session = battle('voice-shared-command-id', scenario);
    try {
      const sharedId = 'shared-order-id';
      expect(session.submit('reed', remoteMove(session.battleId, sharedId))).toMatchObject({
        status: 'accepted',
      });
      expect(
        session.submit(
          'hill',
          command(
            session.battleId,
            sharedId,
            'hill-drill-line',
            { kind: 'move', destinationMeters: { x: -8, z: -4 } },
            'hill',
          ),
        ),
      ).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      expect(session.observe('reed').orderDeliveries?.[0].commandId).toBe(sharedId);
      expect(session.observe('hill').orderDeliveries?.[0].commandId).toBe(sharedId);

      session.submit(
        'reed',
        command(session.battleId, 'cancel-reed-only', VOICE_COMMANDER_GROUP_ID, {
          kind: 'cancel-delivery',
          targetCommandId: sharedId,
        }),
      );
      session.advanceTicks(1);
      expect(session.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: sharedId,
            status: 'cancelled',
            reason: 'delivery-cancelled',
          }),
        ]),
      );
      expect(session.observe('hill').orderDeliveries?.[0]).toMatchObject({
        commandId: sharedId,
        status: 'speaking',
      });

      session.advanceTicks(28);
      expect(session.commandOutcomes('hill')).toEqual([
        expect.objectContaining({ commandId: sharedId, status: 'executed', executeTick: 30 }),
      ]);
      expect(session.observe('hill').orderDeliveries?.[0]).toMatchObject({
        commandId: sharedId,
        status: 'delivered',
        finishedTick: 30,
      });
    } finally {
      session.dispose();
    }
  });
});
