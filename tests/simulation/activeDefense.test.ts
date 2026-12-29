import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation, type LivingEntity } from '../../packages/contracts/src/index.js';
import { planDefense } from '../../packages/simulation/src/activeDefense.js';
import {
  createActiveDefenseScenario,
  type ActiveDefenseLayout,
} from '../../packages/simulation/src/activeDefenseScenario.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function trial(layout: ActiveDefenseLayout, active = true) {
  const scenario = createActiveDefenseScenario(layout, active);
  return new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
}

function impacts(session: BattleSession) {
  return (session.observe('reed').meleeEvents ?? []).filter(
    ({ attackerId }) => attackerId === ENGAGEMENT_ATTACKER_ID,
  );
}

describe('L13 active defense', () => {
  it('uses a wider timed shield interception and a narrower actual weapon contact', () => {
    const shield = trial('shield');
    const weapon = trial('weapon');
    const fixed = trial('weapon', false);
    try {
      for (const session of [shield, weapon, fixed]) session.advanceTicks(150);
      expect(impacts(shield).map(({ result }) => result)).toEqual(Array(7).fill('shield-deflect'));
      expect(
        impacts(weapon)
          .filter(({ result }) => result === 'weapon-parry')
          .map(({ tick }) => tick),
      ).toEqual([30, 93, 114]);
      expect(impacts(fixed).find(({ tick }) => tick === 114)?.result).toBe('hit');
      expect(impacts(fixed).some(({ result }) => result === 'weapon-parry')).toBe(false);
    } finally {
      for (const session of [shield, weapon, fixed]) session.dispose();
    }
  });

  it('opens the observed shield contact window in time and leaves a late preparation behind it', () => {
    const session = trial('shield');
    try {
      session.advanceTicks(1);
      const observation = session.observe('reed');
      const defender = observation.ownEntities.find(
        ({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID,
      )!;
      const threat = observation.enemyContacts.find(
        ({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID,
      )!;
      const early = planDefense(2, defender, threat)!;
      const late = planDefense(8, defender, threat)!;
      expect(early.phase.contactStartTick).toBeLessThan(9);
      expect(early.phase.contactEndTick).toBeGreaterThanOrEqual(9);
      expect(late.phase.contactStartTick).toBeGreaterThan(9);
      session.advanceTicks(1);
      const planned = parseFactionObservation(session.observe('reed')).ownEntities.find(
        ({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID,
      )!;
      expect(planned.meleeState).toEqual(early.phase);
      expect(planned.condition!.stamina).toBeLessThan(defender.condition!.stamina);
      session.advanceTicks(7);
      expect(impacts(session)[0]).toMatchObject({
        tick: 9,
        result: 'shield-deflect',
        contactPositionMeters: expect.any(Object),
      });
    } finally {
      session.dispose();
    }
  });

  it.each(['hurt-shield', 'hurt-weapon', 'crowded'] as const)(
    'does not contact with an unavailable active defense in the %s match',
    (layout) => {
      const session = trial(layout);
      try {
        session.advanceTicks(150);
        expect(
          impacts(session).some(
            ({ result }) => result === 'shield-deflect' || result === 'weapon-parry',
          ),
        ).toBe(false);
        if (layout === 'crowded') {
          expect(impacts(session).some(({ result }) => result === 'obstructed')).toBe(true);
        }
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
    },
  );

  it.each([
    ['shield', 'left-arm', 2, 9],
    ['weapon', 'right-arm', 25, 30],
  ] as const)(
    'checks current arm control during the %s defense contact window',
    (layout, region, windUpTick, impactTick) => {
      const session = trial(layout);
      try {
        session.advanceTicks(windUpTick);
        const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
        const defender = entityById.get(ENGAGEMENT_DEFENDER_ID)!;
        expect(defender.meleeState?.phase).toBe(
          layout === 'shield' ? 'shield-defense' : 'weapon-parry',
        );
        defender.condition!.wounds.push({
          woundId: 'wound-during-defense',
          region,
          kind: 'blunt',
          severity: 0.9,
        });
        session.advanceTicks(impactTick - windUpTick);
        expect(impacts(session).find(({ tick }) => tick === impactTick)?.result).toBe(
          'shield-block',
        );
      } finally {
        session.dispose();
      }
    },
  );

  it('lets both visible defenders prepare against the same threatening wind-up', () => {
    const scenario = createActiveDefenseScenario();
    const ally = scenario.entities.find(({ entityId }) => entityId === 'reed-stance-reserve-1')!;
    ally.positionMeters = { x: 0.54, y: 0, z: 0.41 };
    ally.facingRadians = Math.PI * 2 - 0.18;
    const session = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(2);
      const observed = session.observe('reed').ownEntities;
      expect(
        observed.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)?.meleeState?.phase,
      ).toBe('shield-defense');
      expect(observed.find(({ entityId }) => entityId === ally.entityId)?.meleeState?.phase).toBe(
        'shield-defense',
      );
    } finally {
      session.dispose();
    }
  });
});
