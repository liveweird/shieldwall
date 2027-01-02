import { beforeAll, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type FactionObservation,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  COMBINED_REED_MOUNT_ID,
  COMBINED_REED_RIDER_ID,
  createCombinedEngagementModeScenario,
  createCombinedWoundScenario,
} from '../../packages/simulation/src/combinedSkirmishScenario.js';
import {
  createCriticalImpactScenario,
  CRITICAL_IMPACT_ATTACKER_ID,
  CRITICAL_IMPACT_DEFENDER_ID,
  CRITICAL_IMPACT_OPENING_TICK,
} from '../../packages/simulation/src/criticalImpactScenario.js';
import { combinedWoundRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  COMBINED_ENGAGEMENT_MODE_RULESET_ID,
  COMBINED_WOUND_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createWoundResponseScenario } from '../../packages/simulation/src/woundResponseScenario.js';

const arrowResponse = {
  entityId: 'reed-line-3',
  woundId: 'arrow-jw40dq',
  startedTick: 206,
  expiresTick: 236,
};

beforeAll(initializeRapier);

function observed(session: BattleSession, factionId: string): FactionObservation {
  return parseFactionObservation(session.observe(factionId, false, false, true));
}

function asStock(frame: FactionObservation): FactionObservation {
  const stock = { ...frame, rulesetId: COMBINED_ENGAGEMENT_MODE_RULESET_ID };
  delete stock.ownFatalities;
  delete stock.ownWoundResponses;
  return stock;
}

