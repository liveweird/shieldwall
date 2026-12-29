import { beforeAll, expect, it } from 'vitest';

import type { CommandOrder, LivingEntity } from '../../packages/contracts/src/index.js';
import { sidearmRun, runHeadless } from '../../packages/simulation/src/headless.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { NORSE_BELT_KNIFE_PROFILE_ID } from '../../packages/simulation/src/equipment.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { RANGED_PROFILE } from '../../packages/simulation/src/rangedProfiles.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createSidearmScenario,
  SIDEARM_ARCHER_GROUP_ID,
  SIDEARM_ARCHER_ID,
  SIDEARM_LOADOUTS,
  SIDEARM_OUTER_POSITION,
  SIDEARM_INNER_POSITION,
} from '../../packages/simulation/src/sidearmScenario.js';

beforeAll(initializeRapier);
const battleId = 'sidearm-test';

function submit(battle: BattleSession, commandId: string, order: CommandOrder) {
  expect(
    battle.submit('reed', {
      schemaVersion: 1,
      battleId,
      commandId,
      issuerFactionId: 'reed',
      groupId: SIDEARM_ARCHER_GROUP_ID,
      groupRevision: 1,
      order,
    }),
  ).toMatchObject({ status: 'accepted' });
}

function archer(battle: BattleSession): LivingEntity {
  return battle.observe('reed').ownEntities.find(({ entityId }) => entityId === SIDEARM_ARCHER_ID)!;
}

it.each(SIDEARM_LOADOUTS)(
  'fires the final arrow and makes the timed %s switch before close engagement',
  (loadout) => {
    const battle = new BattleSession(
      battleId,
      createSidearmScenario(loadout),
      createRapierSpatialQueries,
    );
    try {
      const expectedWeapon = loadout === 'knife' ? NORSE_BELT_KNIFE_PROFILE_ID : 'norse-sword';
      expect(archer(battle).equipment?.weaponProfileId).toBe(expectedWeapon);
      expect(archer(battle).ammunition?.arrowsRemaining).toBe(1);
      submit(battle, 'shoot', { kind: 'shoot' });
      let releaseTick = 0;
      for (let tick = 1; tick <= 125; tick++) {
        battle.advanceTicks(1);
        const event = battle
          .observe('reed')
          .rangedEvents!.find(
            (candidate) =>
              candidate.kind === 'release' && candidate.shooterId === SIDEARM_ARCHER_ID,
          );
        if (!event) continue;
        releaseTick = event.tick;
        break;
      }
      expect(releaseTick).toBeGreaterThan(31);
      expect(archer(battle)).toMatchObject({
        ammunition: { arrowsRemaining: 0 },
        rangedState: {
          phase: 'recovery',
          phaseStartedTick: releaseTick,
          phaseEndsTick: releaseTick + RANGED_PROFILE.recoveryTicks,
        },
        weaponState: { mode: 'bow' },
      });
      submit(battle, 'request-melee-during-recovery', { kind: 'engage' });
      battle.advanceTicks(RANGED_PROFILE.recoveryTicks - 1);
      expect(archer(battle).weaponState?.mode).toBe('bow');
      expect(archer(battle).meleeState?.phase).toBe('ready');
      battle.advanceTicks(1);
      expect(archer(battle)).toMatchObject({
        weaponState: {
          mode: 'switching',
          from: 'bow',
          to: 'melee',
          phaseStartedTick: releaseTick + RANGED_PROFILE.recoveryTicks,
          phaseEndsTick: releaseTick + RANGED_PROFILE.recoveryTicks + RANGED_PROFILE.switchTicks,
        },
        rangedState: { phase: 'ready' },
      });
      battle.advanceTicks(RANGED_PROFILE.switchTicks - 1);
      expect(archer(battle).weaponState?.mode).toBe('switching');
      expect(archer(battle).meleeState?.phase).toBe('ready');
      battle.advanceTicks(1);
      expect(archer(battle).weaponState).toEqual({
        mode: 'melee',
        changedTick: releaseTick + RANGED_PROFILE.recoveryTicks + RANGED_PROFILE.switchTicks,
      });
      expect(archer(battle).equipment?.weaponProfileId).toBe(expectedWeapon);

      submit(battle, 'outer-mark', { kind: 'move', destinationMeters: SIDEARM_OUTER_POSITION });
      battle.advanceTicks(130);
      expect(archer(battle).positionMeters).toMatchObject(SIDEARM_OUTER_POSITION);
      const outer = battle.observe('reed').tick + 1;
      submit(battle, 'engage-outer', { kind: 'engage' });
      battle.advanceTicks(1);
      if (loadout === 'sword') {
        expect(archer(battle).meleeState).toMatchObject({
          phase: 'wind-up',
          phaseStartedTick: outer,
          phaseEndsTick: outer + 8,
        });
      } else {
        expect(archer(battle).meleeState?.phase).toBe('ready');
      }
      battle.advanceTicks(26);
      if (loadout === 'knife') {
        expect(archer(battle).meleeState?.phase).toBe('ready');
        expect(battle.observe('reed').meleeEvents!.some(({ tick }) => tick >= outer)).toBe(false);
      }
      submit(battle, 'inner-mark', { kind: 'move', destinationMeters: SIDEARM_INNER_POSITION });
      battle.advanceTicks(45);
      expect(archer(battle).positionMeters).toMatchObject(SIDEARM_INNER_POSITION);
      const inner = battle.observe('reed').tick + 1;
      const windUp = loadout === 'knife' ? 6 : 8;
      const recovery = loadout === 'knife' ? 10 : 13;
      submit(battle, 'engage-inner', { kind: 'engage' });
      battle.advanceTicks(1);
      expect(archer(battle).meleeState).toMatchObject({
        phase: 'wind-up',
        phaseStartedTick: inner,
        phaseEndsTick: inner + windUp,
      });
      battle.advanceTicks(windUp);
      expect(archer(battle).meleeState).toMatchObject({
        phase: 'recovery',
        phaseStartedTick: inner + windUp,
        phaseEndsTick: inner + windUp + recovery,
      });
      const melee = battle.observe('reed').meleeEvents!.find(({ tick }) => tick === inner + windUp);
      expect(melee?.result).toMatch(/hit|block/);
    } finally {
      battle.dispose();
    }
  },
);

