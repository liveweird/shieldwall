import { beforeAll, expect, it } from 'vitest';
import { parseFactionObservation, type Scenario } from '../../packages/contracts/src/index.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createWoundInterruptionScenario,
  WOUND_INTERRUPTION_MODES,
} from '../../packages/simulation/src/woundInterruptionScenario.js';

const battleId = 'wound-interruption-test';
const windUp = { phase: 'wind-up', phaseStartedTick: 1, phaseEndsTick: 11 };
const ordinaryRecovery = { phase: 'recovery', phaseStartedTick: 11, phaseEndsTick: 27 };

beforeAll(initializeRapier);

function drill(scenario: Scenario) {
  const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  function at(tick: number) {
    battle.advanceTicks(tick - battle.tick);
    const view = parseFactionObservation(battle.observe('reed'));
    return {
      defender: view.ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!,
      events: view.meleeEvents?.filter((event) => event.tick === tick),
    };
  }
  return { battle, at };
}

it.each(WOUND_INTERRUPTION_MODES)(
  'preserves committed effort, earned wounds, original recovery, and replay for %s',
  (mode) => {
    const { battle, at } = drill(createWoundInterruptionScenario(mode));
    try {
      const opening = at(8).defender;
      expect(opening.meleeState).toEqual(windUp);
      expect(opening.condition?.wounds).toEqual([]);
      expect(opening.condition?.stamina).toBeCloseTo(0.955);
      const struck = at(9);
      const interrupted = mode === 'interrupted';
      const blocked = mode === 'blocked';
      expect(struck.events).toEqual([
        expect.objectContaining({
          attackerId: ENGAGEMENT_ATTACKER_ID,
          targetId: ENGAGEMENT_DEFENDER_ID,
          result: blocked ? 'shield-block' : 'hit',
          ...(blocked ? {} : { region: 'left-leg' }),
        }),
      ]);
      if (blocked) expect(struck.defender.condition?.wounds).toEqual([]);
      else {
        expect(struck.defender.condition?.wounds).toEqual([
          expect.objectContaining({ woundId: 'melee-q6y8cw', region: 'left-leg', kind: 'cut' }),
        ]);
        expect(struck.defender.condition!.wounds[0].severity).toBeCloseTo(0.586747, 6);
      }
      const interruptedRecovery = {
        phase: 'recovery',
        phaseStartedTick: 9,
        phaseEndsTick: 27,
        attackInterrupted: true,
      };
      expect(struck.defender.meleeState).toEqual(interrupted ? interruptedRecovery : windUp);
      expect(struck.defender.condition?.incapacitated).not.toBe(true);
      expect(struck.defender.condition?.stamina).toBe(opening.condition?.stamina);

      const visibleDefender = parseFactionObservation(battle.observe('hill')).enemyContacts.find(
        ({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID,
      );
      expect(visibleDefender).toMatchObject({
        visibility: 'visible',
        meleeState: interrupted ? interruptedRecovery : windUp,
      });
      expect(visibleDefender).not.toHaveProperty('condition');

      expect(at(11).events).toEqual(
        interrupted
          ? []
          : [
              expect.objectContaining({
                attackerId: ENGAGEMENT_DEFENDER_ID,
                result: 'shield-block',
              }),
            ],
      );
      const recovery = at(26).defender;
      expect(recovery.meleeState).toEqual(interrupted ? interruptedRecovery : ordinaryRecovery);
      expect(recovery.condition?.stamina).toBe(opening.condition?.stamina);
      expect(at(27).defender.meleeState).toEqual({
        phase: 'wind-up',
        phaseStartedTick: 27,
        phaseEndsTick: 37,
      });

      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  },
);

it('keeps the incoming cut under the threshold and resolves the original spear contact', () => {
  const { battle, at } = drill({ ...createWoundInterruptionScenario(), seed: 136_632 });
  try {
    const struck = at(9);
    expect(struck.events).toEqual([
      expect.objectContaining({
        attackerId: ENGAGEMENT_ATTACKER_ID,
        result: 'hit',
        region: 'left-arm',
      }),
    ]);
    expect(struck.defender.condition?.wounds).toHaveLength(1);
    expect(struck.defender.condition!.wounds[0].severity).toBeCloseTo(0.448239, 6);
    expect(struck.defender.meleeState).toEqual(windUp);
    expect(at(11)).toMatchObject({
      defender: { meleeState: ordinaryRecovery },
      events: [expect.objectContaining({ attackerId: ENGAGEMENT_DEFENDER_ID })],
    });
  } finally {
    battle.dispose();
  }
});

it('preserves both contacts due in the same tick even with an interruption-strength wound', () => {
  const scenario = { ...createWoundInterruptionScenario(), seed: 136_630 };
  const attacker = scenario.groups.find(({ memberIds }) =>
    memberIds.includes(ENGAGEMENT_ATTACKER_ID),
  )!;
  delete attacker.initialOrder;
  attacker.initialEngagementStance = 'remain-passive';
  const { battle, at } = drill(scenario);
  try {
    expect(at(2).defender.meleeState).toEqual(windUp);
    expect(
      battle.submit('hill', {
        schemaVersion: 1,
        commandId: 'wait-then-strike',
        battleId,
        issuerFactionId: 'hill',
        groupId: attacker.groupId,
        groupRevision: 1,
        order: { kind: 'engage' },
      }).status,
    ).toBe('accepted');
    expect(at(10).defender.condition?.wounds).toEqual([]);
    const contact = at(11);
    expect(contact.events).toEqual([
      expect.objectContaining({ attackerId: ENGAGEMENT_ATTACKER_ID, result: 'hit' }),
      expect.objectContaining({ attackerId: ENGAGEMENT_DEFENDER_ID, result: 'shield-block' }),
    ]);
    expect(contact.defender.condition!.wounds[0].severity).toBeCloseTo(0.638905, 6);
    expect(contact.defender.meleeState).toEqual(ordinaryRecovery);
  } finally {
    battle.dispose();
  }
});
