import { beforeAll, expect, it } from 'vitest';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { ENGAGEMENT_STANCE_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createWoundMoraleScenario,
  WOUND_MORALE_CHECKPOINTS,
  WOUND_MORALE_MODES,
  type WoundMoraleMode,
} from '../../packages/simulation/src/woundMoraleScenario.js';

const battleId = 'wound-morale-test';
const [impactTick, retreatTick] = WOUND_MORALE_CHECKPOINTS;
const origin = { x: 0, y: 0, z: 0 };

beforeAll(initializeRapier);

function observe(mode: WoundMoraleMode) {
  const scenario = createWoundMoraleScenario(mode);
  expect(scenario.rulesetId).toBe(ENGAGEMENT_STANCE_RULESET_ID);
  const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  function at(tick: number) {
    battle.advanceTicks(tick - battle.tick);
    const reed = parseFactionObservation(battle.observe('reed'));
    const hill = parseFactionObservation(battle.observe('hill'));
    const allFighters = [...reed.ownEntities, ...hill.ownEntities];
    expect(allFighters).toHaveLength(scenario.entities.length);
    expect(allFighters.every(({ condition }) => !condition?.incapacitated)).toBe(true);
    return {
      defender: reed.ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!,
      group: reed.ownGroups.find(({ groupId }) => groupId === ENGAGEMENT_DEFENDER_GROUP_ID)!,
      events: reed.meleeEvents?.filter((event) => event.tick === tick),
    };
  }
  try {
    const initial = at(0);
    const before = at(impactTick - 1);
    const impact = at(impactTick);
    const firstRetreatStep = at(impactTick + 1);
    const later = at(retreatTick);
    expect(before.defender.condition?.wounds).toEqual([]);
    expect(before.defender.positionMeters).toEqual(origin);
    expect(before.group.movementMemberIds).toEqual([ENGAGEMENT_DEFENDER_ID]);
    expect(impact.defender.positionMeters).toEqual(origin);
    expect(later.defender.condition?.wounds).toEqual(impact.defender.condition?.wounds);

    const trace = battle.exportTrace();
    expect(trace.commands).toEqual([]);
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
    } finally {
      replay.dispose();
    }
    return { initial, before, impact, firstRetreatStep, later };
  } finally {
    battle.dispose();
  }
}

it('routes only the shaken fighter who receives the matched fresh cut', () => {
  const [rout, steady, blocked] = WOUND_MORALE_MODES.map(observe);
  expect(rout.initial.defender.condition?.morale).toBe(0.3);
  expect(blocked.initial.defender.condition?.morale).toBe(0.3);
  expect(steady.initial.defender.condition?.morale).toBe(0.7);
  expect(rout.before.defender.condition?.morale).toBeCloseTo(0.298792, 6);
  expect(steady.before.defender.condition?.morale).toBeCloseTo(0.698792, 6);
  expect(blocked.before.defender.condition?.morale).toBeCloseTo(0.298788, 6);

  expect(rout.impact.events).toEqual(steady.impact.events);
  expect(rout.impact.events).toEqual([
    expect.objectContaining({
      tick: impactTick,
      attackerId: ENGAGEMENT_ATTACKER_ID,
      targetId: ENGAGEMENT_DEFENDER_ID,
      result: 'hit',
      region: 'left-leg',
    }),
  ]);
  expect(blocked.impact.events).toEqual([
    expect.objectContaining({
      tick: impactTick,
      attackerId: ENGAGEMENT_ATTACKER_ID,
      targetId: ENGAGEMENT_DEFENDER_ID,
      result: 'shield-block',
    }),
  ]);
  const wound = rout.impact.defender.condition!.wounds[0];
  expect(wound).toMatchObject({ kind: 'cut', region: 'left-leg' });
  expect(wound.severity).toBeCloseTo(0.586747, 6);
  expect(rout.impact.defender.condition?.wounds).toEqual([wound]);
  expect(steady.impact.defender.condition?.wounds).toEqual([wound]);
  expect(blocked.impact.defender.condition?.wounds).toEqual([]);
  expect(rout.impact.defender.condition?.morale).toBeCloseTo(0.181256, 6);
  expect(steady.impact.defender.condition?.morale).toBeCloseTo(0.581256, 6);
  expect(blocked.impact.defender.condition?.morale).toBeCloseTo(0.298636, 6);

  expect(rout.before.defender.moraleState?.status).toBe('shaken');
  expect(rout.impact.defender.moraleState).toMatchObject({
    status: 'routing',
    changedTick: impactTick,
  });
  expect(rout.impact.group).toMatchObject({
    memberIds: [ENGAGEMENT_DEFENDER_ID],
    movementMemberIds: [],
    activeOrder: { kind: 'hold' },
    movement: { status: 'blocked', reason: 'morale' },
  });
  expect(rout.firstRetreatStep.defender.positionMeters.x).toBeGreaterThan(0);
  expect(rout.later.defender.positionMeters.x).toBeGreaterThan(0.8);
  expect(rout.later.defender.positionMeters.z).toBeLessThan(0);
  expect(rout.later.defender.moraleState?.status).toBe('routing');
  expect(rout.later.group.activeOrder.kind).toBe('hold');
  expect(rout.later.group.movementMemberIds).toEqual([]);

  for (const [control, status] of [
    [steady, 'steady'],
    [blocked, 'shaken'],
  ] as const) {
    expect(control.before.defender.moraleState?.status).toBe(status);
    expect(control.impact.defender.moraleState?.status).toBe(status);
    expect(control.later.defender.moraleState?.status).toBe(status);
    expect(control.later.defender.positionMeters).toEqual(origin);
    expect(control.later.group).toMatchObject({
      memberIds: [ENGAGEMENT_DEFENDER_ID],
      movementMemberIds: [ENGAGEMENT_DEFENDER_ID],
      activeOrder: { kind: 'hold' },
      movement: { status: 'holding' },
    });
  }
});
