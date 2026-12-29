import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation, type LivingEntity } from '../../packages/contracts/src/index.js';
import {
  COURIER_RECEIVER_ID,
  COURIER_RECEIVER_GROUP_ID,
  COURIER_REGROUP_SOURCE_GROUP_ID,
  COURIER_REGROUP_SOURCE_ID,
  COURIER_REGROUP_SPLIT_GROUP_ID,
  COURIER_REGROUP_SPLIT_MEMBER_ID,
  COURIER_RUNNER_GROUP_ID,
} from '../../packages/simulation/src/courierYardScenario.js';
import { courierRegroupRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function observeGroup(session: BattleSession, groupId: string) {
  return session.observe('reed').ownGroups.find((group) => group.groupId === groupId);
}

describe('L06 delayed regroup', () => {
  it('splits only after the recipient hears the whole call', () => {
    const drill = courierRegroupRun('split');
    const split = drill.commands![0].command;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      expect(session.submit('reed', split)).toMatchObject({ status: 'accepted' });
      expect(session.advanceTicks(29)).toEqual([]);
      expect(observeGroup(session, COURIER_RECEIVER_GROUP_ID)).toMatchObject({ revision: 1 });
      expect(observeGroup(session, COURIER_REGROUP_SPLIT_GROUP_ID)).toBeUndefined();
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({
          commandId: split.commandId,
          status: 'executed',
          executeTick: 30,
        }),
      ]);
      expect(observeGroup(session, COURIER_REGROUP_SPLIT_GROUP_ID)).toMatchObject({
        memberIds: [COURIER_REGROUP_SPLIT_MEMBER_ID],
        activeOrder: { kind: 'hold' },
      });
      expect(observeGroup(session, COURIER_RECEIVER_GROUP_ID)).toMatchObject({
        revision: 2,
        activeOrder: { kind: 'hold' },
      });
      expect(
        session.submit('reed', { ...split, commandId: 'stale-hold', order: { kind: 'hold' } }),
      ).toMatchObject({ status: 'rejected', reason: 'stale-group' });
    } finally {
      session.dispose();
    }
  });

  it('binds a follow-up order to a current member after the former leader detaches', () => {
    const drill = courierRegroupRun('split');
    const template = drill.commands![0].command;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      expect(observeGroup(session, COURIER_RECEIVER_GROUP_ID)?.leaderEntityId).toBe(
        COURIER_RECEIVER_ID,
      );
      expect(
        session.submit('reed', {
          ...template,
          order: {
            kind: 'split',
            memberIds: [COURIER_RECEIVER_ID],
            newGroupId: COURIER_REGROUP_SPLIT_GROUP_ID,
          },
        }),
      ).toMatchObject({ status: 'accepted' });
      expect(session.advanceTicks(30)).toEqual([
        expect.objectContaining({ commandId: template.commandId, status: 'executed' }),
      ]);
      const retained = observeGroup(session, COURIER_RECEIVER_GROUP_ID)!;
      expect(retained.memberIds).not.toContain(COURIER_RECEIVER_ID);
      expect(retained.leaderEntityId).not.toBe(COURIER_RECEIVER_ID);

      expect(
        session.submit('reed', {
          ...template,
          commandId: 'follow-up-hold',
          groupRevision: retained.revision,
          order: { kind: 'hold' },
        }),
      ).toMatchObject({ status: 'accepted' });
      expect(session.advanceTicks(30)).toEqual([
        expect.objectContaining({ commandId: 'follow-up-hold', status: 'executed' }),
      ]);
      const delivery = session
        .observe('reed')
        .orderDeliveries?.find((order) => order.commandId === 'follow-up-hold');
      expect(retained.memberIds).toContain(delivery?.receiverEntityId);
    } finally {
      session.dispose();
    }
  });

  it('keeps both groups intact at the first courier stop and merges once at the second', () => {
    const drill = courierRegroupRun('merge');
    const merge = drill.commands![0].command;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      const target = observeGroup(session, COURIER_RECEIVER_GROUP_ID)!;
      const source = observeGroup(session, COURIER_REGROUP_SOURCE_GROUP_ID)!;
      expect(session.submit('reed', merge)).toMatchObject({ status: 'accepted' });
      expect(session.advanceTicks(37)).toEqual([]);
      const observation = session.observe('reed');
      expect(parseFactionObservation(observation).courierDeliveries).toEqual([
        expect.objectContaining({
          status: 'outbound',
          targetAcknowledgedTick: 37,
          deadlineTick: 900,
          rendezvousMeters: { x: 8, y: 0, z: 3.5 },
          sourceReceiver: {
            groupId: source.groupId,
            groupRevision: 1,
            entityId: COURIER_REGROUP_SOURCE_ID,
          },
        }),
      ]);
      expect(session.observe('hill').courierDeliveries).toEqual([]);
      expect(observeGroup(session, target.groupId)).toEqual(target);
      expect(observeGroup(session, source.groupId)).toEqual(source);
      expect(session.advanceTicks(115)).toEqual([]);
      expect(observeGroup(session, target.groupId)).toEqual(target);
      expect(observeGroup(session, source.groupId)).toEqual(source);
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({
          commandId: merge.commandId,
          status: 'executed',
          executeTick: 153,
        }),
      ]);
      expect(observeGroup(session, target.groupId)).toMatchObject({
        revision: 2,
        memberIds: [...target.memberIds, ...source.memberIds],
        activeOrder: { kind: 'hold' },
      });
      expect(observeGroup(session, source.groupId)).toBeUndefined();
      expect(session.observe('reed').courierReturn?.status).toBe('returning');
      expect(session.advanceTicks(347)).toEqual([]);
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

  it('fails atomically when the original source receiver is lost after the first stop', () => {
    const drill = courierRegroupRun('merge');
    const merge = drill.commands![0].command;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', merge);
      session.advanceTicks(37);
      const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
      entityById.get(COURIER_REGROUP_SOURCE_ID)!.condition!.incapacitated = true;
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({
          commandId: merge.commandId,
          status: 'cancelled',
          reason: 'receiver-unavailable',
        }),
      ]);
      expect(observeGroup(session, COURIER_RECEIVER_GROUP_ID)).toMatchObject({ revision: 1 });
      expect(session.observe('reed').courierDeliveries?.[0]).toMatchObject({
        status: 'failed',
        targetAcknowledgedTick: 37,
      });
    } finally {
      session.dispose();
    }
  });

  it.each(['clear', 'screened'])(
    'requires the whole voice merge at both receivers with %s sight',
    (layout) => {
      const drill = courierRegroupRun('merge');
      delete drill.commands![0].command.delivery;
      drill.finalTick = 30;
      if (layout === 'screened') {
        drill.scenario.obstacles!.push({
          obstacleId: 'merge-source-screen',
          boundsMeters: { minX: 3.9, maxX: 4.1, minZ: 5.5, maxZ: 7.5 },
          heightMeters: 3,
        });
      }
      const trace = runHeadless(drill, createRapierSpatialQueries);
      const observation = trace.finalObservations![0];
      expect(observation.orderDeliveries?.[0]).toMatchObject({
        status: layout === 'clear' ? 'delivered' : 'failed',
        sourceReceiver: { entityId: COURIER_REGROUP_SOURCE_ID },
      });
      expect(
        observation.ownGroups.find(({ groupId }) => groupId === COURIER_RECEIVER_GROUP_ID)
          ?.revision,
      ).toBe(layout === 'clear' ? 2 : 1);
      expect(
        observation.ownGroups.some(({ groupId }) => groupId === COURIER_REGROUP_SOURCE_GROUP_ID),
      ).toBe(layout === 'screened');
    },
  );

  it('rejects structural orders that would absorb the courier', () => {
    const drill = courierRegroupRun('merge');
    const merge = drill.commands![0].command;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      expect(
        session.submit('reed', {
          ...merge,
          order: { kind: 'merge', sourceGroupId: COURIER_RUNNER_GROUP_ID, sourceGroupRevision: 1 },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    } finally {
      session.dispose();
    }
  });
});
