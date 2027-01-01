import { beforeAll, describe, expect, it } from 'vitest';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createWoundTimingScenario,
  WOUND_TIMINGS,
  type WoundTiming,
} from '../../packages/simulation/src/woundTimingScenario.js';

beforeAll(initializeRapier);

function start(timing: WoundTiming): BattleSession {
  const scenario = createWoundTimingScenario(timing);
  return new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
}

function observeDefender(session: BattleSession) {
  const view = session.observe('reed', false, false, true);
  const defender = view.ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  return {
    condition: defender.condition!,
    equipment: defender.equipment!,
    positionMeters: defender.positionMeters,
    hits: view.meleeEvents?.filter(({ result }) => result === 'hit'),
    weapons: view.groundWeapons,
    marks: view.ownBloodMarks,
  };
}

describe('L19 wound timing', () => {
  it('distinguishes incapacity on impact from later blood loss after an identical cut', () => {
    const immediate = start('immediate');
    const delayed = start('delayed');
    try {
      for (const battle of [immediate, delayed]) {
        battle.advanceTicks(8);
        const before = observeDefender(battle);
        expect(before.condition).toMatchObject({ incapacitated: false, bloodLossFraction: 0.4191 });
        expect(before.hits).toEqual([]);
        expect(before.weapons).toEqual([]);
        expect(before.marks).toEqual([]);
        battle.advanceTicks(1);
      }

      const onImpact = observeDefender(immediate);
      const initialSurvivor = observeDefender(delayed);
      expect(onImpact.hits).toEqual([
        expect.objectContaining({
          tick: 9,
          attackerId: ENGAGEMENT_ATTACKER_ID,
          targetId: ENGAGEMENT_DEFENDER_ID,
          region: 'torso',
        }),
      ]);
      expect(initialSurvivor.hits).toEqual(onImpact.hits);
      const cut = onImpact.condition.wounds[1];
      expect(cut).toMatchObject({ kind: 'cut', region: 'torso' });
      expect(cut.severity).toBeCloseTo(0.5668259449, 8);
      expect(initialSurvivor.condition.wounds[1]).toEqual(cut);
      expect(onImpact.condition.incapacitated).toBe(true);
      expect(onImpact.equipment.weaponMissing).toBe(true);
      expect(onImpact.weapons).toEqual([
        expect.objectContaining({ weaponProfileId: 'norse-spear', droppedTick: 9 }),
      ]);
      expect(initialSurvivor.condition.incapacitated).toBe(false);
      expect(initialSurvivor.condition.bloodLossFraction).toBe(
        onImpact.condition.bloodLossFraction,
      );
      expect(initialSurvivor.equipment.weaponMissing).toBeUndefined();
      expect(initialSurvivor.weapons).toEqual([]);
      expect(onImpact.marks).toEqual([]);
      expect(initialSurvivor.marks).toEqual([]);

      immediate.advanceTicks(3);
      delayed.advanceTicks(3);
      const survivor = observeDefender(delayed);
      const mark = {
        tick: 12,
        positionMeters: survivor.positionMeters,
        intensity: cut.severity,
      };
      expect(survivor.marks).toEqual([mark]);
      expect(observeDefender(immediate).marks).toEqual([]);

      delayed.advanceTicks(14);
      const beforeBloodLoss = observeDefender(delayed);
      expect(beforeBloodLoss.condition.incapacitated).toBe(false);
      expect(beforeBloodLoss.weapons).toEqual([]);
      delayed.advanceTicks(1);
      const afterBloodLoss = observeDefender(delayed);
      expect(afterBloodLoss.condition.incapacitated).toBe(true);
      expect(afterBloodLoss.condition.bloodLossFraction!).toBeGreaterThan(
        beforeBloodLoss.condition.bloodLossFraction!,
      );
      expect(afterBloodLoss.condition.wounds).toEqual(initialSurvivor.condition.wounds);
      expect(afterBloodLoss.equipment.weaponMissing).toBe(true);
      const dropped = { ...onImpact.weapons![0], droppedTick: 27 };
      expect(afterBloodLoss.weapons).toEqual([dropped]);

      immediate.advanceTicks(48);
      delayed.advanceTicks(33);
      expect(observeDefender(immediate).weapons).toEqual(onImpact.weapons);
      expect(observeDefender(delayed).weapons).toEqual([dropped]);
      expect(observeDefender(immediate).marks).toEqual([]);
      expect(observeDefender(delayed).marks).toEqual([mark]);
    } finally {
      immediate.dispose();
      delayed.dispose();
    }
  });

  it.each(WOUND_TIMINGS)('replays the %s fixture and its opt-in ground marks exactly', (timing) => {
    const session = start(timing);
    try {
      session.advanceTicks(60);
      const trace = session.exportTrace();
      expect(trace.commands).toEqual([]);
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replayed.exportTrace())).toBe(JSON.stringify(trace));
        expect(observeDefender(replayed)).toEqual(observeDefender(session));
      } finally {
        replayed.dispose();
      }
    } finally {
      session.dispose();
    }
  });
});
