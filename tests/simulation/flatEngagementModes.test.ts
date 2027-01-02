import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation, type CommandOrder } from '../../packages/contracts/src/index.js';
import {
  createFlatEngagementModeSkirmishScenario,
  createSkirmishScenario,
  createTargetedChargeSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import {
  createInfantryChargeScenario,
  INFANTRY_CHARGE_GROUP_ID,
  INFANTRY_CHARGE_TARGET_ID,
} from '../../packages/simulation/src/infantryChargeScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { TARGETED_CHARGE_SKIRMISH_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const battleId = 'flat-engagement-modes-test';
const atWill = { kind: 'set-engagement-mode', mode: 'engage-at-will' } as const;
const reactive = { kind: 'set-engagement-mode', mode: 'engage-when-attacked' } as const;
const preserve = { kind: 'set-engagement-mode', mode: 'preserve-formation' } as const;

beforeAll(initializeRapier);

function submit(
  battle: BattleSession,
  commandId: string,
  order: CommandOrder,
  groupId = ENGAGEMENT_DEFENDER_GROUP_ID,
) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  });
}

function station(
  layout: 'front' | 'idle' | 'screen',
  distance = 0.96,
  decoy = false,
  imminentCasualty?: boolean,
) {
  const scenario = createFlatEngagementModeSkirmishScenario();
  const { entities, groups, obstacles } = createEngagementStanceScenario(undefined, layout);
  for (const group of groups) delete group.initialEngagementStance;
  entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!.positionMeters.z = distance;
  if (decoy) {
    const idle = entities.find(({ entityId }) => entityId === 'hill-stance-reserve-1')!;
    idle.positionMeters = { x: -0.65, y: 0, z: 0.5 };
  }
  if (imminentCasualty !== undefined) {
    entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!.condition!.morale = 0.46;
    const ally = entities.find(({ entityId }) => entityId === 'reed-stance-reserve-1')!;
    ally.positionMeters = { x: -2, y: 0, z: 0 };
    if (imminentCasualty) {
      ally.condition!.wounds = [
        { woundId: 'imminent-bleed', region: 'left-leg', kind: 'cut', severity: 0.6 },
      ];
      ally.condition!.bloodLossFraction = 0.41996;
    }
  }
  return new BattleSession(
    battleId,
    {
      ...scenario,
      entities,
      groups,
      obstacles,
      skirmish: { ...scenario.skirmish!, aiFactionIds: [] },
    },
    createRapierSpatialQueries,
  );
}

function defender(battle: BattleSession) {
  return battle
    .observe('reed')
    .ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
}

function exactReplay(battle: BattleSession) {
  const trace = battle.exportTrace();
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(replay.exportTrace()).toEqual(trace);
  } finally {
    replay.dispose();
  }
}

