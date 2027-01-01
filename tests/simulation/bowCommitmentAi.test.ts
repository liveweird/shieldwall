import { describe, expect, it } from 'vitest';

import {
  parseFactionObservation,
  type FactionObservation,
  type LivingEntity,
} from '../../packages/contracts/src/index.js';
import {
  createAiCommanderState,
  decideAi,
  type AiCommanderState,
} from '../../packages/simulation/src/ai.js';
import { createCombinedSkirmishScenario } from '../../packages/simulation/src/combinedSkirmishScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  BOW_COMMITMENT_RULESET_ID,
  COMBINED_SKIRMISH_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

function archer(entityId: string, x: number): LivingEntity {
  return {
    entityId,
    factionId: 'hill',
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z: 0 },
    facingRadians: Math.PI,
    condition: { stamina: 0.4, morale: 0.9, wounds: [] },
    moraleState: { status: 'steady', changedTick: 0, leaderInfluence: 0, support: 0 },
    equipment: {
      weaponProfileId: 'norse-sword',
      shieldProfileId: 'norse-round-shield',
      ranged: {
        bowProfileId: 'norse-yew-bow',
        arrowProfileId: 'norse-iron-arrow',
        quiverProfileId: 'norse-quiver',
      },
    },
    ammunition: { arrowsRemaining: 3 },
    weaponState: { mode: 'bow', changedTick: 99 },
    rangedState: { phase: 'ready', phaseStartedTick: 100 },
  };
}

function fixture() {
  const first = archer('hill-bow-1', 0);
  first.rangedState = { phase: 'drawing', phaseStartedTick: 100, phaseEndsTick: 146 };
  const second = archer('hill-bow-2', 4);
  const observation: FactionObservation = {
    schemaVersion: 1,
    rulesetId: BOW_COMMITMENT_RULESET_ID,
    scenarioId: 'combined-test',
    battleId: 'combined-test-battle',
    factionId: 'hill',
    tick: 111,
    tickHz: 30,
    ownEntities: [first, second],
    ownGroups: [
      {
        groupId: 'hill-bow',
        revision: 1,
        memberIds: [first.entityId, second.entityId],
        activeOrder: { kind: 'shoot' },
        movement: { status: 'holding', changedTick: 92, commandId: 'ai-91-0' },
      },
    ],
    enemyContacts: [
      {
        entityId: 'reed-target',
        visibility: 'visible',
        observedTick: 111,
        positionMeters: { x: 0, y: 0, z: -16 },
      },
    ],
    archerFocus: [{ archerId: first.entityId, targetId: 'reed-target' }],
    projectiles: [],
  };
  const prior: AiCommanderState = {
    ...createAiCommanderState(),
    plan: 'rally',
    groups: [
      {
        groupId: 'hill-bow',
        revision: 1,
        participants: [first.entityId, second.entityId].join('\u0000'),
        action: 'shoot',
        score: 0.91,
        committedUntilTick: 101,
        pendingCommandId: 'ai-91-0',
      },
    ],
  };
  return { observation, prior, first, second };
}

