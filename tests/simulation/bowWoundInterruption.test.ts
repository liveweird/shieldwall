import { beforeAll, expect, it, vi } from 'vitest';
import { ContractError, parseFactionObservation } from '../../packages/contracts/src/index.js';
import {
  BOW_WOUND_INTERRUPTION_CHECKPOINTS,
  BOW_WOUND_INTERRUPTION_MODES,
  createBowWoundInterruptionScenario,
  type BowWoundInterruptionMode,
} from '../../packages/simulation/src/bowWoundInterruptionScenario.js';
import { CombatDamage } from '../../packages/simulation/src/combatDamage.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const [impactTick, oldReleaseTick, recoveryTick] = BOW_WOUND_INTERRUPTION_CHECKPOINTS;
const interruptedState = {
  phase: 'recovery',
  phaseStartedTick: impactTick,
  phaseEndsTick: recoveryTick,
  drawInterrupted: true,
};

beforeAll(initializeRapier);

function drill(
  mode: BowWoundInterruptionMode,
  scenario = createBowWoundInterruptionScenario(mode),
) {
  const battle = new BattleSession('bow-wound-test', scenario, createRapierSpatialQueries);
  function at(tick: number) {
    battle.advanceTicks(tick - battle.tick);
    const view = parseFactionObservation(battle.observe('reed'));
    const archer = view.ownEntities[0];
    const control = characterReadiness(
      archer.equipment!,
      archer.condition!,
      archer.ammunition,
    ).bowControl!;
    return {
      view,
      archer,
      control,
      events: view.rangedEvents?.filter((event) => event.tick === tick),
    };
  }
  return { battle, at };
}

