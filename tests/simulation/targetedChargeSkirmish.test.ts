import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  type Command,
} from '../../packages/contracts/src/index.js';
import {
  createSkirmishScenario,
  createTargetedChargeSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import {
  createInfantryChargeScenario,
  INFANTRY_CHARGE_GROUP_ID,
  INFANTRY_CHARGE_TARGET_ID,
} from '../../packages/simulation/src/infantryChargeScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { TARGETED_CHARGE_SKIRMISH_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const battleId = 'targeted-charge-skirmish-test';
const targeted = { kind: 'charge', targetEntityId: 'hill-wall-4' } as const;
const raw = { kind: 'move', style: 'charge', destinationMeters: { x: 0, z: 0 } } as const;

beforeAll(async () => {
  await initializeRapier();
});

function submit(
  battle: BattleSession,
  order: Command['order'],
  commandId: string,
  groupId = 'reed-wall',
) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  });
}

function isolatedBattle(layout: 'rested' | 'blocked' = 'rested') {
  const scenario = createTargetedChargeSkirmishScenario();
  const { entities, groups } = createInfantryChargeScenario(layout);
  return new BattleSession(
    battleId,
    {
      ...scenario,
      entities,
      groups,
      skirmish: { ...scenario.skirmish!, aiFactionIds: [] },
    },
    createRapierSpatialQueries,
  );
}

const isolatedOrder = { kind: 'charge', targetEntityId: INFANTRY_CHARGE_TARGET_ID } as const;