function expectExactReplay(session: BattleSession): void {
  const trace = parseReplayTrace(session.exportTrace());
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

it('keeps the authored mixed roster and its normal optional engagement modes under a separate ruleset', () => {
  const scenario = createCombinedWoundScenario({ seed: 351 });
  expect(parseScenario(scenario)).toEqual({
    ...createCombinedEngagementModeScenario({ seed: 351 }),
    rulesetId: COMBINED_WOUND_RULESET_ID,
  });
  expect(() => parseScenario({ ...scenario, animals: undefined })).toThrow(/animals/);
  expect(() => parseScenario({ ...scenario, vehicles: undefined })).toThrow(/vehicles/);
  expect(() => parseScenario({ ...scenario, dogHandlers: undefined })).toThrow(/dogHandlers/);
  const session = new BattleSession('combined-wound-mode', scenario, createRapierSpatialQueries);
  try {
    const initial = observed(session, 'reed');
    expect(initial.ownGroups.every(({ engagementStance }) => engagementStance === undefined)).toBe(
      true,
    );
    expect(initial.ownFatalities).toEqual([]);
    expect(initial.ownWoundResponses).toEqual([]);
    expect(initial).not.toHaveProperty('groundWeapons');
    expect(initial).not.toHaveProperty('groundShields');
    expect(initial).not.toHaveProperty('shieldPickups');
    expect(() => parseFactionObservation({ ...initial, ownWoundResponses: undefined })).toThrow(
      /ownWoundResponses/,
    );
    expect(() => parseFactionObservation({ ...initial, ownFatalities: undefined })).toThrow(
      /ownFatalities/,
    );
    expect(() =>
      parseFactionObservation({ ...initial, rulesetId: COMBINED_ENGAGEMENT_MODE_RULESET_ID }),
    ).toThrow();

    expect(
      session.submit('reed', {
        schemaVersion: 1,
        battleId: initial.battleId,
        commandId: 'choose-engagement',
        issuerFactionId: 'reed',
        groupId: 'reed-line-1',
        groupRevision: 1,
        order: { kind: 'set-engagement-mode', mode: 'engage-when-attacked' },
      }).status,
    ).toBe('accepted');
    session.advanceTicks(1);
    expect(
      observed(session, 'reed').ownGroups.find(({ groupId }) => groupId === 'reed-line-1'),
    ).toMatchObject({ engagementStance: 'attack-when-engaged' });
    expectExactReplay(session);
  } finally {
    session.dispose();
  }
});

it('retains the mixed opening, tracks the real wound and blood privately, and replays the full battle', () => {
  const run = combinedWoundRun();
  const stock = new BattleSession(
    run.battleId,
    createCombinedEngagementModeScenario(),
    createRapierSpatialQueries,
  );
  const current = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    for (const { boundFactionId, command } of run.commands!) {
      const accepted = current.submit(boundFactionId, command);
      expect(accepted.status).toBe('accepted');
      expect(stock.submit(boundFactionId, command)).toEqual(accepted);
    }
    function matchingAt(tick: number): [FactionObservation, FactionObservation] {
      for (const session of [stock, current]) session.advanceTicks(tick - session.tick);
      const reed = observed(current, 'reed');
      const hill = observed(current, 'hill');
      expect(asStock(reed)).toEqual(observed(stock, 'reed'));
      expect(asStock(hill)).toEqual(observed(stock, 'hill'));
      return [reed, hill];
    }
    const [opening] = matchingAt(25);
    expect(opening.mounts).toContainEqual({
      riderEntityId: COMBINED_REED_RIDER_ID,
      horseEntityId: COMBINED_REED_MOUNT_ID,
      phase: 'mounted',
    });
    expect(opening.ownGroups.find(({ groupId }) => groupId === 'reed-line-1')).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: { x: 5, z: -6 } },
    });
    expect(opening.ownGroups.find(({ groupId }) => groupId === 'reed-bow-1')).toMatchObject({
      activeOrder: { kind: 'shoot' },
    });
    expect(matchingAt(205)[0].ownWoundResponses).toEqual([]);
    const [impact, impactEnemy] = matchingAt(206);
    expect(impact.ownWoundResponses).toEqual([arrowResponse]);
    const puncture = impact.ownEntities.find(({ entityId }) => entityId === arrowResponse.entityId)
      ?.condition?.wounds[0];
    expect(puncture).toMatchObject({
      woundId: arrowResponse.woundId,
      kind: 'puncture',
      region: 'head',
    });
    expect(puncture!.severity).toBeCloseTo(0.5042072029989224);
    expect(impactEnemy.ownWoundResponses).toEqual([]);
    expect(
      impactEnemy.enemyContacts.find(({ entityId }) => entityId === arrowResponse.entityId),
    ).toMatchObject({ visibility: 'visible' });
    expect(JSON.stringify(impactEnemy)).not.toContain(arrowResponse.woundId);

    expect(matchingAt(209)[0].ownBloodMarks).toEqual([]);
    const [bloody, bloodyEnemy] = matchingAt(210);
    expect(bloody.ownBloodMarks).toEqual([
      {
        tick: 210,
        positionMeters: { x: 5.78, y: 0, z: expect.closeTo(5.748848900384828) },
        intensity: expect.closeTo(0.36414964661033283),
      },
    ]);
    expect(bloodyEnemy.ownBloodMarks).toEqual([]);
    expect(matchingAt(235)[0].ownWoundResponses).toEqual([arrowResponse]);
    const [expired] = matchingAt(236);
    expect(expired.ownWoundResponses).toEqual([]);
    expect(
      expired.ownEntities.find(({ entityId }) => entityId === arrowResponse.entityId)?.condition
        ?.wounds,
    ).toEqual([puncture]);

    const [incapacitated] = matchingAt(292);
    expect(
      incapacitated.ownEntities.find(({ entityId }) => entityId === arrowResponse.entityId)
        ?.condition,
    ).toMatchObject({ incapacitated: true });
    expect(incapacitated.ownFatalities).toEqual([]);
    expect(incapacitated.ownWoundResponses).toEqual([]);
    expect(matchingAt(483)[1].ownWoundResponses).toEqual([
      {
        entityId: 'hill-line-3',
        woundId: 'arrow-k82xv3',
        startedTick: 483,
        expiresTick: 513,
      },
    ]);
    matchingAt(550);
    current.advanceTicks(1_622 - current.tick);
    const melee = observed(current, 'reed');
    expect(melee.ownWoundResponses).toContainEqual({
      entityId: 'reed-line-1',
      woundId: 'melee-yz54q7',
      startedTick: 1_622,
      expiresTick: 1_652,
    });
    current.advanceTicks(run.finalTick - current.tick);
    expect(observed(current, 'reed').battleOutcome).toMatchObject({
      status: 'draw',
      reason: 'time-limit',
      resolvedTick: 3_600,
    });
    expectExactReplay(current);
    expectExactReplay(stock);
  } finally {
    stock.dispose();
    current.dispose();
  }
});