it.each(BOW_WOUND_INTERRUPTION_MODES)(
  'keeps the matched arrow contact and exact replay for %s',
  (mode) => {
    const { battle, at } = drill(mode);
    try {
      const expectedReleaseTick = mode === 'same-tick' ? 110 : mode === 'in-flight' ? 109 : 120;
      const opposingRelease = at(91).events?.find(
        (event) => event.kind === 'release' && event.shooterId === ENGAGEMENT_ATTACKER_ID,
      );
      expect(opposingRelease?.kind).toBe('release');
      const before = at(109);
      const struck = at(impactTick);
      const wound = struck.archer.condition!.wounds[1];
      expect(struck.events).toContainEqual(
        expect.objectContaining({
          kind: 'impact',
          projectileId: opposingRelease?.projectileId,
          result: 'body-hit',
          targetId: ENGAGEMENT_DEFENDER_ID,
          region: 'left-arm',
        }),
      );
      expect(wound).toMatchObject({
        woundId: 'arrow-jf52bu',
        kind: 'puncture',
        region: 'left-arm',
      });
      expect(wound.severity).toBeCloseTo(0.506798, 6);
      expect(before.control).toBeGreaterThan(0.4);
      if (mode === 'control') expect(struck.control).toBeGreaterThan(0.4);
      else expect(struck.control).toBeLessThan(0.4);
      expect(struck.archer.condition?.incapacitated).not.toBe(true);
      expect(struck.view.ownGroups[0].activeOrder.kind).toBe('shoot');

      if (mode === 'interrupted') {
        expect(before.archer.rangedState).toMatchObject({
          phase: 'aiming',
          phaseEndsTick: oldReleaseTick,
        });
        expect(struck.archer.rangedState).toEqual(interruptedState);
        expect(struck.archer.condition?.stamina).toBe(before.archer.condition?.stamina);
        for (let tick = impactTick + 1; tick < recoveryTick; tick++) {
          const recovery = at(tick);
          expect(recovery.archer.rangedState).toEqual(interruptedState);
          expect(recovery.archer.ammunition?.arrowsRemaining).toBe(3);
          expect(recovery.events).toEqual([]);
        }
        expect(at(recoveryTick).archer.rangedState).toMatchObject({
          phase: 'drawing',
          phaseStartedTick: recoveryTick,
        });
      } else {
        const release =
          expectedReleaseTick === 109
            ? before
            : expectedReleaseTick === 110
              ? struck
              : at(oldReleaseTick);
        expect(release.events).toContainEqual(
          expect.objectContaining({ kind: 'release', shooterId: ENGAGEMENT_DEFENDER_ID }),
        );
        expect(release.archer.rangedState).toEqual({
          phase: 'recovery',
          phaseStartedTick: expectedReleaseTick,
          phaseEndsTick: expectedReleaseTick + 30,
        });
        expect(release.archer.ammunition?.arrowsRemaining).toBe(2);
        if (expectedReleaseTick <= impactTick) {
          expect(struck.view.projectiles).toContainEqual(
            expect.objectContaining({ releasedTick: expectedReleaseTick }),
          );
        }
        at(recoveryTick);
      }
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

it('permits the visible interruption posture only during recovery under the new ruleset', () => {
  const { battle, at } = drill('interrupted');
  try {
    const { archer, view } = at(impactTick);
    const opposing = parseFactionObservation(battle.observe('hill'));
    const contact = opposing.enemyContacts.find(({ entityId }) => entityId === archer.entityId)!;
    expect(contact).toMatchObject({ visibility: 'visible', rangedState: interruptedState });
    expect(contact).not.toHaveProperty('condition');
    for (const observation of [view, opposing]) {
      expect(() =>
        parseFactionObservation({ ...observation, rulesetId: 'l13-engagement-stance-v1' }),
      ).toThrow(ContractError);
    }
    expect(() =>
      parseFactionObservation({
        ...view,
        ownEntities: [{ ...archer, rangedState: { ...interruptedState, phase: 'aiming' } }],
      }),
    ).toThrow(ContractError);
  } finally {
    battle.dispose();
  }
});

it.each([
  { torsoSeverity: 0.56, arrowSeverity: 0.02, interrupted: false },
  { torsoSeverity: 0.25, arrowSeverity: 0.1, interrupted: true },
])(
  'attributes a simultaneous threshold crossing to the arrow only if it changes viability ($interrupted)',
  ({ torsoSeverity, arrowSeverity, interrupted }) => {
    const scenario = createBowWoundInterruptionScenario();
    scenario.entities[0].condition!.wounds[0].severity = 0.83;
    const { battle, at } = drill('interrupted', scenario);
    const applyImpacts = CombatDamage.prototype.applyImpacts;
    // Keep the actual arm contact and substitute controlled severities in its damage batch
    // so the test isolates attribution while exercising the session and ranged authority.
    const impactBatch = vi
      .spyOn(CombatDamage.prototype, 'applyImpacts')
      .mockImplementation(function (
        this: CombatDamage,
        tick,
        entities,
        proposals,
        animalIds,
        onNewWound,
      ) {
        if (tick !== impactTick)
          return applyImpacts.call(this, tick, entities, proposals, animalIds, onNewWound);
        const arrow = proposals.find(({ sourceKind }) => sourceKind === 'arrow')!;
        return applyImpacts.call(
          this,
          tick,
          entities,
          [
            { ...arrow, severity: arrowSeverity },
            {
              sourceKind: 'melee',
              sourceId: ENGAGEMENT_ATTACKER_ID,
              attackerId: ENGAGEMENT_ATTACKER_ID,
              targetId: ENGAGEMENT_DEFENDER_ID,
              sequence: 1,
              kind: 'cut',
              region: 'torso',
              severity: torsoSeverity,
            },
          ],
          animalIds,
          onNewWound,
        );
      });
    try {
      const before = at(impactTick - 1);
      expect(before.control).toBeGreaterThan(0.4);
      expect(before.archer.rangedState?.phase).toMatch(/drawing|aiming/);
      const struck = at(impactTick);
      expect(struck.events).toContainEqual(
        expect.objectContaining({ kind: 'impact', result: 'body-hit', region: 'left-arm' }),
      );
      expect(struck.archer.condition?.incapacitated).not.toBe(true);
      expect(struck.archer.condition?.wounds).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'cut', region: 'torso', severity: torsoSeverity }),
          expect.objectContaining({
            kind: 'puncture',
            region: 'left-arm',
            severity: arrowSeverity,
          }),
        ]),
      );
      const condition = struck.archer.condition!;
      const withoutArrow = characterReadiness(
        struck.archer.equipment!,
        { ...condition, wounds: condition.wounds.filter(({ kind }) => kind !== 'puncture') },
        struck.archer.ammunition,
      ).bowControl!;
      expect(withoutArrow >= 0.4).toBe(interrupted);
      expect(struck.control).toBeLessThan(0.4);
      expect(struck.archer.rangedState).toEqual(
        interrupted ? interruptedState : before.archer.rangedState,
      );
    } finally {
      impactBatch.mockRestore();
      battle.dispose();
    }
  },
);
