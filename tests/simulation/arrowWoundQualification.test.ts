import { beforeAll, expect, it } from 'vitest';
import type { Command } from '../../packages/contracts/src/index.js';
import { createRangedScenario } from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { CRITICAL_IMPACT_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';

const battleId = 'ranged-test';
const targetId = 'hill-target-1';
const shoot: Command = {
  schemaVersion: 1,
  battleId,
  commandId: 'shoot-1',
  issuerFactionId: 'reed',
  groupId: 'reed-archers',
  groupRevision: 1,
  order: { kind: 'shoot' },
};

beforeAll(initializeRapier);

function start(priorSeverity: number, classifyCriticalImpacts: boolean) {
  const scenario = createRangedScenario();
  if (classifyCriticalImpacts) {
    scenario.rulesetId = CRITICAL_IMPACT_RULESET_ID;
    scenario.contactPolicy = 'line-of-sight';
    scenario.terrain = sampleTerrain(
      scenario.arenaBoundsMeters,
      4,
      4,
      () => 0,
      () => ({ surface: 'grass' }),
    );
  }
  const shooter = scenario.entities.find(({ entityId }) => entityId === 'reed-archer-1')!;
  const target = scenario.entities.find(({ entityId }) => entityId === targetId)!;
  const second = scenario.entities.find(({ entityId }) => entityId === 'hill-target-2')!;
  shooter.positionMeters = { x: 0, y: 0, z: 8 };
  target.positionMeters = { x: 0, y: 0, z: 0 };
  second.positionMeters = { x: 1, y: 0, z: 0 };
  target.facingRadians = second.facingRadians = Math.PI;
  target.condition!.wounds = [
    { woundId: 'earlier-torso-bruise', kind: 'blunt', region: 'torso', severity: priorSeverity },
  ];
  target.condition!.bloodLossFraction = 0.4191;
  scenario.entities = [shooter, target, second];
  scenario.groups = [
    { groupId: 'reed-archers', factionId: 'reed', memberIds: [shooter.entityId] },
    { groupId: 'hill-targets', factionId: 'hill', memberIds: [targetId, second.entityId] },
  ];
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function observeTarget(battle: BattleSession) {
  const view = battle.observe('hill', false, false, true);
  return {
    entity: view.ownEntities.find(({ entityId }) => entityId === targetId)!,
    marks: view.ownBloodMarks,
    fatalities: view.ownFatalities,
    group: view.ownGroups.find(({ groupId }) => groupId === 'hill-targets'),
  };
}

function compareArrowTiming(classifyCriticalImpacts: boolean): void {
  const immediate = start(0.4, classifyCriticalImpacts);
  const delayed = start(0.39, classifyCriticalImpacts);
  const fatalities = classifyCriticalImpacts ? [] : undefined;
  try {
    for (const battle of [immediate, delayed]) {
      expect(battle.submit('reed', shoot).status).toBe('accepted');
      battle.advanceTicks(95);
      const before = observeTarget(battle);
      expect(before.entity.condition).toMatchObject({
        incapacitated: false,
        bloodLossFraction: 0.4191,
      });
      expect(before.marks).toEqual([]);
      expect(battle.observe('reed').rangedEvents).toEqual([
        expect.objectContaining({ kind: 'release', tick: 91, shooterId: 'reed-archer-1' }),
      ]);
      battle.advanceTicks(1);
    }

    const events = immediate.observe('reed').rangedEvents!;
    expect(events[1]).toMatchObject({
      kind: 'impact',
      result: 'body-hit',
      tick: 96,
      targetId,
      region: 'torso',
    });
    expect(delayed.observe('reed').rangedEvents).toEqual(events);
    const onImpact = observeTarget(immediate);
    const survivor = observeTarget(delayed);
    const puncture = onImpact.entity.condition!.wounds[1];
    expect(puncture).toMatchObject({ region: 'torso', kind: 'puncture' });
    expect(puncture.severity).toBeCloseTo(0.5059695944568664, 10);
    expect(survivor.entity.condition!.wounds[1]).toEqual(puncture);
    expect(onImpact.entity.condition).toMatchObject({
      incapacitated: true,
      bloodLossFraction: 0.4191,
    });
    expect(survivor.entity.condition).toMatchObject({
      incapacitated: false,
      bloodLossFraction: 0.4191,
    });
    expect(onImpact.fatalities).toEqual(fatalities);
    expect(survivor.fatalities).toEqual(fatalities);
    expect(onImpact.group?.memberIds).toEqual(['hill-target-2']);
    expect(survivor.group?.memberIds).toEqual([targetId, 'hill-target-2']);
    expect(survivor.entity.equipment).toMatchObject({ weaponProfileId: 'norse-spear' });
    expect(survivor.entity.equipment?.weaponMissing).toBeUndefined();

    delayed.advanceTicks(6);
    expect(observeTarget(delayed).marks).toEqual([
      {
        tick: 102,
        positionMeters: survivor.entity.positionMeters,
        intensity: expect.closeTo(0.3654224848855146, 10),
      },
    ]);
    expect(delayed.observe('reed', false, false, true).ownBloodMarks).toEqual([]);
    delayed.advanceTicks(21);
    expect(observeTarget(delayed).entity.condition!.incapacitated).toBe(false);
    delayed.advanceTicks(1);
    const late = observeTarget(delayed);
    expect(late.fatalities).toEqual(fatalities);
    expect(late.entity.condition!.incapacitated).toBe(true);
    expect(late.entity.condition!.bloodLossFraction).toBeGreaterThanOrEqual(0.42);
    expect(late.entity.condition!.wounds).toEqual(survivor.entity.condition!.wounds);
    expect(late.group?.memberIds).toEqual(['hill-target-2']);

    immediate.advanceTicks(28);
    expect(observeTarget(immediate).marks).toEqual([]);
    for (const battle of [immediate, delayed]) {
      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
        expect(observeTarget(replay)).toEqual(observeTarget(battle));
      } finally {
        replay.dispose();
      }
    }
  } finally {
    immediate.dispose();
    delayed.dispose();
  }
}

it.each([
  { setting: 'historical ranged', classifyCriticalImpacts: false },
  { setting: 'critical impact opt-in', classifyCriticalImpacts: true },
])(
  'separates immediate trauma from delayed blood loss after the same arrow puncture in $setting',
  ({ classifyCriticalImpacts }) => {
    compareArrowTiming(classifyCriticalImpacts);
  },
);
