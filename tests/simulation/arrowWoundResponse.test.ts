import { beforeAll, expect, it } from 'vitest';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import { ARROW_WOUND_RESPONSE_MODES } from '../../packages/simulation/src/arrowWoundResponseScenario.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { arrowWoundResponseRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { WOUND_RESPONSE_V2_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createWoundResponseScenario } from '../../packages/simulation/src/woundResponseScenario.js';

const wound = {
  woundId: 'arrow-jf52bu',
  region: 'right-arm',
  kind: 'puncture',
  severity: 0.5067982276598839,
};
const response = {
  entityId: ENGAGEMENT_DEFENDER_ID,
  woundId: wound.woundId,
  startedTick: 110,
  expiresTick: 140,
};

beforeAll(initializeRapier);

function defenderView(battle: BattleSession) {
  const observation = parseFactionObservation(battle.observe('reed'));
  const defender = observation.ownEntities.find(
    ({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID,
  )!;
  return { observation, defender };
}

it.each(ARROW_WOUND_RESPONSE_MODES)(
  'applies the same real puncture and its rule-specific preparation in %s',
  (mode) => {
    const run = arrowWoundResponseRun(mode);
    const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
    try {
      battle.advanceTicks(91);
      const release = parseFactionObservation(battle.observe('hill')).rangedEvents?.find(
        ({ kind }) => kind === 'release',
      );
      expect(release).toMatchObject({ tick: 91, shooterId: ENGAGEMENT_ATTACKER_ID });
      expect(defenderView(battle).observation.ownWoundResponses).toEqual([]);

      battle.advanceTicks(18);
      const before = defenderView(battle);
      expect(before.defender.condition?.wounds).toEqual([]);
      expect(before.observation.ownWoundResponses).toEqual([]);

      battle.advanceTicks(1);
      const hill = parseFactionObservation(battle.observe('hill'));
      expect(hill.rangedEvents).toContainEqual(
        expect.objectContaining({
          kind: 'impact',
          projectileId: release?.projectileId,
          tick: 110,
          result: 'body-hit',
          targetId: ENGAGEMENT_DEFENDER_ID,
          region: 'right-arm',
        }),
      );
      expect(hill.ownWoundResponses).toEqual([]);
      expect(
        hill.enemyContacts.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID),
      ).not.toHaveProperty('condition');

      const struck = defenderView(battle);
      expect(struck.defender.condition?.wounds).toEqual([wound]);
      expect(struck.defender.condition?.incapacitated).toBe(false);
      expect(struck.defender.meleeState?.phase).toBe('ready');
      expect(struck.observation.ownWoundResponses).toEqual(mode === 'response' ? [response] : []);
      expect(struck.observation.enemyContacts.map(({ entityId }) => entityId)).toEqual([
        'hill-stance-reserve-1',
      ]);
      expect(struck.observation.rangedEvents).toEqual([]);
      expect(() =>
        parseFactionObservation({ ...struck.observation, ownWoundResponses: undefined }),
      ).toThrow(/ownWoundResponses/);

      const [{ boundFactionId, command }] = run.commands!;
      expect(battle.submit(boundFactionId, command)).toMatchObject({
        status: 'accepted',
        executeTick: 111,
      });
      battle.advanceTicks(1);
      const strikeTick = mode === 'response' ? 126 : 123;
      expect(defenderView(battle).defender.meleeState).toEqual({
        phase: 'wind-up',
        phaseStartedTick: 111,
        phaseEndsTick: strikeTick,
      });
      battle.advanceTicks(strikeTick - 111);
      expect(defenderView(battle).observation.meleeEvents).toContainEqual(
        expect.objectContaining({ attackerId: ENGAGEMENT_DEFENDER_ID, tick: strikeTick }),
      );
      battle.advanceTicks(140 - strikeTick);
      const expired = defenderView(battle);
      expect(expired.observation.ownWoundResponses).toEqual([]);
      expect(expired.defender.condition?.wounds).toEqual([wound]);
      expect(expired.defender.condition?.bloodLossFraction).toBeGreaterThan(0);
    } finally {
      battle.dispose();
    }
  },
);

it('retains a strike committed before the arrow and still resolves it on its original tick', () => {
  const run = arrowWoundResponseRun('response');
  const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    battle.advanceTicks(100);
    const [{ boundFactionId, command }] = run.commands!;
    expect(battle.submit(boundFactionId, command)).toMatchObject({
      status: 'accepted',
      executeTick: 101,
    });
    battle.advanceTicks(1);
    const committed = defenderView(battle).defender.meleeState;
    expect(committed).toEqual({ phase: 'wind-up', phaseStartedTick: 101, phaseEndsTick: 111 });

    battle.advanceTicks(9);
    const struck = defenderView(battle);
    expect(struck.observation.ownWoundResponses).toEqual([response]);
    expect(struck.defender.meleeState).toEqual(committed);

    battle.advanceTicks(1);
    expect(defenderView(battle).observation.meleeEvents).toContainEqual(
      expect.objectContaining({ attackerId: ENGAGEMENT_DEFENDER_ID, tick: 111 }),
    );
  } finally {
    battle.dispose();
  }
});

it('clears the private response when the qualifying puncture incapacitates the defender', () => {
  const { battleId, scenario } = arrowWoundResponseRun('response');
  scenario.seed = 136_709;
  scenario.entities[0].condition!.wounds = [
    { woundId: 'earlier-bruise', region: 'head', kind: 'blunt', severity: 0.31 },
  ];
  const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    battle.advanceTicks(109);
    const before = defenderView(battle);
    expect(before.defender.condition?.incapacitated).toBe(false);
    expect(before.observation.ownWoundResponses).toEqual([]);

    battle.advanceTicks(1);
    const struck = defenderView(battle);
    expect(struck.defender.condition?.wounds[1]).toMatchObject({
      kind: 'puncture',
      region: 'head',
      severity: expect.any(Number),
    });
    expect(struck.defender.condition!.wounds[1].severity).toBeGreaterThan(0.5);
    expect(struck.defender.condition?.incapacitated).toBe(true);
    expect(struck.observation.ownWoundResponses).toEqual([]);
  } finally {
    battle.dispose();
  }
});

it('keeps the active melee wound response identical to v1', () => {
  const scenario = createWoundResponseScenario();
  const previous = new BattleSession('melee-v1', scenario, createRapierSpatialQueries);
  const current = new BattleSession(
    'melee-v2',
    { ...scenario, rulesetId: WOUND_RESPONSE_V2_RULESET_ID },
    createRapierSpatialQueries,
  );
  try {
    for (const step of [9, 18, 12]) {
      previous.advanceTicks(step);
      current.advanceTicks(step);
      const expected = defenderView(previous);
      const actual = defenderView(current);
      expect(actual.defender).toEqual(expected.defender);
      expect(actual.observation.ownWoundResponses).toEqual(expected.observation.ownWoundResponses);
      expect(actual.observation.meleeEvents).toEqual(expected.observation.meleeEvents);
    }
  } finally {
    previous.dispose();
    current.dispose();
  }
});

it.each(ARROW_WOUND_RESPONSE_MODES)('replays the arrow response in %s byte for byte', (mode) => {
  const trace = runHeadless(arrowWoundResponseRun(mode), createRapierSpatialQueries);
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
});
