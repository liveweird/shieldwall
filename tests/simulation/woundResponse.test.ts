import { beforeAll, expect, it } from 'vitest';
import { parseFactionObservation, type Scenario } from '../../packages/contracts/src/index.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { runHeadless, woundResponseRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { woundResponsePreparationTicks } from '../../packages/simulation/src/woundResponse.js';
import {
  createWoundResponseScenario,
  WOUND_RESPONSE_ATTACKER_GROUP_ID,
  WOUND_RESPONSE_MODES,
} from '../../packages/simulation/src/woundResponseScenario.js';

const battleId = 'wound-response-test';
const interval = {
  entityId: ENGAGEMENT_DEFENDER_ID,
  woundId: 'melee-q6y8cw',
  startedTick: 9,
  expiresTick: 39,
};

beforeAll(initializeRapier);

function drill(scenario: Scenario, id = battleId) {
  const battle = new BattleSession(id, scenario, createRapierSpatialQueries);
  function at(tick: number) {
    battle.advanceTicks(tick - battle.tick);
    const view = parseFactionObservation(battle.observe('reed'));
    return {
      responses: view.ownWoundResponses,
      defender: view.ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!,
      events: view.meleeEvents?.filter((event) => event.tick === tick),
    };
  }
  return { battle, at };
}

