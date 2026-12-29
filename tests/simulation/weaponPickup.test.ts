import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { ENGAGEMENT_DEFENDER_ID } from '../../packages/simulation/src/engagementStanceScenario.js';
import { weaponPickupRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  PICKUP_RESERVE_ID,
  type WeaponPickupLayout,
} from '../../packages/simulation/src/weaponPickupScenario.js';

beforeAll(initializeRapier);

function startDrill(layout: WeaponPickupLayout) {
  const drill = weaponPickupRun(layout);
  const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
  const [release, ...recoveries] = drill.commands!;
  session.submit(release.boundFactionId, release.command);
  session.advanceTicks(1);
  return { session, commands: recoveries.map(({ command }) => command) };
}

function equipment(session: BattleSession, entityId: string) {
  return session.observe('reed').ownEntities.find((entity) => entity.entityId === entityId)!;
}

describe('L13 weapon recovery', () => {
  it.each([
    ['friendly', PICKUP_RESERVE_ID, 'norse-spear'],
    ['enemy', ENGAGEMENT_DEFENDER_ID, 'norse-axe'],
  ] as const)('recovers the same %s weapon after a timed action', (layout, entityId, profile) => {
    const {
      session,
      commands: [pickUp],
    } = startDrill(layout);
    try {
      const ground = session.observe('reed').groundWeapons!;
      expect(ground).toEqual([expect.objectContaining({ weaponProfileId: profile, condition: 1 })]);
      const before = equipment(session, entityId);
      expect(before.equipment?.weaponMissing).toBe(true);
      expect(session.submit('reed', pickUp)).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      const acting = parseFactionObservation(session.observe('reed'));
      expect(acting.weaponPickups).toEqual([
        { entityId, weaponId: ground[0].weaponId, startTick: 2, finishTick: 19 },
      ]);
      expect(session.observe('hill').weaponPickups).toEqual([]);
      expect(acting.groundWeapons).toEqual(ground);
      session.advanceTicks(16);
      expect(equipment(session, entityId).equipment?.weaponMissing).toBe(true);
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({
          commandId: pickUp.commandId,
          status: 'executed',
          executeTick: 19,
        }),
      ]);
      const after = equipment(session, entityId);
      expect(after.equipment).toMatchObject({ weaponProfileId: profile });
      expect(after.equipment?.weaponMissing).toBeUndefined();
      expect(session.observe('reed').groundWeapons).toEqual([]);
      expect(session.observe('reed').weaponPickups).toEqual([]);
      expect(
        characterReadiness(after.equipment!, after.condition!).totalMassKilograms,
      ).toBeGreaterThan(
        characterReadiness(before.equipment!, before.condition!).totalMassKilograms,
      );
      expect(
        session.submit('reed', {
          ...pickUp,
          commandId: 'release-recovered-weapon',
          order: { kind: 'drop-weapon', entityId },
        }),
      ).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      expect(session.observe('reed').groundWeapons).toEqual([
        expect.objectContaining({
          weaponId: ground[0].weaponId,
          weaponProfileId: profile,
          condition: ground[0].condition,
          droppedTick: 20,
        }),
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

  it('awards a contested object once and terminates the losing claim at the same tick', () => {
    const { session, commands } = startDrill('contested');
    try {
      for (const command of commands)
        expect(session.submit('reed', command)).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      expect(session.observe('reed').weaponPickups).toHaveLength(2);
      expect(session.advanceTicks(17)).toEqual([
        expect.objectContaining({
          commandId: commands[0].commandId,
          status: 'executed',
          executeTick: 19,
        }),
        expect.objectContaining({
          commandId: commands[1].commandId,
          status: 'cancelled',
          reason: 'weapon-unavailable',
          cancelledTick: 19,
        }),
      ]);
      expect(equipment(session, ENGAGEMENT_DEFENDER_ID).equipment?.weaponProfileId).toBe(
        'norse-axe',
      );
      expect(equipment(session, PICKUP_RESERVE_ID).equipment?.weaponMissing).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('rejects a visible item when a low block obstructs the hand', () => {
    const {
      session,
      commands: [pickUp],
    } = startDrill('blocked');
    try {
      expect(session.observe('reed').groundWeapons).toHaveLength(1);
      expect(session.submit('reed', pickUp)).toMatchObject({
        status: 'rejected',
        reason: 'weapon-unavailable',
      });
      expect(session.observe('reed').weaponPickups).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('cancels the pickup when the warrior moves during it', () => {
    const {
      session,
      commands: [pickUp],
    } = startDrill('friendly');
    try {
      expect(session.submit('reed', pickUp)).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      const ground = session.observe('reed').groundWeapons;
      const move = {
        ...pickUp,
        commandId: 'walk-away',
        order: { kind: 'move', destinationMeters: { x: 4, z: 0 } },
      } as const;
      expect(session.submit('reed', move)).toMatchObject({ status: 'accepted' });
      expect(session.advanceTicks(12)).toContainEqual(
        expect.objectContaining({ commandId: pickUp.commandId, status: 'cancelled' }),
      );
      expect(session.observe('reed').groundWeapons).toEqual(ground);
      expect(equipment(session, PICKUP_RESERVE_ID).equipment?.weaponMissing).toBe(true);
    } finally {
      session.dispose();
    }
  });
});