function stagedInfantryScenario(trial: Scenario, groupIds: readonly string[]): Scenario {
  const scenario = createCombinedWoundScenario({ seed: trial.seed });
  scenario.skirmish!.aiFactionIds = [];
  const trialGroups = trial.groups.filter(({ groupId }) => groupIds.includes(groupId));
  const trialMembers = new Set(trialGroups.flatMap(({ memberIds }) => memberIds));
  const trialFighters = trial.entities.filter(({ entityId }) => trialMembers.has(entityId));
  // Keep the mixed roster size by replacing ordinary soldiers of the same faction.
  const replacedIds = new Set<string>();
  for (const group of scenario.groups.filter(
    ({ groupId }) => groupId === 'reed-line-1' || groupId === 'hill-line-1',
  )) {
    const fighters = trialFighters.filter(({ factionId }) => factionId === group.factionId);
    for (const id of group.memberIds.splice(0, fighters.length)) replacedIds.add(id);
    group.initialFormation!.filesPerRank = group.memberIds.length;
  }
  scenario.entities = [
    ...scenario.entities.filter(({ entityId }) => !replacedIds.has(entityId)),
    ...trialFighters,
  ];
  for (const definition of trialGroups) {
    const group = { ...definition };
    delete group.initialEngagementStance;
    scenario.groups.push(group);
  }
  return scenario;
}

it('interrupts a pending melee strike while preserving its original recovery deadline', () => {
  const scenario = stagedInfantryScenario(createWoundResponseScenario(), [
    'reed-stance-defender',
    'hill-stance-attacker',
    'hill-stance-reserve',
  ]);
  const battleId = 'combined-wound-interruption';
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    expect(
      session.submit('reed', {
        schemaVersion: 1,
        battleId,
        commandId: 'engage-at-will',
        issuerFactionId: 'reed',
        groupId: 'reed-stance-defender',
        groupRevision: 1,
        order: { kind: 'set-engagement-mode', mode: 'engage-at-will' },
      }).status,
    ).toBe('accepted');
    const defender = () =>
      observed(session, 'reed').ownEntities.find(
        ({ entityId }) => entityId === CRITICAL_IMPACT_DEFENDER_ID,
      )!;
    session.advanceTicks(8);
    expect(defender().meleeState).toEqual({
      phase: 'wind-up',
      phaseStartedTick: 1,
      phaseEndsTick: 11,
    });
    session.advanceTicks(1);
    expect(defender().meleeState).toEqual({
      phase: 'recovery',
      phaseStartedTick: 9,
      phaseEndsTick: 27,
      attackInterrupted: true,
    });
    expect(observed(session, 'reed').ownWoundResponses).toEqual([
      {
        entityId: CRITICAL_IMPACT_DEFENDER_ID,
        woundId: 'melee-q6y8cw',
        startedTick: 9,
        expiresTick: 39,
      },
    ]);
    session.advanceTicks(18);
    expect(defender().meleeState).toEqual({
      phase: 'wind-up',
      phaseStartedTick: 27,
      phaseEndsTick: 39,
    });
    expectExactReplay(session);
  } finally {
    session.dispose();
  }
});

it.each(['fatal', 'ordinary'] as const)(
  'distinguishes the matched %s strike in the mixed ruleset',
  (mode) => {
    const session = new BattleSession(
      `combined-critical-${mode}`,
      stagedInfantryScenario(createCriticalImpactScenario(mode), [
        'reed-stance-defender',
        'hill-stance-attacker',
      ]),
      createRapierSpatialQueries,
    );
    try {
      session.advanceTicks(CRITICAL_IMPACT_OPENING_TICK - 1);
      expect(observed(session, 'reed').ownFatalities).toEqual([]);
      session.advanceTicks(1);
      const reed = observed(session, 'reed');
      const hill = observed(session, 'hill');
      const defender = reed.ownEntities.find(
        ({ entityId }) => entityId === CRITICAL_IMPACT_DEFENDER_ID,
      )!;
      expect(reed.meleeEvents).toContainEqual(
        expect.objectContaining({
          attackerId: CRITICAL_IMPACT_ATTACKER_ID,
          targetId: CRITICAL_IMPACT_DEFENDER_ID,
          result: 'hit',
          tick: CRITICAL_IMPACT_OPENING_TICK,
        }),
      );
      expect(defender.condition?.incapacitated).toBe(true);
      expect(reed.ownWoundResponses).toEqual([]);
      expect(reed.ownFatalities).toEqual(
        mode === 'fatal'
          ? [
              {
                entityId: CRITICAL_IMPACT_DEFENDER_ID,
                woundId: 'melee-1ld9p3j',
                tick: CRITICAL_IMPACT_OPENING_TICK,
              },
            ]
          : [],
      );
      expect(hill.ownFatalities).toEqual([]);
      expect(JSON.stringify(hill)).not.toContain('melee-1ld9p3j');
      expect(reed).not.toHaveProperty('groundWeapons');
      expect(reed).not.toHaveProperty('groundShields');
      expectExactReplay(session);
    } finally {
      session.dispose();
    }
  },
);
