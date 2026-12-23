import { beforeAll, describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import type { Command, WorkerResponse } from '../../packages/contracts/src/index.js';
import {
  createConditionScenario,
  createMeleeScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'duel-test';
const engage: Command = {
  schemaVersion: 1,
  battleId,
  issuerFactionId: 'reed',
  groupId: 'reed-duelist',
  groupRevision: 1,
  commandId: 'engage',
  order: { kind: 'engage' },
};

beforeAll(async () => {
  await initializeRapier();
});

describe('S12 combat session', () => {
  it('preserves bounded, schema-valid condition and order independence across seeds', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (seed) => {
        const scenario = createMeleeScenario();
        scenario.seed = seed;
        const mirrored = structuredClone(scenario);
        mirrored.entities.reverse();
        mirrored.groups.reverse();
        const first = new BattleSession(battleId, scenario, createRapierSpatialQueries);
        const second = new BattleSession(battleId, mirrored, createRapierSpatialQueries);
        try {
          first.submit('reed', engage);
          second.submit('reed', engage);
          for (let step = 0; step < 5; step += 1) {
            first.advanceTicks(60);
            second.advanceTicks(60);
            for (const faction of scenario.factionIds) {
              const observed = first.observe(faction);
              expect(parseFactionObservation(observed)).toEqual(observed);
              expect(observed).toEqual(second.observe(faction));
              const condition = observed.ownEntities[0].condition!;
              expect(condition.stamina).toBeGreaterThanOrEqual(0);
              expect(condition.stamina).toBeLessThanOrEqual(1);
              expect(new Set(condition.wounds.map((wound) => wound.woundId)).size).toBe(
                condition.wounds.length,
              );
              if (condition.incapacitated) expect(observed.ownGroups).toEqual([]);
            }
          }
        } finally {
          first.dispose();
          second.dispose();
        }
      }),
      { seed: 12, numRuns: 16 },
    );
  });
  it('executes engage through normal commands, exposes impacts and removes incapacitated members', () => {
    const scenario = createMeleeScenario();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      expect(session.observe('reed').ownGroups[0].activeOrder.kind).toBe('hold');
      expect(session.observe('hill').ownGroups[0].activeOrder.kind).toBe('engage');
      expect(session.submit('reed', engage).status).toBe('accepted');
      expect(session.observe('reed').meleeEvents).toEqual([]);
      session.advanceTicks(1200);
      const reed = session.observe('reed');
      const hill = session.observe('hill');
      const warriors = [...reed.ownEntities, ...hill.ownEntities];
      expect(reed.meleeEvents?.some((event) => event.result === 'hit')).toBe(true);
      expect(reed.meleeEvents?.some((event) => event.result === 'shield-block')).toBe(true);
      expect(reed.meleeEvents?.some((event) => event.result === 'miss')).toBe(true);
      expect(reed.ownEntities[0].condition!.wounds.length).toBeGreaterThan(0);
      expect(warriors.some((entity) => entity.condition!.incapacitated)).toBe(true);
      expect(reed.enemyContacts[0]).not.toHaveProperty('condition');
      for (const observation of [reed, hill]) {
        const warrior = observation.ownEntities[0];
        expect(warrior.positionMeters).toEqual(
          scenario.entities.find((entity) => entity.entityId === warrior.entityId)!.positionMeters,
        );
        if (warrior.condition!.incapacitated) {
          expect(warrior.meleeState?.phase).toBe('incapacitated');
          expect(warrior.condition!.wounds.length).toBeGreaterThan(0);
          expect(observation.ownGroups).toEqual([]);
        }
      }
      const wounds = warriors.map((entity) => entity.condition!.wounds);
      session.advanceTicks(120);
      expect(
        [...session.observe('reed').ownEntities, ...session.observe('hill').ownEntities].map(
          (entity) => entity.condition!.wounds,
        ),
      ).toEqual(wounds);
    } finally {
      session.dispose();
    }
  });

  it('preserves observation boundaries and legacy rule behavior', () => {
    const scenario = createMeleeScenario();
    scenario.contactPolicy = 'hidden';
    const hidden = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const legacy = new BattleSession(
      battleId,
      createConditionScenario(),
      createRapierSpatialQueries,
    );
    try {
      hidden.submit('reed', engage);
      hidden.advanceTicks(300);
      expect(hidden.observe('reed').enemyContacts).toEqual([]);
      expect(hidden.observe('reed').meleeEvents).toEqual([]);
      expect(hidden.observe('hill').ownEntities[0].condition!.wounds).toEqual([]);
      expect(legacy.submit('reed', { ...engage, groupId: 'reed-line' })).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(legacy.observe('reed')).not.toHaveProperty('meleeEvents');
    } finally {
      hidden.dispose();
      legacy.dispose();
    }
  });

  it('revises and holds the surviving group after bleeding incapacitates a member', () => {
    const scenario = createMeleeScenario();
    const warrior = scenario.entities[0];
    warrior.condition = {
      stamina: 1,
      wounds: [{ woundId: 'old-cut', region: 'left-leg', kind: 'cut', severity: 0.6 }],
      bloodLossFraction: 0.41999,
      incapacitated: false,
    };
    scenario.entities.push({
      ...structuredClone(warrior),
      entityId: 'reed-survivor',
      positionMeters: { x: 0.7, y: 0, z: 0.55 },
      condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
    });
    scenario.groups[0].memberIds.push('reed-survivor');
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', engage);
      session.advanceTicks(1);
      const observation = session.observe('reed');
      expect(observation.ownGroups[0]).toMatchObject({
        revision: 2,
        memberIds: ['reed-survivor'],
        activeOrder: { kind: 'hold' },
      });
      expect(observation.ownEntities[0]).toMatchObject({
        entityId: warrior.entityId,
        positionMeters: warrior.positionMeters,
        capabilities: ['group-movement'],
        meleeState: { phase: 'incapacitated' },
      });
      expect(observation.ownEntities[1]).toMatchObject({
        condition: { stamina: 1 },
        meleeState: { phase: 'ready' },
      });
      expect(session.submit('reed', { ...engage, commandId: 'stale' })).toMatchObject({
        status: 'rejected',
        reason: 'stale-group',
      });
      expect(
        session.submit('reed', {
          ...engage,
          commandId: 'survivor',
          groupRevision: 2,
          order: { kind: 'move', destinationMeters: { x: 5, z: 5 } },
        }),
      ).toMatchObject({ status: 'accepted' });
      session.advanceTicks(30);
      const later = session.observe('reed');
      expect(later.ownEntities[0].positionMeters).toEqual(warrior.positionMeters);
      expect(later.ownEntities[1].positionMeters).not.toEqual(
        observation.ownEntities[1].positionMeters,
      );
    } finally {
      session.dispose();
    }
  });

  it.each([1, 2, 4] as const)('matches a direct replay and worker at equal ticks (%sx)', (rate) => {
    const scenario = createMeleeScenario();
    const direct = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const responses: WorkerResponse[] = [];
    const worker = new WorkerSession(
      (message) => responses.push(message),
      createRapierSpatialQueries,
    );
    const request = (requestId: string, payload: unknown) => ({
      schemaVersion: 1,
      messageKind: 'request',
      requestId,
      payload,
    });
    try {
      worker.receive(
        request('ready', {
          kind: 'initialize',
          battleId,
          scenario,
          playerFactionId: 'reed',
          initialRate: rate,
        }),
        0,
      );
      worker.receive(request('engage', { kind: 'submit-command', command: engage }), 0);
      direct.submit('reed', engage);
      direct.advanceTicks(120);
      for (let ms = 5; ms <= 4000 / rate; ms += 5) worker.pulse(ms);
      worker.receive(request('observe', { kind: 'observe' }), 4000 / rate);
      const frame = responses.at(-1)?.payload;
      expect(frame?.kind).toBe('frame');
      if (frame?.kind !== 'frame') throw new Error('Expected worker frame.');
      expect(frame.observation).toEqual(direct.observe('reed'));
      const trace = direct.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      worker.dispose();
      direct.dispose();
    }
  });
});