describe('Targeted infantry charge in the flat skirmish', () => {
  it('uses the flat movement and melee loop to deliver a bounded body hit after the run-up', () => {
    const battle = isolatedBattle();
    try {
      expect(submit(battle, isolatedOrder, 'charge', INFANTRY_CHARGE_GROUP_ID).status).toBe(
        'accepted',
      );
      battle.advanceTicks(10);
      const approach = battle.observe('reed');
      expect(approach.infantryCharges?.[0]).toMatchObject({
        phase: 'approach',
      });
      expect(approach.ownEntities[0].condition!.stamina).toBeLessThan(1);
      expect(battle.observe('hill').ownEntities[0].condition!.wounds).toHaveLength(0);
      const contact = Array.from({ length: 75 }, () => {
        battle.advanceTicks(1);
        const reed = battle.observe('reed');
        return {
          charge: reed.infantryCharges?.[0],
          hit: reed.meleeEvents?.find(({ tick, result }) => tick === reed.tick && result === 'hit'),
          woundCount: battle.observe('hill').ownEntities[0].condition!.wounds.length,
        };
      }).find(({ hit }) => hit !== undefined);
      expect(contact).toMatchObject({ charge: { phase: 'recovery' }, woundCount: 1 });
      expect(contact?.charge?.bodyContact?.severityBonus).toBeGreaterThan(0.1);
      expect(contact?.charge?.bodyContact?.severityBonus).toBeLessThanOrEqual(0.18);
    } finally {
      battle.dispose();
    }
  });

  it('spends an interrupted run-up and holds without a body hit', () => {
    const battle = isolatedBattle();
    try {
      expect(submit(battle, isolatedOrder, 'charge', INFANTRY_CHARGE_GROUP_ID).status).toBe(
        'accepted',
      );
      battle.advanceTicks(12);
      const before = battle.observe('reed');
      expect(before.infantryCharges?.[0]).toMatchObject({ phase: 'approach' });
      expect(submit(battle, isolatedOrder, 'retarget', INFANTRY_CHARGE_GROUP_ID)).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(submit(battle, { kind: 'hold' }, 'interrupt', INFANTRY_CHARGE_GROUP_ID).status).toBe(
        'accepted',
      );
      battle.advanceTicks(1);
      const after = battle.observe('reed');
      expect(after.infantryCharges?.[0]).toMatchObject({
        phase: 'recovery',
        speedMetersPerSecond: 0,
      });
      expect(after.infantryCharges?.[0]?.bodyContact).toBeUndefined();
      expect(after.ownEntities[0].positionMeters).toEqual(before.ownEntities[0].positionMeters);
      expect(
        submit(battle, isolatedOrder, 'during-recovery', INFANTRY_CHARGE_GROUP_ID),
      ).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      battle.advanceTicks(70);
      expect(battle.observe('reed').infantryCharges).toEqual([]);
      expect(battle.observe('hill').ownEntities[0].condition!.wounds).toHaveLength(0);
      expect(submit(battle, isolatedOrder, 'after-recovery', INFANTRY_CHARGE_GROUP_ID).status).toBe(
        'accepted',
      );
    } finally {
      battle.dispose();
    }
  });

  it('loses the run-up when another body blocks the flat path', () => {
    const battle = isolatedBattle('blocked');
    try {
      expect(submit(battle, isolatedOrder, 'charge', INFANTRY_CHARGE_GROUP_ID).status).toBe(
        'accepted',
      );
      const recovery = Array.from({ length: 60 }, () => {
        battle.advanceTicks(1);
        const reed = battle.observe('reed');
        return {
          charge: reed.infantryCharges?.[0],
          movement: reed.ownGroups.find(({ groupId }) => groupId === INFANTRY_CHARGE_GROUP_ID)
            ?.movement,
          wounds: battle.observe('hill').ownEntities[0].condition!.wounds,
        };
      }).find(({ charge }) => charge?.phase === 'recovery');
      expect(recovery).toMatchObject({
        charge: { phase: 'recovery', speedMetersPerSecond: 0 },
        movement: { status: 'blocked' },
        wounds: [],
      });
      expect(recovery?.charge?.bodyContact).toBeUndefined();
    } finally {
      battle.dispose();
    }
  });

  it('requires a ready group and a visible target', () => {
    const scenario = createTargetedChargeSkirmishScenario();
    scenario.entities.find(({ entityId }) => entityId === 'reed-reserve-1')!.condition!.morale =
      0.28;
    scenario.contactPolicy = 'hidden';
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      expect(submit(battle, targeted, 'shaken', 'reed-reserve')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(submit(battle, targeted, 'hidden')).toMatchObject({
        status: 'rejected',
        reason: 'target-unavailable',
      });
    } finally {
      battle.dispose();
    }
  });

  it('publishes faction-owned telemetry in a 12v12 skirmish and replays its command exactly', () => {
    const battle = new BattleSession(
      battleId,
      createTargetedChargeSkirmishScenario(),
      createRapierSpatialQueries,
    );
    try {
      const initial = battle.observe('reed');
      expect(parseFactionObservation(initial)).toMatchObject({
        rulesetId: TARGETED_CHARGE_SKIRMISH_RULESET_ID,
        scenarioId: 'skirmish-12v12',
        infantryCharges: [],
      });
      expect(initial.ownEntities).toHaveLength(12);
      expect(initial.enemyContacts).toHaveLength(12);
      expect(submit(battle, raw, 'raw-before')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(
        submit(battle, { kind: 'charge', targetEntityId: 'reed-wall-1' }, 'friendly'),
      ).toMatchObject({ status: 'rejected', reason: 'target-unavailable' });
      expect(submit(battle, targeted, 'targeted').status).toBe('accepted');
      expect(battle.advanceTicks(1)).toMatchObject([{ commandId: 'targeted', status: 'executed' }]);
      expect(submit(battle, raw, 'raw-after')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      const reed = parseFactionObservation(battle.observe('reed'));
      const hill = parseFactionObservation(battle.observe('hill'));
      expect(reed.infantryCharges).toHaveLength(8);
      expect(reed.infantryCharges?.every(({ entityId }) => entityId.startsWith('reed-wall-'))).toBe(
        true,
      );
      expect(hill.infantryCharges).toEqual([]);
      battle.advanceTicks(89);
      const trace = parseReplayTrace(battle.exportTrace());
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  });

  it('preserves both command rejections and the observation shape in the version-one skirmish', () => {
    const battle = new BattleSession(
      battleId,
      createSkirmishScenario(),
      createRapierSpatialQueries,
    );
    try {
      expect(submit(battle, targeted, 'targeted')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(submit(battle, raw, 'raw')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      const observation = parseFactionObservation(battle.observe('reed'));
      expect(observation).not.toHaveProperty('rulesetId');
      expect(observation).not.toHaveProperty('infantryCharges');
      expect(() => parseFactionObservation({ ...observation, infantryCharges: [] })).toThrow();
    } finally {
      battle.dispose();
    }
  });
});
