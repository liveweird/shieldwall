import { beforeAll, describe, expect, it } from 'vitest';
import type {
  Command,
  CommandOrder,
  LivingEntity,
  Scenario,
} from '../../packages/contracts/src/index.js';
import {
  COURIER_COMMANDER_GROUP_ID,
  COURIER_DRILL_DESTINATION,
  COURIER_MUSTER_DESTINATION,
  COURIER_PURSUIT_DELIVERY_DESTINATION,
  COURIER_PURSUIT_MARCH_DESTINATION,
  COURIER_RECEIVER_GROUP_ID,
  COURIER_RECEIVER_ID,
  COURIER_RUNNER_GROUP_ID,
  COURIER_RUNNER_ID,
  createCourierPursuitScenario,
  createCourierYardScenario,
} from '../../packages/simulation/src/courierYardScenario.js';
import { courierPursuitRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { COURIER_ORDERS_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { createVoiceYardScenario } from '../../packages/simulation/src/voiceYardScenario.js';

beforeAll(initializeRapier);

function battle(id: string, scenario: Scenario = createCourierYardScenario()): BattleSession {
  return new BattleSession(id, scenario, createRapierSpatialQueries);
}

function command(
  battleId: string,
  commandId: string,
  groupId: string,
  order: CommandOrder,
  delivery?: 'courier',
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
    ...(delivery ? { delivery } : {}),
  };
}

function courierMove(battleId: string, commandId = 'courier-move'): Command {
  return command(
    battleId,
    commandId,
    COURIER_RECEIVER_GROUP_ID,
    { kind: 'move', destinationMeters: COURIER_DRILL_DESTINATION },
    'courier',
  );
}

function group(session: BattleSession, groupId: string) {
  return session.observe('reed').ownGroups.find((candidate) => candidate.groupId === groupId)!;
}

function advanceUntilTerminal(session: BattleSession, maximumTicks = 900): number {
  for (let elapsed = 0; elapsed < maximumTicks; elapsed += 1) {
    session.advanceTicks(1);
    if (session.commandOutcomes('reed')[0]?.status !== 'accepted') return session.tick;
  }
  throw new Error('Courier assignment did not terminate.');
}

describe('L06 authoritative courier delivery', () => {
  it('pursues the same marching receiver and executes the original payload on physical receipt', () => {
    const fixture = courierPursuitRun();
    const [march, dispatch] = fixture.commands!;
    const session = battle(fixture.battleId, fixture.scenario);
    try {
      session.submit('reed', march.command);
      session.advanceTicks(dispatch.receivedTick);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({ status: 'executed' });
      expect(group(session, COURIER_RECEIVER_GROUP_ID).movement?.status).toBe('moving');
      expect(session.submit('reed', dispatch.command)).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      const initial = session.observe('reed').courierDeliveries![0];
      let rendezvous = initial.rendezvousMeters;
      let replans = 0;
      while (session.tick < initial.deadlineTick) {
        expect(group(session, COURIER_RECEIVER_GROUP_ID).activeOrder).toEqual({
          kind: 'move',
          destinationMeters: COURIER_PURSUIT_MARCH_DESTINATION,
        });
        const priorMovement = group(session, COURIER_RECEIVER_GROUP_ID).movement?.status;
        const outcomes = session.advanceTicks(1);
        const delivery = session.observe('reed').courierDeliveries![0];
        expect(delivery).toMatchObject({
          commandId: initial.commandId,
          receiverEntityId: COURIER_RECEIVER_ID,
          recipientGroupRevision: initial.recipientGroupRevision,
          deadlineTick: initial.deadlineTick,
        });
        if (delivery.rendezvousMeters.x !== rendezvous.x) {
          expect((session.tick - initial.startTick) % 15).toBe(0);
          rendezvous = delivery.rendezvousMeters;
          replans += 1;
        }
        if (delivery.status === 'outbound') {
          expect(outcomes).toEqual([]);
          continue;
        }
        expect(priorMovement).toBe('moving');
        expect(delivery).toMatchObject({ status: 'delivered', finishedTick: session.tick });
        expect(outcomes).toEqual([
          expect.objectContaining({ commandId: initial.commandId, status: 'executed' }),
        ]);
        break;
      }
      expect(replans).toBeGreaterThan(0);
      expect(group(session, COURIER_RECEIVER_GROUP_ID).activeOrder).toEqual({
        kind: 'move',
        destinationMeters: COURIER_PURSUIT_DELIVERY_DESTINATION,
      });
      expect(group(session, COURIER_RUNNER_GROUP_ID).activeOrder).toEqual({ kind: 'hold' });
      expect(session.observe('hill').courierDeliveries).toEqual([]);
      const own = session.observe('reed').ownEntities;
      const receiver = own.find(({ entityId }) => entityId === COURIER_RECEIVER_ID)!.positionMeters;
      const courier = own.find(({ entityId }) => entityId === COURIER_RUNNER_ID)!.positionMeters;
      expect(Math.hypot(receiver.x - courier.x, receiver.z - courier.z)).toBeLessThanOrEqual(2);
      expect(
        Math.hypot(
          receiver.x - initial.rendezvousMeters.x,
          receiver.z - initial.rendezvousMeters.z,
        ),
      ).toBeGreaterThan(2);
      expect(session.submit('reed', dispatch.command)).toEqual(session.commandOutcomes('reed')[1]);
      expect(session.advanceTicks(30)).toEqual([]);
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

  it('keeps a frozen rendezvous and exact replay for the same march under courier v1', () => {
    const fixture = courierPursuitRun();
    fixture.scenario.rulesetId = COURIER_ORDERS_RULESET_ID;
    const outbound = runHeadless({ ...fixture, finalTick: 46 }, createRapierSpatialQueries)
      .finalObservations![0].courierDeliveries![0];
    const trace = runHeadless(fixture, createRapierSpatialQueries);
    expect(trace.build).toBe(COURIER_ORDERS_RULESET_ID);
    expect(trace.commands[1].outcome).toMatchObject({
      status: 'cancelled',
      cancelledTick: 945,
      reason: 'delivery-failed',
    });
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
      expect(replay.observe('reed').courierDeliveries).toEqual([
        expect.objectContaining({
          status: 'failed',
          receiverEntityId: COURIER_RECEIVER_ID,
          rendezvousMeters: outbound.rendezvousMeters,
        }),
      ]);
    } finally {
      replay.dispose();
    }
  });

  it('retries an unreachable plan after a sub-meter shift of the same receiver', () => {
    const scenario = createCourierPursuitScenario();
    scenario.obstacles = [
      {
        obstacleId: 'pursuit-divider',
        boundsMeters: { minX: 2, maxX: 2.04, minZ: -17, maxZ: 17 },
        heightMeters: 3,
      },
    ];
    const line = scenario.groups.find(({ groupId }) => groupId === COURIER_RECEIVER_GROUP_ID)!;
    scenario.entities = scenario.entities.filter(
      ({ entityId }) => entityId === COURIER_RECEIVER_ID || !line.memberIds.includes(entityId),
    );
    line.memberIds = [COURIER_RECEIVER_ID];
    delete line.initialFormation;
    delete line.initialFormationSpacing;
    const receiver = scenario.entities.find(({ entityId }) => entityId === COURIER_RECEIVER_ID)!;
    receiver.positionMeters = { x: 2.46, y: 0, z: 3.5 };
    const session = battle('courier-retry-route', scenario);
    try {
      session.submit('reed', courierMove(session.battleId));
      session.advanceTicks(1);
      expect(group(session, COURIER_RUNNER_GROUP_ID).movement).toMatchObject({
        status: 'blocked',
        reason: 'no-route',
        changedTick: 1,
      });
      session.advanceTicks(15);
      expect(group(session, COURIER_RUNNER_GROUP_ID).movement?.changedTick).toBe(1);
      const state = session as unknown as { entityById: Map<string, LivingEntity> };
      state.entityById.get(COURIER_RECEIVER_ID)!.positionMeters.x = 1.57;
      session.advanceTicks(15);
      expect(group(session, COURIER_RUNNER_GROUP_ID).movement).toMatchObject({
        status: 'moving',
        changedTick: 31,
      });
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        rendezvousMeters: { x: 1.57, y: 0, z: 3.5 },
        deadlineTick: 900,
      });
      advanceUntilTerminal(session);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({ status: 'executed' });
    } finally {
      session.dispose();
    }
  });

  it('moves the runner physically, retains the recipient order, and installs on receipt', () => {
    const scenario = createCourierYardScenario();
    scenario.groups.find(({ groupId }) => groupId === COURIER_RECEIVER_GROUP_ID)!.initialOrder = {
      kind: 'engage',
    };
    const session = battle('courier-clear', scenario);
    try {
      expect(session.submit('reed', courierMove(session.battleId))).toMatchObject({
        status: 'accepted',
        executeTick: 1,
      });
      session.advanceTicks(1);
      expect(session.observe('reed').courierDeliveries).toEqual([
        expect.objectContaining({
          commandId: 'courier-move',
          courierEntityId: COURIER_RUNNER_ID,
          receiverEntityId: 'reed-gate-receiver',
          rendezvousMeters: { x: 0, y: 0, z: -10 },
          startTick: 1,
          deadlineTick: 900,
          status: 'outbound',
        }),
      ]);
      expect(group(session, COURIER_RECEIVER_GROUP_ID).activeOrder).toEqual({ kind: 'engage' });
      expect(
        session.observe('reed').ownEntities.find(({ entityId }) => entityId === COURIER_RUNNER_ID)!
          .positionMeters.z,
      ).toBeLessThan(7.5);

      const deliveredTick = advanceUntilTerminal(session, 899);
      expect(deliveredTick).toBe(289);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({ status: 'executed' });
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        status: 'delivered',
        finishedTick: deliveredTick,
      });
      expect(group(session, COURIER_RECEIVER_GROUP_ID).activeOrder).toMatchObject({ kind: 'move' });
      expect(group(session, COURIER_RUNNER_GROUP_ID).activeOrder).toEqual({ kind: 'hold' });
      const receiverAtDelivery = session
        .observe('reed')
        .ownEntities.find(({ entityId }) => entityId === 'reed-gate-receiver')!.positionMeters;
      const runnerAtDelivery = session
        .observe('reed')
        .ownEntities.find(({ entityId }) => entityId === COURIER_RUNNER_ID)!.positionMeters;
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'runner-return', COURIER_RUNNER_GROUP_ID, {
            kind: 'move',
            destinationMeters: COURIER_MUSTER_DESTINATION,
          }),
        ),
      ).toMatchObject({ status: 'accepted', executeTick: 290 });
      session.advanceTicks(1);
      expect(
        session
          .observe('reed')
          .ownEntities.find(({ entityId }) => entityId === 'reed-gate-receiver')!.positionMeters.x,
      ).toBeGreaterThan(receiverAtDelivery.x);
      expect(
        session.observe('reed').ownEntities.find(({ entityId }) => entityId === COURIER_RUNNER_ID)!
          .positionMeters.z,
      ).toBeGreaterThan(runnerAtDelivery.z);
    } finally {
      session.dispose();
    }
  });

  it('makes reservations idempotent and blocks both remote and manual runner commands', () => {
    const session = battle('courier-busy');
    try {
      const submitted = courierMove(session.battleId, 'assignment');
      const accepted = session.submit('reed', submitted);
      expect(session.submit('reed', submitted)).toEqual(accepted);
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'other-remote', COURIER_RECEIVER_GROUP_ID, { kind: 'hold' }),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'courier-busy' });
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'runner-manual', COURIER_RUNNER_GROUP_ID, { kind: 'hold' }),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'courier-busy' });
      expect(
        session.submit('reed', courierMove(session.battleId, 'second-assignment')),
      ).toMatchObject({ status: 'rejected', reason: 'courier-busy' });
    } finally {
      session.dispose();
    }
  });

  it('lets a handed-off packet survive commander loss', () => {
    const session = battle('courier-commander-loss');
    try {
      session.submit('reed', courierMove(session.battleId));
      session.advanceTicks(1);
      const state = session as unknown as { entityById: Map<string, LivingEntity> };
      state.entityById.get('reed-gate-commander')!.condition!.incapacitated = true;
      advanceUntilTerminal(session, 899);
      expect(session.commandOutcomes('reed')[0].status).toBe('executed');
    } finally {
      session.dispose();
    }
  });

  it('projects guarded physical interception as failure with a precise terminal reason', () => {
    const session = battle('courier-guarded', createCourierYardScenario('guarded'));
    try {
      session.submit('reed', courierMove(session.battleId));
      const terminalTick = advanceUntilTerminal(session, 899);
      expect(terminalTick).toBe(258);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'cancelled',
        cancelledTick: 258,
        reason: 'courier-unavailable',
      });
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        status: 'failed',
        finishedTick: 258,
      });
      expect(group(session, COURIER_RECEIVER_GROUP_ID).activeOrder).toEqual({ kind: 'hold' });
    } finally {
      session.dispose();
    }
  });

  it.each([
    [COURIER_RUNNER_ID, 'courier-unavailable'],
    ['reed-gate-receiver', 'receiver-unavailable'],
  ] as const)('cancels when %s loses eligibility', (entityId, reason) => {
    const session = battle(`courier-loss-${entityId}`);
    try {
      session.submit('reed', courierMove(session.battleId));
      session.advanceTicks(1);
      const state = session as unknown as { entityById: Map<string, LivingEntity> };
      state.entityById.get(entityId)!.condition!.incapacitated = true;
      session.advanceTicks(1);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'cancelled',
        cancelledTick: 2,
        reason,
      });
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        status: 'failed',
        finishedTick: 2,
      });
    } finally {
      session.dispose();
    }
  });

  it('rejects a failed scheduled handoff without querying geometry at submission', () => {
    const session = battle('courier-handoff');
    try {
      expect(session.submit('reed', courierMove(session.battleId))).toMatchObject({
        status: 'accepted',
      });
      const state = session as unknown as { entityById: Map<string, LivingEntity> };
      state.entityById.get(COURIER_RUNNER_ID)!.positionMeters.z = 5;
      session.advanceTicks(1);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'cancelled',
        reason: 'delivery-unavailable',
      });
      expect(session.observe('reed').courierDeliveries).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('fails immediately when the frozen rendezvous has no static route', () => {
    const scenario = createCourierYardScenario();
    scenario.obstacles!.push({
      obstacleId: 'closed-messenger-gate',
      boundsMeters: { minX: -1.2, maxX: 1.2, minZ: -0.55, maxZ: 0.55 },
      heightMeters: 3,
    });
    const session = battle('courier-no-route', scenario);
    try {
      session.submit('reed', courierMove(session.battleId));
      session.advanceTicks(1);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'cancelled',
        cancelledTick: 1,
        reason: 'delivery-failed',
      });
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        status: 'failed',
        finishedTick: 1,
      });
      expect(group(session, COURIER_RUNNER_GROUP_ID).activeOrder).toEqual({ kind: 'hold' });
    } finally {
      session.dispose();
    }
  });

  it('cancels an outbound assignment when the battle ends before receipt', () => {
    const scenario = createCourierYardScenario();
    scenario.skirmish!.timeLimitTicks = 30;
    scenario.skirmish!.breakGraceTicks = 30;
    const session = battle('courier-battle-end', scenario);
    try {
      session.submit('reed', courierMove(session.battleId));
      session.advanceTicks(30);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'cancelled',
        cancelledTick: 30,
        reason: 'battle-ended',
      });
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        status: 'cancelled',
        finishedTick: 30,
      });
    } finally {
      session.dispose();
    }
  });

  it('fails at the inclusive fixed deadline when an occupied route never clears', () => {
    const session = battle('courier-deadline');
    try {
      session.submit('reed', courierMove(session.battleId));
      const state = session as unknown as { entityById: Map<string, LivingEntity> };
      const start = structuredClone(state.entityById.get(COURIER_RUNNER_ID)!.positionMeters);
      for (let tick = 1; tick <= 900; tick += 1) {
        session.advanceTicks(1);
        if (tick < 900) state.entityById.get(COURIER_RUNNER_ID)!.positionMeters = { ...start };
      }
      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        status: 'cancelled',
        cancelledTick: 900,
        reason: 'delivery-failed',
      });
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        deadlineTick: 900,
        status: 'failed',
        finishedTick: 900,
      });
    } finally {
      session.dispose();
    }
  });

  it('does not open a courier channel while a voice order is reserved', () => {
    const session = battle('courier-voice-busy');
    try {
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'voice-first', COURIER_RECEIVER_GROUP_ID, { kind: 'hold' }),
        ),
      ).toMatchObject({ status: 'accepted' });
      expect(session.submit('reed', courierMove(session.battleId))).toMatchObject({
        status: 'rejected',
        reason: 'commander-busy',
      });
    } finally {
      session.dispose();
    }
  });

  it('keeps courier state own-only and rejects courier fields under the voice ruleset', () => {
    const session = battle('courier-private');
    try {
      session.submit('reed', courierMove(session.battleId));
      session.advanceTicks(1);
      expect(session.observe('reed').courier).toMatchObject({ factionId: 'reed' });
      expect(session.observe('reed').courierDeliveries).toHaveLength(1);
      expect(session.observe('hill').courier).toMatchObject({ factionId: 'hill' });
      expect(session.observe('hill').courierDeliveries).toEqual([]);
    } finally {
      session.dispose();
    }

    const voice = battle('courier-legacy', createVoiceYardScenario());
    try {
      expect(
        voice.submit(
          'reed',
          command(
            voice.battleId,
            'unsupported-courier',
            'reed-drill-line',
            { kind: 'hold' },
            'courier',
          ),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    } finally {
      voice.dispose();
    }
  });

  it('scopes identical courier command IDs and payloads independently by faction', () => {
    const scenario = createCourierYardScenario();
    const hillTemplate = scenario.entities.find(
      ({ entityId }) => entityId === 'hill-gate-commander',
    )!;
    const hillReceiver = structuredClone(hillTemplate);
    hillReceiver.entityId = 'hill-gate-receiver';
    hillReceiver.positionMeters = { x: 11.5, y: 0, z: -6 };
    scenario.entities.push(hillReceiver);
    scenario.groups.push({
      groupId: 'hill-gate-line',
      factionId: 'hill',
      memberIds: [hillReceiver.entityId],
    });
    const session = battle('courier-shared-command-id', scenario);
    try {
      const sharedId = 'shared-courier-id';
      expect(session.submit('reed', courierMove(session.battleId, sharedId))).toMatchObject({
        status: 'accepted',
      });
      expect(
        session.submit(
          'hill',
          command(
            session.battleId,
            sharedId,
            'hill-gate-line',
            { kind: 'move', destinationMeters: { x: 8, z: -6 } },
            'courier',
            'hill',
          ),
        ),
      ).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      expect(session.observe('reed').courierDeliveries?.[0].commandId).toBe(sharedId);
      expect(session.observe('hill').courierDeliveries?.[0].commandId).toBe(sharedId);

      const state = session as unknown as { entityById: Map<string, LivingEntity> };
      state.entityById.get('hill-gate-runner')!.condition!.incapacitated = true;
      session.advanceTicks(1);
      expect(session.commandOutcomes('hill')).toEqual([
        expect.objectContaining({
          commandId: sharedId,
          status: 'cancelled',
          reason: 'courier-unavailable',
        }),
      ]);
      expect(session.commandOutcomes('reed')[0].status).toBe('accepted');

      advanceUntilTerminal(session, 898);
      expect(session.commandOutcomes('reed')[0]).toMatchObject({
        commandId: sharedId,
        status: 'executed',
      });
      expect(group(session, COURIER_RECEIVER_GROUP_ID).activeOrder).toEqual({
        kind: 'move',
        destinationMeters: COURIER_DRILL_DESTINATION,
      });
      expect(
        session.observe('hill').ownGroups.find(({ groupId }) => groupId === 'hill-gate-line')!
          .activeOrder,
      ).toEqual({ kind: 'hold' });
    } finally {
      session.dispose();
    }
  });

  it('keeps commander-local and idle-runner orders immediate', () => {
    const session = battle('courier-local');
    try {
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'commander-hold', COURIER_COMMANDER_GROUP_ID, { kind: 'hold' }),
        ),
      ).toMatchObject({ status: 'accepted', executeTick: 1 });
      expect(
        session.submit(
          'reed',
          command(session.battleId, 'runner-hold', COURIER_RUNNER_GROUP_ID, { kind: 'hold' }),
        ),
      ).toMatchObject({ status: 'accepted', executeTick: 1 });
      session.advanceTicks(1);
      expect(session.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ commandId: 'commander-hold', status: 'executed' }),
          expect.objectContaining({ commandId: 'runner-hold', status: 'executed' }),
        ]),
      );
    } finally {
      session.dispose();
    }
  });
});