it.each(WOUND_RESPONSE_MODES)('qualifies the opening and next commitment in %s', (mode) => {
  const { battle, at } = drill(createWoundResponseScenario(mode));
  try {
    const original = at(8);
    expect(original.responses).toEqual(mode === 'control' ? undefined : []);
    expect(original.defender.meleeState).toEqual({
      phase: 'wind-up',
      phaseStartedTick: 1,
      phaseEndsTick: 11,
    });
    const struck = at(9);
    expect(struck.events).toEqual([
      expect.objectContaining({
        attackerId: ENGAGEMENT_ATTACKER_ID,
        targetId: ENGAGEMENT_DEFENDER_ID,
        result: mode === 'blocked' ? 'shield-block' : 'hit',
      }),
    ]);
    expect(struck.responses).toEqual(
      mode === 'control' ? undefined : mode === 'blocked' ? [] : [interval],
    );
    expect(struck.defender.condition?.stamina).toBe(original.defender.condition?.stamina);
    if (mode === 'blocked') {
      expect(struck.defender.condition?.wounds).toEqual([]);
      expect(struck.defender.meleeState).toEqual(original.defender.meleeState);
    } else {
      expect(struck.defender.condition!.wounds[0].severity).toBeCloseTo(0.586747, 6);
      expect(struck.defender.meleeState).toEqual({
        phase: 'recovery',
        phaseStartedTick: 9,
        phaseEndsTick: 27,
        attackInterrupted: true,
      });
    }
    const hill = parseFactionObservation(battle.observe('hill'));
    expect(hill.ownWoundResponses).toEqual(mode === 'control' ? undefined : []);
    const observedDefender = hill.enemyContacts.find(
      ({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID,
    );
    expect(observedDefender?.visibility).toBe('visible');
    expect(observedDefender).not.toHaveProperty('condition');
    expect(observedDefender).not.toHaveProperty('woundResponse');

    const next = at(27);
    expect(next.defender.meleeState).toEqual({
      phase: 'wind-up',
      phaseStartedTick: 27,
      phaseEndsTick: mode === 'response' ? 39 : 37,
    });
  } finally {
    battle.dispose();
  }
});

it('eases through three bands and expires without erasing blood loss or advancing the committed strike', () => {
  expect(
    [8, 9, 18, 19, 28, 29, 38, 39].map((tick) => woundResponsePreparationTicks(interval, tick)),
  ).toEqual([0, 3, 3, 2, 2, 1, 1, 0]);
  const run = woundResponseRun('response', true);
  const { battle, at } = drill(run.scenario, run.battleId);
  try {
    const struck = at(9);
    const { boundFactionId, command } = run.commands![0];
    expect(battle.submit(boundFactionId, command).status).toBe('accepted');
    const preparing = at(38);
    expect(preparing.responses).toEqual([interval]);
    expect(preparing.defender.meleeState).toEqual({
      phase: 'wind-up',
      phaseStartedTick: 27,
      phaseEndsTick: 39,
    });
    const expired = at(39);
    expect(expired.responses).toEqual([]);
    expect(expired.defender.condition?.wounds).toEqual(struck.defender.condition?.wounds);
    expect(expired.defender.condition?.bloodLossFraction).toBeGreaterThan(0);
    expect(expired.events).toContainEqual(
      expect.objectContaining({ attackerId: ENGAGEMENT_DEFENDER_ID, tick: 39 }),
    );
  } finally {
    battle.dispose();
  }
});

it('does not create a response for an under-threshold contact or an incapacitating wound', () => {
  const under = drill({ ...createWoundResponseScenario(), seed: 136_632 });
  try {
    const struck = under.at(9);
    expect(struck.responses).toEqual([]);
    expect(struck.defender.condition!.wounds[0].severity).toBeCloseTo(0.448239, 6);
    expect(struck.defender.meleeState?.phase).toBe('wind-up');
  } finally {
    under.battle.dispose();
  }
  const scenario = createWoundResponseScenario();
  const defender = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  defender.condition!.wounds = [
    { woundId: 'left-bruise', region: 'left-leg', kind: 'blunt', severity: 0.63 },
    { woundId: 'right-bruise', region: 'right-leg', kind: 'blunt', severity: 0.63 },
  ];
  const injured = drill(scenario);
  try {
    const struck = injured.at(9);
    expect(struck.defender.condition?.wounds).toHaveLength(3);
    expect(struck.defender.condition?.incapacitated).toBe(true);
    expect(struck.responses).toEqual([]);
  } finally {
    injured.battle.dispose();
  }
});

it('restarts one interval on a later qualifying impact without stacking extra ticks', () => {
  const { battle, at } = drill({ ...createWoundResponseScenario(), seed: 136_638 });
  try {
    expect(at(9).responses).toEqual([{ ...interval, woundId: 'melee-10u577p' }]);
    const second = at(30);
    expect(second.events).toContainEqual(
      expect.objectContaining({ attackerId: ENGAGEMENT_ATTACKER_ID, result: 'hit' }),
    );
    expect(second.defender.condition?.wounds).toHaveLength(2);
    expect(second.responses).toEqual([
      { ...interval, woundId: 'melee-1vv0b9u', startedTick: 30, expiresTick: 60 },
    ]);
    expect(woundResponsePreparationTicks(second.responses?.[0], 30)).toBe(3);
  } finally {
    battle.dispose();
  }
});

it('records the first qualifying wound when two actual impacts are committed in the same tick', () => {
  const scenario = { ...createWoundResponseScenario(), seed: 136_629 };
  const attacker = structuredClone(
    scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!,
  );
  attacker.entityId = 'hill-second-attacker-1';
  attacker.positionMeters.x = 0.95;
  attacker.facingRadians = (Math.atan2(-0.95, -0.18) + Math.PI * 2) % (Math.PI * 2);
  scenario.entities.unshift(attacker);
  scenario.groups.push({
    groupId: 'hill-second-attacker',
    factionId: 'hill',
    memberIds: [attacker.entityId],
    initialOrder: { kind: 'engage' },
  });
  const { battle, at } = drill(scenario);
  try {
    const struck = at(9);
    expect(struck.events).toEqual([
      expect.objectContaining({ attackerId: attacker.entityId, result: 'hit' }),
      expect.objectContaining({ attackerId: ENGAGEMENT_ATTACKER_ID, result: 'hit' }),
    ]);
    expect(struck.defender.condition?.wounds).toHaveLength(2);
    expect(struck.defender.condition?.wounds.every(({ severity }) => severity >= 0.5)).toBe(true);
    expect(struck.responses).toEqual([{ ...interval, woundId: 'melee-ukrj8f' }]);
  } finally {
    battle.dispose();
  }
});

it('resolves both due strikes before publishing a response on that same tick', () => {
  const scenario = { ...createWoundResponseScenario(), seed: 136_630 };
  const attacker = scenario.groups.find(
    ({ groupId }) => groupId === WOUND_RESPONSE_ATTACKER_GROUP_ID,
  )!;
  delete attacker.initialOrder;
  const { battle, at } = drill(scenario);
  try {
    at(2);
    expect(
      battle.submit('hill', {
        schemaVersion: 1,
        battleId,
        commandId: 'wait-then-strike',
        issuerFactionId: 'hill',
        groupId: attacker.groupId,
        groupRevision: 1,
        order: { kind: 'engage' },
      }).status,
    ).toBe('accepted');
    const contact = at(11);
    expect(contact.events).toEqual([
      expect.objectContaining({ attackerId: ENGAGEMENT_ATTACKER_ID, result: 'hit' }),
      expect.objectContaining({ attackerId: ENGAGEMENT_DEFENDER_ID, result: 'shield-block' }),
    ]);
    expect(contact.responses).toEqual([
      {
        entityId: ENGAGEMENT_DEFENDER_ID,
        woundId: contact.defender.condition?.wounds[0].woundId,
        startedTick: 11,
        expiresTick: 41,
      },
    ]);
    expect(contact.defender.meleeState).toEqual({
      phase: 'recovery',
      phaseStartedTick: 11,
      phaseEndsTick: 27,
    });
  } finally {
    battle.dispose();
  }
});

it('requires the private observation field only under the opt-in rule', () => {
  const newRule = drill(createWoundResponseScenario());
  const legacy = drill(createWoundResponseScenario('control'));
  try {
    newRule.at(9);
    legacy.at(9);
    const { ownWoundResponses, ...omitted } = newRule.battle.observe('reed');
    expect(ownWoundResponses).toEqual([interval]);
    expect(() => parseFactionObservation(omitted)).toThrow(/ownWoundResponses/);
    expect(() =>
      parseFactionObservation({ ...legacy.battle.observe('reed'), ownWoundResponses }),
    ).toThrow(/ownWoundResponses/);
  } finally {
    newRule.battle.dispose();
    legacy.battle.dispose();
  }
});

it.each([
  ...WOUND_RESPONSE_MODES.map((mode) => woundResponseRun(mode)),
  woundResponseRun('response', true),
])('replays $scenario.scenarioId through tick $finalTick byte for byte', (run) => {
  const trace = runHeadless(run, createRapierSpatialQueries);
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
});
