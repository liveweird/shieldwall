import { beforeAll, describe, expect, it } from 'vitest';

import {
  parseScenario,
  parseFactionObservation,
  parseWorkerResponse,
  type FactionObservation,
  type MeleeEvent,
  type WorkerRequestPayload,
} from '../../packages/contracts/src/index.js';
import { meleeCadenceRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { MeleeCombat } from '../../packages/simulation/src/melee.js';
import {
  createMeleeCadenceScenario,
  type MeleeCadenceVariant,
} from '../../packages/simulation/src/meleeCadenceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';
import { initialWarriorPoseState, updateWarriorPose } from '../../src/battlefield/warriorPose.js';

beforeAll(initializeRapier);

interface Exchange {
  readonly start: number;
  readonly due: number;
  event?: MeleeEvent;
}

function observeExchanges(variant: MeleeCadenceVariant) {
  const input = meleeCadenceRun(variant);
  const session = new BattleSession(input.battleId, input.scenario, createRapierSpatialQueries);
  const exchanges = new Map<string, Exchange[]>();
  try {
    for (let tick = 1; tick <= 55; tick += 1) {
      session.advanceTicks(1);
      for (const faction of input.scenario.factionIds) {
        const observation = session.observe(faction);
        for (const { entityId, meleeState } of observation.ownEntities) {
          if (meleeState?.phase === 'wind-up' && meleeState.phaseStartedTick === tick) {
            const attacks = exchanges.get(entityId) ?? [];
            attacks.push({ start: tick, due: meleeState.phaseEndsTick });
            exchanges.set(entityId, attacks);
          }
          const attack = exchanges.get(entityId)?.at(-1);
          if (attack?.due !== tick) continue;
          attack.event = observation.meleeEvents?.find(
            ({ attackerId, tick: eventTick }) => attackerId === entityId && eventTick === tick,
          );
          expect(attack.event).toBeDefined();
          expect(meleeState?.phaseStartedTick).toBe(tick);
        }
      }
    }
    return [...exchanges.values()];
  } finally {
    session.dispose();
  }
}

function counts(ticks: readonly number[]) {
  return [...new Set(ticks)]
    .sort((a, b) => a - b)
    .map((tick) => [tick, ticks.filter((value) => tick === value).length]);
}

describe('L17 melee cadence', () => {
  it('staggers first and subsequent legal interactions while retaining same-tick impacts', () => {
    const fixed = observeExchanges('fixed');
    const varied = observeExchanges('varied');
    expect(fixed).toHaveLength(16);
    expect(varied).toHaveLength(16);
    expect(counts(fixed.map(([first]) => first.start))).toEqual([[1, 16]]);
    expect(counts(fixed.map(([, second]) => second.due))).toEqual([[37, 16]]);
    expect(counts(varied.map(([first]) => first.start))).toEqual([
      [1, 3],
      [2, 2],
      [3, 2],
      [4, 3],
      [5, 3],
      [6, 3],
    ]);
    const firstImpacts = counts(varied.map(([first]) => first.event!.tick));
    const secondImpacts = counts(varied.map(([, second]) => second.event!.tick));
    expect(firstImpacts).toHaveLength(8);
    expect([firstImpacts.at(0)?.[0], firstImpacts.at(-1)?.[0]]).toEqual([11, 18]);
    expect([secondImpacts.at(0)?.[0], secondImpacts.at(-1)?.[0]]).toEqual([38, 50]);
    expect(firstImpacts.some(([, count]) => count > 1)).toBe(true);
    expect(secondImpacts.some(([, count]) => count > 1)).toBe(true);
    expect(varied.map(([first]) => first.event?.result)).toContain('shield-block');
    for (const [first] of varied) expect(first.due - first.start).toBeGreaterThanOrEqual(10);
  });

  it('restarts the same opening delay after a target leaves reach and spends stamina only at commitment', () => {
    const { entities, seed } = createMeleeCadenceScenario();
    const attacker = entities.find(({ entityId }) => entityId === 'reed-cadence-001')!;
    const target = entities.find(({ entityId }) => entityId === 'hill-cadence-001')!;
    const fighters = [attacker, target];
    const engage = new Set([attacker.entityId]);
    const melee = new MeleeCombat(seed, undefined, false, true, true);
    melee.initialize(fighters);
    const step = (tick: number) => melee.advance(tick, fighters, engage, 'all-visible-sandbox', []);

    step(1);
    expect(attacker.meleeState?.phase).toBe('ready');
    target.positionMeters.z = 8;
    step(2);
    target.positionMeters.z = 0.8;
    for (let tick = 3; tick <= 6; tick += 1) step(tick);
    expect(attacker.meleeState?.phase).toBe('ready');
    expect(attacker.condition?.stamina).toBe(1);
    expect(melee.recentEvents()).toEqual([]);
    step(7);
    expect(attacker.meleeState).toMatchObject({ phase: 'wind-up', phaseStartedTick: 7 });
    expect(attacker.condition?.stamina).toBeLessThan(1);
  });

  it('uses the observed phase boundary as the rendered strike contact', () => {
    const input = meleeCadenceRun('varied');
    const session = new BattleSession(input.battleId, input.scenario, createRapierSpatialQueries);
    const entityId = 'reed-cadence-001';
    const sample = () => {
      const observation = session.observe('reed');
      const actor = observation.ownEntities.find((entity) => entity.entityId === entityId)!;
      return {
        observation,
        input: {
          tick: observation.tick,
          positionMeters: actor.positionMeters,
          shieldBraced: actor.shieldBraced,
          meleeState: actor.meleeState,
          weaponKind: 'spear' as const,
        },
      };
    };
    try {
      session.advanceTicks(5);
      const windUp = sample();
      expect(windUp.input.meleeState).toEqual({
        phase: 'wind-up',
        phaseStartedTick: 5,
        phaseEndsTick: 15,
      });
      session.advanceTicks(9);
      const reaction = { kind: 'hit' as const, tick: 14 };
      const before = updateWarriorPose(initialWarriorPoseState(), {
        ...sample().input,
        reaction,
        preserveMeleeMotion: true,
      });
      expect(
        updateWarriorPose(initialWarriorPoseState(), {
          ...sample().input,
          reaction,
        }).pose.clip,
      ).toBe('Hit');
      expect(before.pose.clip).toBe('GuardThrust');
      expect(before.pose.progress).toBeCloseTo(0.585);
      session.advanceTicks(1);
      const impact = sample();
      expect(impact.observation.meleeEvents).toContainEqual(
        expect.objectContaining({ attackerId: entityId, tick: 15, result: 'shield-block' }),
      );
      const reactionAtContact = { kind: 'hit' as const, tick: 15 };
      const contactPose = updateWarriorPose(before, {
        ...impact.input,
        reaction: reactionAtContact,
        preserveMeleeMotion: true,
        observedStrikeTick: 15,
      });
      expect(contactPose.pose).toMatchObject({
        clip: 'GuardThrust',
        progress: 0.65,
      });
      expect(
        updateWarriorPose(contactPose, {
          ...impact.input,
          tick: 16,
          reaction: reactionAtContact,
          observedStrikeTick: 15,
        }).pose.clip,
      ).toBe('Hit');
      expect(
        updateWarriorPose(before, {
          ...impact.input,
          tick: 16,
          reaction: reactionAtContact,
          observedStrikeTick: 15,
        }).pose.clip,
      ).toBe('GuardThrust');
    } finally {
      session.dispose();
    }
  });

  it('preserves the first own strike sample after the dense event list evicts its event', () => {
    const input = meleeCadenceRun('varied', 100, true);
    const session = new BattleSession(input.battleId, input.scenario, createRapierSpatialQueries);
    try {
      let missing = false;
      for (let tick = 4; tick <= 32 && !missing; tick += 4) {
        session.advanceTicks(4);
        const frame = parseFactionObservation(session.observe('reed'));
        expect(frame.enemyContacts.length).toBeGreaterThan(0);
        expect(
          frame.enemyContacts.every(
            ({ meleeState }) => !meleeState || !('strikeResolved' in meleeState),
          ),
        ).toBe(true);
        const warrior = frame.ownEntities.find(
          ({ entityId, meleeState }) =>
            meleeState?.phase === 'recovery' &&
            meleeState.strikeResolved &&
            meleeState.phaseStartedTick > tick - 4 &&
            !frame.meleeEvents?.some(
              ({ attackerId, tick: strikeTick }) =>
                attackerId === entityId && strikeTick === meleeState.phaseStartedTick,
            ),
        );
        if (!warrior || warrior.meleeState?.phase !== 'recovery') continue;
        expect(frame.meleeEvents).toHaveLength(64);
        const batchedInput = {
          tick,
          positionMeters: warrior.positionMeters,
          meleeState: warrior.meleeState,
          reaction: { kind: 'hit' as const, tick: warrior.meleeState.phaseStartedTick },
          weaponKind: 'spear' as const,
        };
        const frameBefore = initialWarriorPoseState();
        const sample = updateWarriorPose(frameBefore, batchedInput);
        expect(sample.pose.clip).toBe('Thrust');
        expect(sample.pose.progress).toBeGreaterThanOrEqual(0.65);
        expect(updateWarriorPose(sample, batchedInput).pose).toEqual(sample.pose);
        expect(updateWarriorPose(sample, { ...batchedInput, tick: tick + 1 }).pose.clip).toBe(
          'Hit',
        );
        missing = true;
      }
      expect(missing).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('keeps a cancelled wind-up distinct from a resolved strike in own observations', () => {
    const input = meleeCadenceRun('varied', 8, true);
    const session = new BattleSession(input.battleId, input.scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(5);
      const actor = () =>
        session
          .observe('reed')
          .ownEntities.find(({ entityId }) => entityId === 'reed-cadence-001')!;
      expect(actor().meleeState?.phase).toBe('wind-up');
      expect(
        session.submit('reed', {
          schemaVersion: 1,
          battleId: input.battleId,
          commandId: 'hold-before-contact',
          issuerFactionId: 'reed',
          groupId: 'reed-cadence-line',
          groupRevision: 1,
          order: { kind: 'hold' },
        }).status,
      ).toBe('accepted');
      session.advanceTicks(1);
      expect(actor().meleeState).toMatchObject({ phase: 'recovery', phaseStartedTick: 6 });
      expect(actor().meleeState).not.toHaveProperty('strikeResolved');
      expect(
        updateWarriorPose(initialWarriorPoseState(), {
          tick: 6,
          positionMeters: actor().positionMeters,
          meleeState: actor().meleeState,
          reaction: { kind: 'hit', tick: 6 },
        }).pose.clip,
      ).toBe('Hit');
    } finally {
      session.dispose();
    }
  });

  it('keeps the existing terrain contract and reconstructs both recordings exactly', () => {
    const withoutTerrain = createMeleeCadenceScenario();
    delete withoutTerrain.terrain;
    expect(() => parseScenario(withoutTerrain)).toThrow();
    for (const variant of ['fixed', 'varied'] as const) {
      const recording = runHeadless(meleeCadenceRun(variant), createRapierSpatialQueries);
      const replay = replayTrace(recording, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(recording);
      } finally {
        replay.dispose();
      }
    }
  });

  it.each([1, 4] as const)('matches a paused %i× Worker to the same headless ticks', (rate) => {
    const input = meleeCadenceRun('varied');
    const session = new BattleSession(input.battleId, input.scenario, createRapierSpatialQueries);
    let latest: FactionObservation | undefined;
    let now = 0;
    let sequence = 0;
    const worker = new WorkerSession((message) => {
      const { payload } = parseWorkerResponse(message);
      if (payload.kind === 'error') throw new Error(payload.message);
      if (payload.kind === 'ready' || payload.kind === 'frame') latest = payload.observation;
    }, createRapierSpatialQueries);
    const send = (payload: WorkerRequestPayload) =>
      worker.receive(
        {
          schemaVersion: 1,
          messageKind: 'request',
          requestId: `melee-cadence-${++sequence}`,
          payload,
        },
        now,
      );
    const advanceTo = (tick: number) => {
      while (latest!.tick < tick && now < 10_000) worker.pulse((now += 5));
      expect(latest!.tick).toBe(tick);
      session.advanceTicks(tick - session.tick);
      expect(latest).toEqual(session.observe('reed'));
    };
    try {
      send({
        kind: 'initialize',
        battleId: input.battleId,
        scenario: input.scenario,
        playerFactionId: 'reed',
        initialRate: 0,
      });
      send({ kind: 'set-rate', rate });
      advanceTo(5);
      send({ kind: 'set-rate', rate: 0 });
      worker.pulse((now += 1000));
      send({ kind: 'observe' });
      expect(latest).toEqual(session.observe('reed'));
      send({ kind: 'set-rate', rate });
      for (const tick of [15, 50, 90, 150]) advanceTo(tick);
    } finally {
      worker.dispose();
      session.dispose();
    }
  });
});