describe('L18 optional AI bow commitment', () => {
  it.each([24, 80, 200] as const)(
    'preserves the Combined roster and replay contract for %s actors',
    async (size) => {
      const ordinary = createCombinedSkirmishScenario(size);
      const trial = createCombinedSkirmishScenario(size, { bowCommitment: true });
      expect(ordinary.rulesetId).toBe(COMBINED_SKIRMISH_RULESET_ID);
      expect(trial.rulesetId).toBe(BOW_COMMITMENT_RULESET_ID);
      expect({ ...trial, rulesetId: ordinary.rulesetId }).toEqual(ordinary);

      await initializeRapier();
      const battle = new BattleSession('bow-commitment-smoke', trial, createRapierSpatialQueries);
      try {
        battle.advanceTicks(size === 24 ? 120 : 1);
        const observed = parseFactionObservation(battle.observe('reed'));
        expect(observed.archerFocus).toBeDefined();
        expect(observed.animalContacts).toBeDefined();
        expect(observed.vehicleContacts).toBeDefined();
        expect(observed.warDogs).toBeDefined();
        replayTrace(battle.exportTrace(), createRapierSpatialQueries).dispose();
      } finally {
        battle.dispose();
      }
    },
    30_000,
  );

  it('lets the original clear draw finish without reissuing Shoot or renewing the deadline', () => {
    const { observation, prior, first, second } = fixture();
    const deferred = decideAi(observation, prior, []);
    expect(deferred.commands).toEqual([]);
    expect(deferred.decisions[0]).toMatchObject({ action: 'shoot', committedUntilTick: 161 });

    observation.tick = 151;
    first.rangedState = { phase: 'aiming', phaseStartedTick: 146, phaseEndsTick: 161 };
    second.rangedState = { phase: 'drawing', phaseStartedTick: 150, phaseEndsTick: 190 };
    observation.archerFocus!.push({ archerId: second.entityId, targetId: 'reed-target' });
    const interim = decideAi(observation, deferred.state, []);
    expect(interim.decisions[0]).toMatchObject({ action: 'shoot', committedUntilTick: 161 });
    expect(interim.commands).toEqual([]);

    observation.tick = 161;
    first.rangedState = { phase: 'recovery', phaseStartedTick: 161, phaseEndsTick: 191 };
    expect(decideAi(observation, interim.state, []).commands[0]?.order.kind).toBe('rally');
  });

  it('stops deferring when the original archer loses personal focus', () => {
    const { observation, prior } = fixture();
    const first = decideAi(observation, prior, []);
    observation.tick += 10;
    observation.archerFocus = [];
    expect(decideAi(observation, first.state, []).commands[0]?.order.kind).toBe('rally');
  });

  it('ends a window when a newly drawn shot has a blocked lane', () => {
    const { observation, prior, second } = fixture();
    const deferred = decideAi(observation, prior, []);
    expect(deferred.commands).toEqual([]);

    observation.tick = 121;
    second.rangedState = { phase: 'drawing', phaseStartedTick: 120, phaseEndsTick: 163 };
    observation.archerFocus!.push({ archerId: second.entityId, targetId: 'reed-target' });
    observation.obstacles = [
      {
        obstacleId: 'yard-pier',
        boundsMeters: { minX: 2.4, maxX: 3.8, minZ: -4.5, maxZ: -3.5 },
        heightMeters: 3,
      },
    ];
    expect(decideAi(observation, deferred.state, []).commands[0]?.order.kind).toBe('rally');
  });

  it.each([
    [
      'the ordinary ruleset',
      (observation: FactionObservation) => {
        observation.rulesetId = COMBINED_SKIRMISH_RULESET_ID;
      },
    ],
    [
      'an externally issued Shoot',
      (observation: FactionObservation) => {
        observation.ownGroups[0].movement!.commandId = 'manual-shoot';
      },
    ],
    [
      'a blocked lane',
      (observation: FactionObservation) => {
        observation.obstacles = [
          {
            obstacleId: 'screen',
            boundsMeters: { minX: -2, maxX: 2, minZ: -9, maxZ: -8 },
            heightMeters: 3,
          },
        ];
      },
    ],
    [
      'no ammunition',
      (observation: FactionObservation) => {
        observation.ownEntities[0].ammunition!.arrowsRemaining = 0;
      },
    ],
    [
      'a draw outside the 80-tick limit',
      (observation: FactionObservation) => {
        observation.ownEntities[0].rangedState = {
          phase: 'drawing',
          phaseStartedTick: 110,
          phaseEndsTick: 180,
        };
      },
    ],
    [
      'critical fatigue',
      (observation: FactionObservation) => {
        for (const entity of observation.ownEntities) entity.condition!.stamina = 0.1;
      },
    ],
  ])('does not defer Rally for %s', (_name, update) => {
    const { observation, prior } = fixture();
    update(observation);
    expect(decideAi(observation, prior, []).commands[0]?.order.kind).toBe('rally');
  });
});
