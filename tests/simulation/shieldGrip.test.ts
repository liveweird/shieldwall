import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseScenario,
  type LivingEntity,
} from '../../packages/contracts/src/index.js';
import { MINIMUM_SHIELD_CONTROL } from '../../packages/simulation/src/activeDefense.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  SHIELD_GRIP_RULESET_ID,
  WEAPON_LOSS_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createShieldGripScenario,
  SHIELD_GRIP_MODES,
} from '../../packages/simulation/src/shieldGripScenario.js';

beforeAll(initializeRapier);

function defenderFrom(entities: readonly LivingEntity[]) {
  return entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
}

function firstContact(session: BattleSession) {
  return session
    .observe('reed')
    .meleeEvents?.find(
      ({ attackerId, targetId }) =>
        attackerId === ENGAGEMENT_ATTACKER_ID && targetId === ENGAGEMENT_DEFENDER_ID,
    );
}

function readiness(entity: LivingEntity) {
  return characterReadiness(entity.equipment!, entity.condition!, entity.ammunition);
}

describe('L19 shield grip', () => {
  it('lets the same blow pass only the weakened shield under the optional rule, with exact replays', () => {
    const scenarios = SHIELD_GRIP_MODES.map((mode) =>
      parseScenario(createShieldGripScenario(mode)),
    );
    const [healthy, injured, legacy] = scenarios;
    expect(healthy.rulesetId).toBe(SHIELD_GRIP_RULESET_ID);
    expect(injured.rulesetId).toBe(healthy.rulesetId);
    expect(legacy.rulesetId).toBe(WEAPON_LOSS_RULESET_ID);
    const normalized = (scenario: typeof legacy) => ({
      ...scenario,
      scenarioId: 'shield-grip-control',
      rulesetId: WEAPON_LOSS_RULESET_ID,
    });
    expect(normalized(injured)).toEqual(normalized(legacy));
    const withoutWound = structuredClone(injured);
    defenderFrom(withoutWound.entities).condition!.wounds = [];
    expect(normalized(healthy)).toEqual(normalized(withoutWound));

    const results = scenarios.map((scenario) => {
      const session = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
      try {
        const opening = parseFactionObservation(session.observe('reed'));
        const defender = defenderFrom(opening.ownEntities);
        const originalReadiness = readiness(defender);
        session.advanceTicks(12);
        const settled = parseFactionObservation(session.observe('reed'));
        const after = defenderFrom(settled.ownEntities);
        expect(after.condition!.incapacitated).not.toBe(true);
        expect(after.equipment).toEqual(defender.equipment);
        expect(after.equipment?.shieldProfileId).toBe('norse-round-shield');
        expect(readiness(after).totalMassKilograms).toBe(originalReadiness.totalMassKilograms);
        expect(settled.groundWeapons).toEqual([]);
        const trace = session.exportTrace();
        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(replay.exportTrace()).toEqual(trace);
        } finally {
          replay.dispose();
        }
        return {
          braced: defender.shieldBraced,
          shieldControl: originalReadiness.shieldControl,
          contact: firstContact(session),
        };
      } finally {
        session.dispose();
      }
    });

    expect(results.map(({ braced }) => braced)).toEqual([true, false, true]);
    expect(results[0].shieldControl).toBeGreaterThan(MINIMUM_SHIELD_CONTROL);
    expect(results[1].shieldControl).toBeLessThan(MINIMUM_SHIELD_CONTROL);
    expect(results[2].shieldControl).toBe(results[1].shieldControl);
    expect(results[0].contact).toMatchObject({ tick: 9, result: 'shield-block' });
    expect(results[1].contact).toMatchObject({ tick: 9, result: 'hit', region: 'right-leg' });
    expect(results[2].contact).toEqual(results[0].contact);
  });

  it('keeps the free-held shield able to physically block a centered strike', () => {
    const scenario = createShieldGripScenario('injured');
    const attacker = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
    attacker.positionMeters = { x: 0, y: 0, z: 0.95 };
    attacker.facingRadians = Math.PI;
    const session = new BattleSession('shield-grip-centered', scenario, createRapierSpatialQueries);
    try {
      expect(defenderFrom(session.observe('reed').ownEntities).shieldBraced).toBe(false);
      session.advanceTicks(12);
      expect(firstContact(session)).toMatchObject({ tick: 9, result: 'shield-block' });
      expect(firstContact(session)?.contactPositionMeters?.z).toBeCloseTo(0.36);
    } finally {
      session.dispose();
    }
  });

  it('checks a new left-arm impairment before an already-started strike lands', () => {
    const scenario = createShieldGripScenario('healthy');
    const session = new BattleSession(
      'shield-grip-new-wound',
      scenario,
      createRapierSpatialQueries,
    );
    try {
      session.advanceTicks(1);
      expect(defenderFrom(session.observe('reed').ownEntities).shieldBraced).toBe(true);
      const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
      expect(entityById.get(ENGAGEMENT_ATTACKER_ID)?.meleeState?.phase).toBe('wind-up');
      const defender = entityById.get(ENGAGEMENT_DEFENDER_ID)!;
      defender.condition!.wounds.push({
        woundId: 'wound-during-wind-up',
        kind: 'blunt',
        region: 'left-arm',
        severity: 0.9,
      });
      session.advanceTicks(1);
      expect(defenderFrom(session.observe('reed').ownEntities).shieldBraced).toBe(false);
      session.advanceTicks(7);
      expect(firstContact(session)).toMatchObject({ tick: 9, result: 'hit', region: 'right-leg' });
    } finally {
      session.dispose();
    }
  });
});
