import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { ENGAGEMENT_DEFENDER_ID } from '../../packages/simulation/src/engagementStanceScenario.js';
import { weaponLossRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function defender(session: BattleSession) {
  return session
    .observe('reed')
    .ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
}

describe('L13 weapon loss', () => {
  it('creates one persistent weapon and equips the carried spare before moving again', () => {
    const drill = weaponLossRun('spare');
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      const before = defender(session);
      const command = drill.commands![0].command;
      expect(session.submit('reed', command)).toMatchObject({ status: 'accepted' });
      expect(session.observe('reed').groundWeapons).toEqual([]);
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({ commandId: command.commandId, status: 'executed' }),
      ]);
      const after = defender(session);
      const ground = parseFactionObservation(session.observe('reed')).groundWeapons;
      expect(ground).toEqual([
        expect.objectContaining({ weaponProfileId: 'norse-spear', condition: 1, droppedTick: 1 }),
      ]);
      expect(after.equipment).toEqual({
        weaponProfileId: 'norse-sword',
        shieldProfileId: 'norse-round-shield',
      });
      expect(
        characterReadiness(after.equipment!, after.condition!).totalMassKilograms,
      ).toBeLessThan(characterReadiness(before.equipment!, before.condition!).totalMassKilograms);
      expect(session.submit('reed', command)).toMatchObject({ status: 'executed' });
      session.advanceTicks(90);
      expect(session.observe('reed').groundWeapons).toEqual(ground);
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

  it('puts a weapon down at the original feet when the normal release spot is obstructed', () => {
    const drill = weaponLossRun('post');
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      const command = drill.commands![0].command;
      session.submit('reed', command);
      session.advanceTicks(1);
      expect(session.observe('reed').groundWeapons?.[0].positionMeters).toEqual(
        defender(session).positionMeters,
      );
      expect(defender(session).equipment?.weaponMissing).toBe(true);
      expect(session.submit('reed', { ...command, commandId: 'release-empty' })).toMatchObject({
        status: 'rejected',
        reason: 'weapon-unavailable',
      });
    } finally {
      session.dispose();
    }
  });

  it('loses the weapon during a real arm injury before the warrior is incapacitated', () => {
    const drill = weaponLossRun('grip');
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(29);
      expect(session.observe('reed').groundWeapons).toEqual([]);
      session.advanceTicks(1);
      const warrior = defender(session);
      expect(warrior.condition?.incapacitated).toBe(false);
      expect(warrior.condition?.wounds.filter(({ region }) => region === 'right-arm')).toHaveLength(
        2,
      );
      expect(warrior.equipment?.weaponMissing).toBe(true);
      expect(session.observe('reed').groundWeapons).toEqual([
        expect.objectContaining({ weaponProfileId: 'norse-spear', droppedTick: 30 }),
      ]);
    } finally {
      session.dispose();
    }
  });

  it('keeps hidden field weapons out of the opposing view', () => {
    const drill = weaponLossRun('empty');
    for (const entity of drill.scenario.entities)
      if (entity.factionId === 'hill') entity.facingRadians = 0;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', drill.commands![0].command);
      session.advanceTicks(1);
      expect(session.observe('reed').groundWeapons).toHaveLength(1);
      expect(session.observe('hill').groundWeapons).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('interrupts a committed strike from the released weapon before drawing its replacement', () => {
    const drill = weaponLossRun('spare');
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    const drop = drill.commands![0].command;
    try {
      session.submit('reed', { ...drop, commandId: 'engage-first', order: { kind: 'engage' } });
      session.advanceTicks(1);
      expect(defender(session).meleeState?.phase).toBe('wind-up');
      session.submit('reed', drop);
      session.advanceTicks(2);
      expect(defender(session).meleeState?.phase).toBe('recovery');
      expect(defender(session).equipment?.weaponProfileId).toBe('norse-sword');
      expect(session.observe('reed').ownGroups[0].activeOrder.kind).toBe('engage');
      expect(session.observe('reed').groundWeapons).toHaveLength(1);
    } finally {
      session.dispose();
    }
  });
});
