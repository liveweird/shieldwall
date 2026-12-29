import { describe, expect, it } from 'vitest';
import type { CommandOrder } from '../../packages/contracts/src/index.js';
import {
  createRaisedDeckCombatScenario,
  RAISED_DECK_COMBAT_HILL_ID,
  RAISED_DECK_COMBAT_REED_ID,
} from '../../packages/simulation/src/raisedDeckCombatScenario.js';
import { RAISED_DECK_GROUND_ID } from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const BATTLE_ID = 'raised-deck-combat-test';
function submit(battle: BattleSession, order: CommandOrder) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId: order.kind,
    issuerFactionId: 'reed',
    groupId: RAISED_DECK_COMBAT_REED_ID,
    groupRevision: 1,
    order,
  });
}

describe('opt-in Raised Deck combat', () => {
  it.each(['ground', 'deck'] as const)('shoots along the clear %s level', (layout) => {
    const battle = new BattleSession(BATTLE_ID, createRaisedDeckCombatScenario(layout));
    try {
      expect(submit(battle, { kind: 'shoot' }).status).toBe('accepted');
      battle.advanceTicks(300);
      const reed = battle.observe('reed');
      expect(reed.ownEntities[0].ammunition!.arrowsRemaining).toBeLessThan(3);
      expect(reed.rangedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'impact', targetId: RAISED_DECK_COMBAT_HILL_ID }),
        ]),
      );
      const trace = battle.exportTrace();
      const replayed = replayTrace(trace);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      battle.dispose();
    }
  });

  it('intercepts a live arrow when the upper defender is visible above the slab', () => {
    const scenario = createRaisedDeckCombatScenario('screened');
    scenario.entities[0].positionMeters.x = -9;
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(battle.observe('reed').enemyContacts[0]).toMatchObject({
        entityId: RAISED_DECK_COMBAT_HILL_ID,
        visibility: 'visible',
      });
      expect(submit(battle, { kind: 'shoot' }).status).toBe('accepted');
      battle.advanceTicks(300);
      const impact = battle
        .observe('reed')
        .rangedEvents!.find((event) => event.kind === 'impact' && event.result === 'terrain-hit');
      expect(impact?.positionMeters.y).toBeGreaterThanOrEqual(2.75 - 1e-8);
      expect(impact?.positionMeters.y).toBeLessThanOrEqual(3);
      expect(battle.observe('hill').ownEntities[0].condition!.wounds).toEqual([]);
    } finally {
      battle.dispose();
    }
  });

  it('screens the overlapping opponent while leaving ground movement open below the deck', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedDeckCombatScenario('screened'));
    try {
      expect(submit(battle, { kind: 'shoot' }).status).toBe('accepted');
      battle.advanceTicks(180);
      expect(battle.observe('reed').ownEntities[0].ammunition!.arrowsRemaining).toBe(3);
      expect(battle.observe('reed').enemyContacts).toHaveLength(0);
      expect(
        submit(battle, {
          kind: 'move',
          destinationSurfaceId: RAISED_DECK_GROUND_ID,
          destinationMeters: { x: 1.7, z: 0 },
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(120);
      expect(battle.observe('reed').ownGroups[0].movement?.status).toBe('arrived');
      expect(battle.observe('reed').ownEntities[0].positionMeters).toEqual({ x: 1.7, y: 0, z: 0 });
    } finally {
      battle.dispose();
    }
  });

  it('resolves blade contact above the flooring and keeps the matched defender below it clear', () => {
    for (const [layout, hit] of [
      ['deck', true],
      ['screened', false],
    ] as const) {
      const scenario = createRaisedDeckCombatScenario(layout);
      scenario.entities[0].positionMeters.x = -0.5;
      scenario.entities[1].positionMeters.x = 0.5;
      const battle = new BattleSession(BATTLE_ID, scenario);
      try {
        expect(submit(battle, { kind: 'engage' }).status).toBe('accepted');
        battle.advanceTicks(120);
        const contacts = battle.observe('reed').meleeEvents!;
        expect(
          contacts.some(
            ({ targetId, result }) =>
              targetId === RAISED_DECK_COMBAT_HILL_ID &&
              (result === 'hit' || result === 'shield-block'),
          ),
        ).toBe(hit);
      } finally {
        battle.dispose();
      }
    }
  });
});
