import { beforeAll, describe, expect, it } from 'vitest';
import type { LivingEntity } from '../../packages/contracts/src/index.js';
import {
  COURIER_COMMANDER_ID,
  COURIER_COMMANDER_GROUP_ID,
  COURIER_LIFECYCLE_RESERVE_GROUP_ID,
  COURIER_RECEIVER_GROUP_ID,
  COURIER_RECEIVER_ID,
  createCourierCpuScenario,
  createCourierRegroupScenario,
} from '../../packages/simulation/src/courierYardScenario.js';
import {
  planCommandDelivery,
  type CommandDeliveryGeometry,
} from '../../packages/simulation/src/commanderCommunication.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { courierCpuRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';

beforeAll(initializeRapier);

const open: CommandDeliveryGeometry = {
  blocksVision: () => false,
  canMove: () => true,
  elevationAt: () => 0,
};

function state() {
  const session = new BattleSession(
    'commander-communication',
    createCourierRegroupScenario(),
    createRapierSpatialQueries,
  );
  try {
    const observation = session.observe('reed');
    const recipient = observation.ownGroups.find(
      ({ groupId }) => groupId === COURIER_RECEIVER_GROUP_ID,
    )!;
    const receiver = observation.ownEntities.find(
      ({ entityId }) => entityId === COURIER_RECEIVER_ID,
    )!;
    const commander = observation.ownEntities.find(
      ({ entityId }) => entityId === COURIER_COMMANDER_ID,
    )!;
    const commanderGroup = observation.ownGroups.find(
      ({ groupId }) => groupId === observation.commander!.groupId,
    )!;
    return { observation, recipient, receiver, commander, commanderGroup };
  } finally {
    session.dispose();
  }
}

describe('L06 observation-based command delivery planning', () => {
  it('prefers voice in range and uses a ready courier when rain masks it', () => {
    const { observation, recipient, receiver } = state();
    receiver.positionMeters.z = -4;
    expect(planCommandDelivery(observation, recipient, open)).toEqual({ kind: 'voice' });
    observation.environment!.forcing.rainMillimetersPerHour = 35;
    expect(planCommandDelivery(observation, recipient, open)).toEqual({ kind: 'courier' });
  });

  it('turns the commander in place before speaking to the same group', () => {
    const { observation, recipient, commander, commanderGroup } = state();
    commander.facingRadians = 0;
    expect(planCommandDelivery(observation, recipient, open)).toEqual({
      kind: 'local',
      group: commanderGroup,
      order: { kind: 'form', formation: { filesPerRank: 1, facingRadians: Math.PI } },
    });
  });

  it('keeps voice available during return and waits while the remote channel is occupied', () => {
    const { observation, recipient, commander } = state();
    observation.courierReturn = {
      commandId: 'earlier-message',
      courierEntityId: observation.courier!.entityId,
      commanderEntityId: commander.entityId,
      destinationMeters: commander.positionMeters,
      target: 'commander',
      startTick: 0,
      deadlineTick: 899,
      status: 'returning',
    };
    expect(planCommandDelivery(observation, recipient, open)).toEqual({ kind: 'voice' });
    observation.orderDeliveries = [
      {
        commandId: 'current-message',
        recipientGroupId: recipient.groupId,
        recipientGroupRevision: recipient.revision,
        commanderEntityId: commander.entityId,
        receiverEntityId: COURIER_RECEIVER_ID,
        startTick: 0,
        deadlineTick: 29,
        status: 'speaking',
      },
    ];
    expect(planCommandDelivery(observation, recipient, open)).toEqual({ kind: 'wait' });
  });

  it('keeps a commander staging move in progress instead of switching routes', () => {
    const { observation, recipient, receiver, commanderGroup } = state();
    receiver.positionMeters.z = -10;
    delete observation.courier;
    const plan = planCommandDelivery(observation, recipient, open);
    expect(plan).toMatchObject({ kind: 'local', group: commanderGroup, order: { kind: 'move' } });
    if (plan.kind !== 'local') return;
    commanderGroup.activeOrder = plan.order;
    commanderGroup.movement = { changedTick: 0, status: 'moving' };
    expect(planCommandDelivery(observation, recipient, open)).toEqual({ kind: 'staging' });
  });

  it('switches to a ready courier after a recent failed call to the same group revision', () => {
    const { observation, recipient } = state();
    observation.tick = 41;
    observation.orderDeliveries = [
      {
        commandId: 'earlier-voice',
        recipientGroupId: recipient.groupId,
        recipientGroupRevision: recipient.revision,
        commanderEntityId: COURIER_COMMANDER_ID,
        receiverEntityId: COURIER_RECEIVER_ID,
        startTick: 2,
        deadlineTick: 31,
        status: 'failed',
        finishedTick: 31,
      },
    ];
    expect(planCommandDelivery(observation, recipient, open)).toEqual({ kind: 'courier' });
  });
});

