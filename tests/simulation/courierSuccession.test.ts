import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation, type LivingEntity } from '../../packages/contracts/src/index.js';
import {
  COURIER_COMMANDER_ID,
  COURIER_LIFECYCLE_RESERVE_GROUP_ID,
  COURIER_SUCCESSOR_GROUP_ID,
  COURIER_SUCCESSOR_ID,
  createCourierSuccessionScenario,
} from '../../packages/simulation/src/courierYardScenario.js';
import { courierSuccessionRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function entity(session: BattleSession, id: string): LivingEntity {
  const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
  return entityById.get(id)!;
}

describe('L06 commander succession', () => {
  it('passes authority after real combat while the old packet remains in custody', () => {
    const drill = courierSuccessionRun();
    const [first, station, second] = drill.commands!;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', first.command);
      session.advanceTicks(1);
      session.submit('reed', station.command);
      session.advanceTicks(311);
      expect(session.observe('reed').commander?.entityId).toBe(COURIER_COMMANDER_ID);
      expect(session.advanceTicks(1)).toEqual([]);
      const observed = parseFactionObservation(session.observe('reed'));
      expect(observed.commander?.entityId).toBe(COURIER_SUCCESSOR_ID);
      expect(observed.commanderSuccession).toEqual({
        status: 'assigned',
        lostCommanderEntityId: COURIER_COMMANDER_ID,
        changedTick: 313,
      });
      expect(observed.courierDeliveries?.[0]).toMatchObject({
        status: 'outbound',
        commanderEntityId: COURIER_COMMANDER_ID,
      });
      expect(session.observe('hill').commanderSuccession).toBeUndefined();
      expect(session.advanceTicks(52)).toEqual([
        expect.objectContaining({ commandId: first.command.commandId, status: 'executed' }),
      ]);
      expect(session.observe('reed').courierReturn).toMatchObject({
        status: 'returning',
        target: 'commander',
        commanderEntityId: COURIER_COMMANDER_ID,
        targetCommanderEntityId: COURIER_SUCCESSOR_ID,
        destinationMeters: { x: 1.5, y: 0, z: 9 },
      });
      expect(session.advanceTicks(second.receivedTick - session.tick)).toEqual([]);
      expect(session.observe('reed').courierReturn?.status).toBe('returned');
      expect(session.submit('reed', second.command)).toMatchObject({ status: 'accepted' });
      session.advanceTicks(drill.finalTick - session.tick);
      expect(session.observe('reed').courierDeliveries).toEqual([
        expect.objectContaining({ status: 'delivered', commanderEntityId: COURIER_COMMANDER_ID }),
        expect.objectContaining({ status: 'delivered', commanderEntityId: COURIER_SUCCESSOR_ID }),
      ]);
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

  it('cancels the old voice call and advances the ordered roster through repeated losses', () => {
    const drill = courierSuccessionRun();
    const reserveId = drill.scenario.groups.find(
      ({ groupId }) => groupId === COURIER_LIFECYCLE_RESERVE_GROUP_ID,
    )!.memberIds[0];
    drill.scenario.commanderSuccessors!.push({
      factionId: 'reed',
      groupId: COURIER_LIFECYCLE_RESERVE_GROUP_ID,
      entityId: reserveId,
    });
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    const voice = { ...drill.commands![0].command };
    delete voice.delivery;
    try {
      expect(session.submit('reed', voice)).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      entity(session, COURIER_COMMANDER_ID).condition!.incapacitated = true;
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({
          commandId: voice.commandId,
          status: 'cancelled',
          reason: 'commander-unavailable',
        }),
      ]);
      expect(session.observe('reed').orderDeliveries?.[0]).toMatchObject({
        status: 'cancelled',
        commanderEntityId: COURIER_COMMANDER_ID,
      });
      expect(session.observe('reed').commander?.entityId).toBe(COURIER_SUCCESSOR_ID);
      const next = { ...voice, commandId: 'successor-call' };
      expect(session.submit('reed', next)).toMatchObject({ status: 'accepted', executeTick: 3 });
      session.advanceTicks(1);
      expect(session.observe('reed').orderDeliveries?.[1]).toMatchObject({
        status: 'speaking',
        commanderEntityId: COURIER_SUCCESSOR_ID,
      });
      entity(session, COURIER_SUCCESSOR_ID).condition!.incapacitated = true;
      session.advanceTicks(1);
      expect(session.observe('reed').commander?.entityId).toBe(reserveId);
      entity(session, reserveId).condition!.incapacitated = true;
      session.advanceTicks(1);
      const vacant = parseFactionObservation(session.observe('reed'));
      expect(vacant.commander).toBeUndefined();
      expect(vacant.commanderSuccession).toEqual({
        status: 'vacant',
        lostCommanderEntityId: reserveId,
        changedTick: 5,
      });
      expect(session.submit('reed', { ...voice, commandId: 'vacant-call' })).toMatchObject({
        status: 'rejected',
        reason: 'commander-unavailable',
      });
    } finally {
      session.dispose();
    }
  });

  it('does not replace a routed commander and cancels a packet before handoff on incapacity', () => {
    const drill = courierSuccessionRun();
    const first = drill.commands![0].command;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      const old = entity(session, COURIER_COMMANDER_ID);
      const initialMorale = { ...old.moraleState! };
      old.moraleState!.status = 'routing';
      expect(session.submit('reed', { ...first, commandId: 'routed' })).toMatchObject({
        status: 'rejected',
        reason: 'commander-unavailable',
      });
      session.advanceTicks(1);
      expect(session.observe('reed').commander?.entityId).toBe(COURIER_COMMANDER_ID);
      expect(session.observe('reed').commanderSuccession).toBeUndefined();
      old.moraleState = initialMorale;
      expect(session.submit('reed', first)).toMatchObject({ status: 'accepted' });
      old.condition!.incapacitated = true;
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({
          commandId: first.commandId,
          status: 'cancelled',
          reason: 'commander-unavailable',
        }),
      ]);
      expect(session.observe('reed').courierDeliveries).toEqual([]);
      expect(session.observe('reed').commander?.entityId).toBe(COURIER_SUCCESSOR_ID);
    } finally {
      session.dispose();
    }
  });

  it('rejects successor associations with a formation or a courier', () => {
    for (const kind of ['formation', 'courier']) {
      const scenario = createCourierSuccessionScenario();
      const candidate = scenario.commanderSuccessors![0];
      if (kind === 'formation') candidate.groupId = 'reed-gate-line';
      else Object.assign(candidate, scenario.couriers![0]);
      expect(() => new BattleSession(kind, scenario, createRapierSpatialQueries)).toThrow(
        /distinct conscious owned singleton/,
      );
    }
  });

  it('only distinguishes service groups in the issuing faction', () => {
    const drill = courierSuccessionRun();
    const enemyGroupId = 'hill-succession-guard';
    drill.scenario.commanderSuccessors!.push({
      factionId: 'hill',
      groupId: enemyGroupId,
      entityId: 'hill-succession-guard-1',
    });
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      for (const [sourceGroupId, reason] of [
        [enemyGroupId, 'recipient-unavailable'],
        ['missing-group', 'recipient-unavailable'],
        [COURIER_SUCCESSOR_GROUP_ID, 'unsupported-order'],
      ]) {
        expect(
          session.submit('reed', {
            ...drill.commands![0].command,
            commandId: `try-${sourceGroupId}`,
            order: { kind: 'merge', sourceGroupId, sourceGroupRevision: 1 },
          }),
        ).toMatchObject({ status: 'rejected', reason });
      }
    } finally {
      session.dispose();
    }
  });
});
