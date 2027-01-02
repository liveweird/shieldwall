import { beforeAll, expect, it } from 'vitest';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import {
  createFreshLegWoundScenario,
  FRESH_LEG_WOUND_DESTINATION,
  FRESH_LEG_WOUND_OPENING_TICK as impactTick,
  type FreshLegWoundMode,
} from '../../packages/simulation/src/freshLegWoundScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { ENGAGEMENT_STANCE_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const battleId = 'fresh-leg-wound-test';
const origin = { x: 0, y: 0, z: 0 };

beforeAll(initializeRapier);

function run(mode: FreshLegWoundMode) {
  const scenario = createFreshLegWoundScenario(mode);
  expect(scenario.rulesetId).toBe(ENGAGEMENT_STANCE_RULESET_ID);
  const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  const view = () => parseFactionObservation(battle.observe('reed', false, false, true));
  const defender = () =>
    view().ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  const group = () =>
    view().ownGroups.find(({ groupId }) => groupId === ENGAGEMENT_DEFENDER_GROUP_ID)!;
  try {
    battle.advanceTicks(impactTick - 1);
    expect(defender()).toMatchObject({
      condition: { wounds: [], bloodLossFraction: 0 },
      positionMeters: origin,
    });
    battle.advanceTicks(1);
    expect(view().meleeEvents).toEqual([
      expect.objectContaining({
        tick: impactTick,
        attackerId: ENGAGEMENT_ATTACKER_ID,
        targetId: ENGAGEMENT_DEFENDER_ID,
        result: mode === 'injured' ? 'hit' : 'shield-block',
        ...(mode === 'injured' ? { region: 'left-leg' } : {}),
      }),
    ]);
    const struck = defender();
    expect(struck.condition?.incapacitated).not.toBe(true);
    expect(struck.moraleState?.status).toBe('steady');
    expect(struck.condition!.wounds).toHaveLength(mode === 'injured' ? 1 : 0);
    if (mode === 'injured') {
      expect(struck.condition!.wounds[0]).toMatchObject({ kind: 'cut', region: 'left-leg' });
      expect(struck.condition!.wounds[0].severity).toBeCloseTo(0.5867472466, 8);
    }

    expect(
      battle.submit('reed', {
        schemaVersion: 1,
        battleId,
        issuerFactionId: 'reed',
        commandId: 'walk-same-route',
        groupId: ENGAGEMENT_DEFENDER_GROUP_ID,
        groupRevision: group().revision,
        order: { kind: 'move', destinationMeters: FRESH_LEG_WOUND_DESTINATION },
      }).status,
    ).toBe('accepted');
    expect(battle.advanceTicks(1)).toMatchObject([
      { commandId: 'walk-same-route', status: 'executed', executeTick: impactTick + 1 },
    ]);
    const firstStep = Math.abs(defender().positionMeters.z);
    let distanceAtThirtyTicks = 0;
    for (let offset = 1; offset <= 180; offset++) {
      const walker = defender();
      expect(walker.positionMeters.x).toBe(0);
      expect(walker.positionMeters.y).toBe(0);
      expect(walker.condition?.incapacitated).not.toBe(true);
      if (offset === 30) distanceAtThirtyTicks = Math.abs(walker.positionMeters.z);
      if (group().movement?.status === 'arrived') break;
      battle.advanceTicks(1);
    }
    expect(group().movement).toMatchObject({ status: 'arrived', commandId: 'walk-same-route' });
    const walker = defender();
    expect(walker.positionMeters).toEqual({ x: 0, y: 0, z: -6 });
    expect(walker.condition?.wounds).toEqual(struck.condition?.wounds);
    expect(walker.moraleState?.status).toBe('steady');
    expect(walker.equipment).toEqual(struck.equipment);
    const blood = view().ownBloodMarks!;
    if (mode === 'injured') {
      expect(walker.condition!.bloodLossFraction).toBeGreaterThan(0);
      expect(blood.length).toBeGreaterThan(2);
      expect(blood.some(({ positionMeters }) => positionMeters.z < -2)).toBe(true);
    } else {
      expect(walker.condition!.bloodLossFraction).toBe(0);
      expect(blood).toEqual([]);
    }
    const trace = battle.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
    } finally {
      replay.dispose();
    }
    return { firstStep, distanceAtThirtyTicks, arrivalTick: battle.tick, marks: blood.length };
  } finally {
    battle.dispose();
  }
}

it('takes longer to walk the same flat route after a fresh surviving leg cut', () => {
  const injured = run('injured');
  const blocked = run('blocked');
  expect(injured.firstStep).toBeGreaterThan(0);
  expect(injured.firstStep).toBeLessThan(blocked.firstStep);
  expect(injured.distanceAtThirtyTicks).toBeLessThan(blocked.distanceAtThirtyTicks);
  expect(blocked.arrivalTick).toBe(120);
  expect(injured.arrivalTick).toBe(147);
  expect(injured.marks).toBeGreaterThan(blocked.marks);
});