describe('Persistent flat Skirmish engagement modes', () => {
  it('matches the unconfigured v2 CPU and player trace apart from ruleset identity', () => {
    const legacy = new BattleSession(
      battleId,
      createTargetedChargeSkirmishScenario(),
      createRapierSpatialQueries,
    );
    const enabled = new BattleSession(
      battleId,
      createFlatEngagementModeSkirmishScenario(),
      createRapierSpatialQueries,
    );
    try {
      for (const battle of [legacy, enabled]) {
        expect(submit(battle, 'player-engage', { kind: 'engage' }, 'reed-wall').status).toBe(
          'accepted',
        );
        battle.advanceTicks(300);
      }
      const trace = enabled.exportTrace();
      expect(trace.aiDecisions!.length).toBeGreaterThan(0);
      expect({
        ...trace,
        build: TARGETED_CHARGE_SKIRMISH_RULESET_ID,
        rulesetId: TARGETED_CHARGE_SKIRMISH_RULESET_ID,
        initialScenario: {
          ...trace.initialScenario,
          rulesetId: TARGETED_CHARGE_SKIRMISH_RULESET_ID,
        },
        finalObservations: trace.finalObservations!.map((view) => ({
          ...parseFactionObservation(view),
          rulesetId: TARGETED_CHARGE_SKIRMISH_RULESET_ID,
        })),
      }).toEqual(legacy.exportTrace());
      exactReplay(enabled);
    } finally {
      legacy.dispose();
      enabled.dispose();
    }
  });

  it.each([createSkirmishScenario, createTargetedChargeSkirmishScenario])(
    'replays rejected modes under earlier flat rulesets',
    (makeScenario) => {
      const battle = new BattleSession(battleId, makeScenario(), createRapierSpatialQueries);
      try {
        expect(submit(battle, 'mode', atWill, 'reed-wall')).toMatchObject({
          status: 'rejected',
          reason: 'unsupported-order',
        });
        expect(
          submit(
            battle,
            'legacy-preference',
            { kind: 'set-combat-formation', policy: 'engage-at-will' },
            'reed-wall',
          ).status,
        ).toBe('accepted');
        battle.advanceTicks(1);
        expect(parseFactionObservation(battle.observe('reed')).ownGroups[0]).not.toHaveProperty(
          'engagementStance',
        );
        exactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
  );

  it('stays on Hold and strikes the actual visible threat instead of a nearer idle decoy', () => {
    const battle = station('front', 0.96, true);
    try {
      expect(submit(battle, 'reactive', reactive).status).toBe('accepted');
      battle.advanceTicks(1);
      expect(defender(battle).meleeState?.phase).toBe('ready');
      battle.advanceTicks(1);
      expect(defender(battle).meleeState?.phase).toBe('wind-up');
      battle.advanceTicks(24);
      const hit = battle
        .observe('reed')
        .meleeEvents?.find(({ attackerId }) => attackerId === ENGAGEMENT_DEFENDER_ID);
      expect(hit?.targetId).toBe(ENGAGEMENT_ATTACKER_ID);
      expect(['hit', 'shield-block']).toContain(hit?.result);
      expect(defender(battle).positionMeters).toEqual({ x: 0, y: 0, z: 0 });
      exactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('rechecks morale after a same-tick casualty before starting a mode-driven wind-up', () => {
    const shaken = station('idle', 0.96, false, true);
    const steady = station('idle', 0.96, false, false);
    try {
      for (const battle of [shaken, steady]) {
        expect(defender(battle).moraleState?.status).toBe('steady');
        expect(submit(battle, 'mode', atWill).status).toBe('accepted');
        battle.advanceTicks(1);
      }
      expect(
        steady
          .observe('reed')
          .ownEntities.find(({ entityId }) => entityId === 'reed-stance-reserve-1')?.condition
          ?.incapacitated,
      ).toBe(false);
      expect(defender(steady)).toMatchObject({
        moraleState: { status: 'steady' },
        meleeState: { phase: 'wind-up' },
      });
      expect(
        shaken
          .observe('reed')
          .ownEntities.find(({ entityId }) => entityId === 'reed-stance-reserve-1')?.condition
          ?.incapacitated,
      ).toBe(true);
      expect(defender(shaken)).toMatchObject({
        moraleState: { status: 'shaken', changedTick: 1 },
        meleeState: { phase: 'ready' },
        positionMeters: { x: 0, y: 0, z: 0 },
      });
      exactReplay(shaken);
    } finally {
      shaken.dispose();
      steady.dispose();
    }
  });

  it('uses private sight for autonomous attacks and keeps targets public for manual orders', () => {
    const battle = station('screen', 1.1);
    try {
      expect(submit(battle, 'mode', atWill).status).toBe('accepted');
      battle.advanceTicks(3);
      expect(defender(battle).meleeState?.phase).toBe('ready');
      const view = parseFactionObservation(battle.observe('reed'));
      expect(
        view.enemyContacts.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)?.visibility,
      ).toBe('visible');
      expect(
        submit(battle, 'manual-attack', {
          kind: 'queue-attack',
          targetEntityId: ENGAGEMENT_ATTACKER_ID,
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      expect(battle.observe('reed', false, true).ownGroups[0].moveWaypointRefs).toEqual([
        { commandId: 'manual-attack', index: 0 },
      ]);
      exactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('steps during explicit Engage with permission and keeps formation fixed in preserve mode', () => {
    const local = station('idle', 1.25);
    const fixed = station('idle', 1.25);
    try {
      for (const [battle, preset] of [
        [local, atWill],
        [fixed, preserve],
      ] as const) {
        expect(submit(battle, 'mode', preset).status).toBe('accepted');
        expect(submit(battle, 'engage', { kind: 'engage' }).status).toBe('accepted');
        battle.advanceTicks(8);
      }
      expect(defender(local).positionMeters.z).toBeGreaterThan(0);
      expect(defender(fixed).positionMeters).toEqual({ x: 0, y: 0, z: 0 });
      exactReplay(local);
    } finally {
      local.dispose();
      fixed.dispose();
    }
  });

  it('preserves actual Charge impact and recovery while a configured warrior Holds', () => {
    const scenario = createFlatEngagementModeSkirmishScenario();
    const { entities, groups } = createInfantryChargeScenario();
    const battle = new BattleSession(
      battleId,
      {
        ...scenario,
        entities,
        groups,
        skirmish: { ...scenario.skirmish!, aiFactionIds: [] },
      },
      createRapierSpatialQueries,
    );
    try {
      expect(submit(battle, 'mode', atWill, INFANTRY_CHARGE_GROUP_ID).status).toBe('accepted');
      expect(
        submit(
          battle,
          'charge',
          { kind: 'charge', targetEntityId: INFANTRY_CHARGE_TARGET_ID },
          INFANTRY_CHARGE_GROUP_ID,
        ).status,
      ).toBe('accepted');
      for (
        let tick = 0;
        tick < 95 && !battle.observe('reed').infantryCharges?.[0]?.bodyContact;
        tick += 1
      )
        battle.advanceTicks(1);
      const charged = battle.observe('reed');
      expect(charged.infantryCharges?.[0]?.bodyContact?.severityBonus).toBeGreaterThan(0.1);
      expect(
        submit(battle, 'hold-after-impact', { kind: 'hold' }, INFANTRY_CHARGE_GROUP_ID).status,
      ).toBe('accepted');
      for (
        let tick = battle.tick;
        tick < charged.infantryCharges![0].recoveryUntilTick! - 1;
        tick += 1
      ) {
        battle.advanceTicks(1);
        const warrior = battle.observe('reed').ownEntities[0];
        expect(warrior.positionMeters).toEqual(charged.ownEntities[0].positionMeters);
        expect(warrior.meleeState?.phase).not.toBe('wind-up');
      }
      exactReplay(battle);
    } finally {
      battle.dispose();
    }
  });
});

describe('Flat Skirmish controls with 80 warriors', () => {
  it('keeps the original 40v40 roster and default CPU behavior apart from identity and empty charge telemetry', () => {
    const legacy = new BattleSession(
      battleId,
      createSkirmishScenario(40),
      createRapierSpatialQueries,
    );
    const enabled = new BattleSession(
      battleId,
      createFlatEngagementModeSkirmishScenario(40),
      createRapierSpatialQueries,
    );
    try {
      for (const battle of [legacy, enabled]) {
        expect(submit(battle, 'player-engage', { kind: 'engage' }, 'reed-wall').status).toBe(
          'accepted',
        );
        battle.advanceTicks(240);
      }
      const trace = enabled.exportTrace();
      const baseline = legacy.exportTrace();
      expect(trace.initialScenario.entities).toHaveLength(80);
      expect(trace.initialScenario.scenarioId).toBe('skirmish-40v40');
      expect(trace.aiDecisions!.length).toBeGreaterThan(0);
      expect({
        ...trace,
        build: baseline.build,
        rulesetId: baseline.rulesetId,
        initialScenario: {
          ...trace.initialScenario,
          rulesetId: baseline.initialScenario.rulesetId,
        },
        finalObservations: trace.finalObservations!.map((view) => {
          const { rulesetId, infantryCharges, ...observation } = parseFactionObservation(view);
          expect(rulesetId).toBe(trace.rulesetId);
          expect(infantryCharges).toEqual([]);
          return observation;
        }),
      }).toEqual(baseline);
      expect(submit(legacy, 'mode-rejected', atWill, 'reed-wall')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      exactReplay(legacy);
    } finally {
      legacy.dispose();
      enabled.dispose();
    }
  });

  it('lands a targeted Charge with a persistent mode and a separate group Move, then replays exactly', () => {
    const scenario = createFlatEngagementModeSkirmishScenario(40);
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      expect(submit(battle, 'wall-mode', preserve, 'reed-wall').status).toBe('accepted');
      expect(
        submit(
          battle,
          'wall-charge',
          { kind: 'charge', targetEntityId: 'hill-wall-11' },
          'reed-wall',
        ).status,
      ).toBe('accepted');
      const goal = { x: 13, z: 15 };
      expect(
        submit(battle, 'reserve-move', { kind: 'move', destinationMeters: goal }, 'reed-reserve')
          .status,
      ).toBe('accepted');
      expect(
        submit(
          battle,
          'raw-rejected',
          { kind: 'move', style: 'charge', destinationMeters: goal },
          'reed-wing',
        ),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      battle.advanceTicks(1);
      const opening = parseFactionObservation(battle.observe('reed'));
      expect(opening.ownEntities).toHaveLength(40);
      expect(opening.enemyContacts).toHaveLength(40);
      expect(opening.ownGroups.find(({ groupId }) => groupId === 'reed-wall')).toMatchObject({
        activeOrder: { kind: 'move', style: 'charge' },
        movement: { commandId: 'wall-charge' },
        engagementStance: 'attack-on-sight',
        combatFormation: 'preserve-formation',
      });
      let runUpMeters = 0;
      let hitFromCharge = false;
      for (let tick = 0; tick < 180; tick += 1) {
        battle.advanceTicks(1);
        const view = battle.observe('reed');
        const wall = view.ownGroups.find(({ groupId }) => groupId === 'reed-wall');
        if (wall?.activeOrder.kind === 'move' && wall.activeOrder.style === 'charge') {
          runUpMeters = Math.max(
            runUpMeters,
            ...view.infantryCharges!.map(({ distanceMeters }) => distanceMeters),
          );
          hitFromCharge ||= view.meleeEvents!.some(
            ({ tick, attackerId, result }) =>
              tick === view.tick && attackerId.startsWith('reed-wall-') && result === 'hit',
          );
        }
        if (
          hitFromCharge &&
          view.ownGroups.find(({ groupId }) => groupId === 'reed-reserve')?.movement?.status ===
            'arrived'
        )
          break;
      }
      const final = parseFactionObservation(battle.observe('reed'));
      expect(runUpMeters).toBeGreaterThan(1.8);
      expect(hitFromCharge).toBe(true);
      expect(final.ownGroups.find(({ groupId }) => groupId === 'reed-wall')).toMatchObject({
        engagementStance: 'attack-on-sight',
        combatFormation: 'preserve-formation',
      });
      expect(final.ownGroups.find(({ groupId }) => groupId === 'reed-reserve')).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: goal },
        movement: { commandId: 'reserve-move', status: 'arrived' },
      });
      expect(
        final.ownEntities
          .filter(({ entityId }) => entityId.startsWith('reed-reserve-'))
          .every(({ positionMeters }) => positionMeters.z === goal.z),
      ).toBe(true);
      expect(
        submit(
          battle,
          'wing-attack',
          { kind: 'queue-attack', targetEntityId: 'hill-wing-6' },
          'reed-wing',
        ).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      expect(
        battle
          .observe('reed', false, true)
          .ownGroups.find(({ groupId }) => groupId === 'reed-wing'),
      ).toMatchObject({
        movement: { commandId: 'wing-attack' },
        attackWaypoints: [
          { ref: { commandId: 'wing-attack', index: 0 }, targetEntityId: 'hill-wing-6' },
        ],
      });
      expect(battle.exportTrace().initialScenario.entities).toHaveLength(80);
      exactReplay(battle);
    } finally {
      battle.dispose();
    }
  });
});