it('records ordinary puncture wounds when the knife reaches an uncovered opponent', () => {
  const scenario = createSidearmScenario();
  const target = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
  target.facingRadians = 0;
  const targetGroup = scenario.groups.find(({ memberIds }) =>
    memberIds.includes(ENGAGEMENT_ATTACKER_ID),
  )!;
  targetGroup.initialFormation!.facingRadians = 0;
  const attacker = scenario.entities.find(({ entityId }) => entityId === SIDEARM_ARCHER_ID)!;
  attacker.positionMeters = { ...SIDEARM_INNER_POSITION, y: 0 };
  const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    submit(battle, 'engage-uncovered', { kind: 'engage' });
    battle.advanceTicks(45);
    expect(battle.observe('reed').meleeEvents).toContainEqual(
      expect.objectContaining({
        result: 'hit',
        attackerId: SIDEARM_ARCHER_ID,
        targetId: ENGAGEMENT_ATTACKER_ID,
      }),
    );
    expect(
      battle.observe('hill').ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)
        ?.condition?.wounds,
    ).toContainEqual(expect.objectContaining({ kind: 'puncture' }));
  } finally {
    battle.dispose();
  }
});

it('limits the knife to opted-in archers and replays both matched loadouts exactly', () => {
  const legacy = createEngagementStanceScenario('remain-passive', 'bow');
  legacy.entities.find(
    ({ entityId }) => entityId === SIDEARM_ARCHER_ID,
  )!.equipment!.weaponProfileId = NORSE_BELT_KNIFE_PROFILE_ID;
  expect(() => new BattleSession(battleId, legacy, createRapierSpatialQueries)).toThrow(
    /opted-in bow/,
  );
  const infantry = createSidearmScenario();
  const entity = infantry.entities.find(({ entityId }) => entityId === SIDEARM_ARCHER_ID)!;
  delete entity.equipment!.ranged;
  delete entity.ammunition;
  expect(() => new BattleSession(battleId, infantry, createRapierSpatialQueries)).toThrow(
    /opted-in bow/,
  );
  for (const loadout of SIDEARM_LOADOUTS) {
    const trace = runHeadless(sidearmRun(loadout), createRapierSpatialQueries);
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
  }
});
