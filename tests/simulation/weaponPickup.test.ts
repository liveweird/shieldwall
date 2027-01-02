import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { createRangedScenario } from '../../packages/simulation/src/demoScenario.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { weaponLossRun, weaponPickupRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { WEAPON_PICKUP_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { observedWeaponPickupIsBlocked } from '../../packages/simulation/src/weaponPossession.js';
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
      const observation = session.observe('reed');
      const ground = observation.groundWeapons!;
      expect(ground).toHaveLength(1);
      expect(
        observedWeaponPickupIsBlocked(
          observation,
          equipment(session, ENGAGEMENT_DEFENDER_ID),
          ground[0],
        ),
      ).toBe(true);
      expect(session.submit('reed', pickUp)).toMatchObject({
        status: 'rejected',
        reason: 'weapon-unavailable',
      });
      expect(session.observe('reed').weaponPickups).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('rejects a visible item when another warrior is physically in the way', () => {
    const drill = weaponPickupRun('friendly');
    const blocker = drill.scenario.entities.find(
      ({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID,
    )!;
    blocker.positionMeters = { x: 0.63, y: 0, z: 0.27 };
    blocker.facingRadians = 0;
    const reserve = drill.scenario.entities.find(({ entityId }) => entityId === PICKUP_RESERVE_ID)!;
    reserve.positionMeters = { x: 1.27, y: 0, z: 0.27 };
    reserve.facingRadians = Math.PI * 1.5;
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    const [release, { command: pickUp }] = drill.commands!;
    try {
      session.submit(release.boundFactionId, release.command);
      session.advanceTicks(1);
      const observation = session.observe('reed');
      const ground = observation.groundWeapons!;
      expect(ground).toHaveLength(1);
      const observer = equipment(session, PICKUP_RESERVE_ID);
      expect(
        observation.enemyContacts.find(({ entityId }) => entityId === blocker.entityId)?.visibility,
      ).toBe('visible');
      expect(observedWeaponPickupIsBlocked(observation, observer, ground[0])).toBe(true);
      const contact = observation.enemyContacts.find(
        ({ entityId }) => entityId === blocker.entityId,
      )!;
      const friendlyBlocker = {
        ...observation,
        ownEntities: [observer, { ...blocker, factionId: observer.factionId }],
        enemyContacts: [],
      };
      expect(observedWeaponPickupIsBlocked(friendlyBlocker, observer, ground[0])).toBe(true);
      const lastSeen = {
        ...observation,
        ownEntities: [observer],
        enemyContacts: [{ ...contact, visibility: 'last-seen' as const }],
      };
      expect(observedWeaponPickupIsBlocked(lastSeen, observer, ground[0])).toBe(false);
      expect(session.submit('reed', pickUp)).toMatchObject({
        status: 'rejected',
        reason: 'weapon-unavailable',
      });
    } finally {
      session.dispose();
    }
  });

  it('cancels a pickup on switching to the bow and rejects another attempt during the draw', () => {
    const drill = weaponPickupRun('friendly');
    const reserve = drill.scenario.entities.find(({ entityId }) => entityId === PICKUP_RESERVE_ID)!;
    const bowman = createRangedScenario().entities.find(({ equipment }) => equipment?.ranged)!;
    reserve.equipment!.ranged = bowman.equipment!.ranged;
    reserve.ammunition = { arrowsRemaining: 3 };
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    const [release, { command: pickUp }] = drill.commands!;
    try {
      session.submit(release.boundFactionId, release.command);
      session.advanceTicks(1);
      expect(session.submit('reed', pickUp)).toMatchObject({ status: 'accepted' });
      session.advanceTicks(1);
      expect(session.observe('reed').weaponPickups).toHaveLength(1);
      session.submit('reed', { ...pickUp, commandId: 'shoot-instead', order: { kind: 'shoot' } });
      expect(session.advanceTicks(1)).toContainEqual(
        expect.objectContaining({ commandId: pickUp.commandId, status: 'cancelled' }),
      );
      session.advanceTicks(30);
      expect(equipment(session, PICKUP_RESERVE_ID)).toMatchObject({
        weaponState: { mode: 'bow' },
        rangedState: { phase: 'drawing' },
      });
      expect(
        session.submit('reed', { ...pickUp, commandId: 'recover-while-drawing' }),
      ).toMatchObject({
        status: 'rejected',
        reason: 'weapon-unavailable',
      });
      expect(session.observe('reed').groundWeapons).toHaveLength(1);
    } finally {
      session.dispose();
    }
  });

  it('requires sufficient grip to re-equip the weapon an injured warrior has just dropped', () => {
    const { battleId, scenario } = weaponLossRun('grip');
    scenario.rulesetId = WEAPON_PICKUP_RULESET_ID;
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(30);
      const ground = session.observe('reed').groundWeapons!;
      expect(ground).toHaveLength(1);
      expect(equipment(session, ENGAGEMENT_DEFENDER_ID).condition?.incapacitated).toBe(false);
      expect(
        session.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: 'retry-failed-grip',
          issuerFactionId: 'reed',
          groupId: ENGAGEMENT_DEFENDER_GROUP_ID,
          groupRevision: 1,
          order: {
            kind: 'pick-up-weapon',
            entityId: ENGAGEMENT_DEFENDER_ID,
            weaponId: ground[0].weaponId,
          },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'weapon-unavailable' });
      expect(session.observe('reed').groundWeapons).toEqual(ground);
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