describe('L06 CPU command channel', () => {
  it.each([
    ['clear', undefined, 31],
    ['rain', 'courier', 178],
    ['screen', 'courier', 297],
  ] as const)(
    'delivers the first %s CPU order physically without submitting duplicates',
    (layout, delivery, receiptTick) => {
      const drill = courierCpuRun(layout);
      drill.finalTick = receiptTick;
      const trace = runHeadless(drill, createRapierSpatialQueries);
      expect(trace.commands).toEqual([
        expect.objectContaining({
          origin: 'ai',
          receivedTick: 1,
          command: expect.objectContaining({
            groupId: COURIER_RECEIVER_GROUP_ID,
            ...(delivery ? { delivery } : {}),
            order: expect.objectContaining({ kind: 'move' }),
          }),
          outcome: expect.objectContaining({ status: 'executed', executeTick: receiptTick }),
        }),
      ]);
      expect(trace.commands[0].command.delivery).toBe(delivery);
      const [reed, hill] = trace.finalObservations!;
      const records = delivery ? reed.courierDeliveries : reed.orderDeliveries;
      expect(records?.[0]).toMatchObject({
        commandId: trace.commands[0].command.commandId,
        status: 'delivered',
        finishedTick: receiptTick,
      });
      expect(hill.courierDeliveries).toEqual([]);
      expect(hill.orderDeliveries).toEqual([]);
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    },
  );

  it('faces the commander locally without committing a tactical action before dispatch', () => {
    const session = new BattleSession(
      'cpu-communication-turn',
      createCourierCpuScenario(),
      createRapierSpatialQueries,
    );
    try {
      const observation = session.observe('reed');
      observation.tick = 1;
      const commander = observation.ownEntities.find(
        ({ entityId }) => entityId === COURIER_COMMANDER_ID,
      )!;
      commander.facingRadians = 0;
      const decision = decideAi(observation, createAiCommanderState(), [], undefined, [
        COURIER_LIFECYCLE_RESERVE_GROUP_ID,
      ]);
      expect(decision.commands).toEqual([
        expect.objectContaining({
          groupId: COURIER_COMMANDER_GROUP_ID,
          order: { kind: 'form', formation: { filesPerRank: 1, facingRadians: Math.PI } },
        }),
      ]);
      expect(decision.state.groups).toEqual([]);
      expect(decision.decisions[0].groupId).toBe(COURIER_COMMANDER_GROUP_ID);
    } finally {
      session.dispose();
    }
  });

  it('chooses the same dispatch when an unseen enemy changes position', () => {
    const first = createCourierCpuScenario('screen');
    const second = createCourierCpuScenario('screen');
    second.entities.find(({ entityId }) => entityId === 'hill-gate-commander')!.positionMeters.x =
      13;
    const battleId = 'cpu-communication-hidden-contact';
    const baseline = new BattleSession(battleId, first, createRapierSpatialQueries);
    const shifted = new BattleSession(battleId, second, createRapierSpatialQueries);
    try {
      expect(baseline.observe('reed').enemyContacts).toEqual(shifted.observe('reed').enemyContacts);
      baseline.advanceTicks(1);
      shifted.advanceTicks(1);
      const trace = baseline.exportTrace();
      expect(trace.commands).toHaveLength(1);
      expect(shifted.exportTrace().commands).toEqual(trace.commands);
      expect(shifted.exportTrace().aiDecisions).toEqual(trace.aiDecisions);
    } finally {
      baseline.dispose();
      shifted.dispose();
    }
  });

  it('lets the CPU use the successor after the first packet returns', () => {
    const scenario = createCourierCpuScenario('rain');
    const successor = scenario.commanderSuccessors![0];
    const session = new BattleSession('cpu-commander-loss', scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(3);
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        status: 'outbound',
        commanderEntityId: COURIER_COMMANDER_ID,
      });
      const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
      entityById.get(COURIER_COMMANDER_ID)!.condition!.incapacitated = true;
      session.advanceTicks(200);
      const observation = session.observe('reed');
      expect(observation.commander).toMatchObject({ entityId: successor.entityId });
      expect(observation.courierDeliveries?.[0]).toMatchObject({
        status: 'delivered',
        commanderEntityId: COURIER_COMMANDER_ID,
      });
      expect(observation.courierReturn).toMatchObject({
        status: 'returning',
        targetCommanderEntityId: successor.entityId,
      });

      session.advanceTicks(1_100, true);
      const next = session.observe('reed');
      expect([...(next.courierDeliveries ?? []), ...(next.orderDeliveries ?? [])]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ status: 'delivered', commanderEntityId: successor.entityId }),
        ]),
      );
    } finally {
      session.dispose();
    }
  });
});
