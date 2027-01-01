import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseWorkerResponse,
  type FactionObservation,
  type WorkerRequestPayload,
  type WorkerResponsePayload,
} from '../../packages/contracts/src/index.js';
import {
  createCriticalImpactScenario,
  CRITICAL_IMPACT_ATTACKER_ID,
  CRITICAL_IMPACT_DEFENDER_ID,
  CRITICAL_IMPACT_MODES,
  type CriticalImpactMode,
} from '../../packages/simulation/src/criticalImpactScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  CRITICAL_IMPACT_RULESET_ID,
  WEAPON_LOSS_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'critical-impact-test';
const impactTick = 11;

beforeAll(initializeRapier);

function start(mode: CriticalImpactMode): BattleSession {
  return new BattleSession(
    battleId,
    createCriticalImpactScenario(mode),
    createRapierSpatialQueries,
  );
}

function defender({ ownEntities }: FactionObservation) {
  return ownEntities.find(({ entityId }) => entityId === CRITICAL_IMPACT_DEFENDER_ID)!;
}

function withoutClassification(frame: FactionObservation): FactionObservation {
  const rest = { ...frame };
  delete rest.ownFatalities;
  return { ...rest, scenarioId: 'critical-impact-matched', rulesetId: WEAPON_LOSS_RULESET_ID };
}

describe('L19 critical impact drill', () => {
  it('classifies just the over-threshold impact at contact while preserving the original gameplay in both views', () => {
    const sessions = CRITICAL_IMPACT_MODES.map(start);
    try {
      for (const session of sessions) {
        session.advanceTicks(impactTick - 1);
        const before = parseFactionObservation(session.observe('reed'));
        expect(defender(before).condition!.incapacitated).toBe(false);
        expect(defender(before).condition!.wounds).toHaveLength(1);
        expect(before.meleeEvents).toEqual([]);
        expect(before.groundWeapons).toEqual([]);
        if (before.rulesetId === CRITICAL_IMPACT_RULESET_ID)
          expect(before.ownFatalities).toEqual([]);
        else expect(before).not.toHaveProperty('ownFatalities');
        session.advanceTicks(1);
      }

      const [fatal, ordinary, legacy] = sessions.map((session) =>
        parseFactionObservation(session.observe('reed')),
      );
      for (const after of [fatal, ordinary, legacy]) {
        expect(after.meleeEvents).toEqual([
          expect.objectContaining({
            attackerId: CRITICAL_IMPACT_ATTACKER_ID,
            targetId: CRITICAL_IMPACT_DEFENDER_ID,
            tick: impactTick,
            result: 'hit',
            region: 'head',
          }),
        ]);
        expect(defender(after).condition!.incapacitated).toBe(true);
        expect(defender(after).meleeState).toEqual({
          phase: 'incapacitated',
          phaseStartedTick: impactTick,
        });
        expect(defender(after).equipment?.weaponMissing).toBe(true);
        expect(after.groundWeapons).toEqual([
          expect.objectContaining({
            weaponId: 'battlefield-weapon-3',
            weaponProfileId: 'norse-spear',
            droppedTick: impactTick,
          }),
        ]);
      }
      const criticalWound = defender(fatal).condition!.wounds[1];
      expect(criticalWound).toMatchObject({ kind: 'puncture', region: 'head' });
      expect(criticalWound.severity).toBeCloseTo(0.7215110904633346, 8);
      expect(defender(ordinary).condition!.wounds[1].severity).toBeCloseTo(0.7064796805256655, 8);
      expect(fatal.ownFatalities).toEqual([
        { entityId: CRITICAL_IMPACT_DEFENDER_ID, woundId: criticalWound.woundId, tick: impactTick },
      ]);
      expect(ordinary.ownFatalities).toEqual([]);
      expect(legacy).not.toHaveProperty('ownFatalities');
      expect(withoutClassification(fatal)).toEqual(withoutClassification(legacy));
      const [hill, , hillLegacy] = sessions.map((session) =>
        parseFactionObservation(session.observe('hill')),
      );
      expect(hill.ownFatalities).toEqual([]);
      expect(
        hill.enemyContacts.some(({ entityId }) => entityId === CRITICAL_IMPACT_DEFENDER_ID),
      ).toBe(true);
      expect(withoutClassification(hill)).toEqual(withoutClassification(hillLegacy));

      const detached = sessions[0].observe('reed');
      detached.ownFatalities![0].tick = 1;
      for (const [index, session] of sessions.entries()) {
        session.advanceTicks(30);
        const before = [fatal, ordinary, legacy][index];
        expect(session.observe('reed').ownFatalities).toEqual(before.ownFatalities);
        expect(session.observe('reed').groundWeapons).toEqual(before.groundWeapons);
      }
    } finally {
      for (const session of sessions) session.dispose();
    }
  });

  it.each(CRITICAL_IMPACT_MODES)('replays the %s fixture byte for byte', (mode) => {
    const session = start(mode);
    try {
      session.advanceTicks(30);
      const trace = session.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
      if (mode === 'fatal') {
        const altered = structuredClone(trace);
        altered.finalObservations!.find(
          ({ factionId }) => factionId === 'reed',
        )!.ownFatalities![0].tick -= 1;
        expect(() => replayTrace(altered, createRapierSpatialQueries)).toThrow(
          /deterministic replay/,
        );
      }
    } finally {
      session.dispose();
    }
  });

  it('requires the private field just for the opt-in ruleset', () => {
    const experiment = start('fatal');
    const historical = start('legacy');
    try {
      const optIn = experiment.observe('reed');
      expect(parseFactionObservation(optIn).ownFatalities).toEqual([]);
      delete optIn.ownFatalities;
      expect(() => parseFactionObservation(optIn)).toThrow(/ownFatalities/);
      expect(() =>
        parseFactionObservation({ ...historical.observe('reed'), ownFatalities: [] }),
      ).toThrow(/ownFatalities/);
    } finally {
      experiment.dispose();
      historical.dispose();
    }
  });

  it('preserves the record while paused and starts a fresh worker session without it', () => {
    let latest: WorkerResponsePayload | undefined;
    const worker = new WorkerSession((message) => {
      latest = parseWorkerResponse(message).payload;
    }, createRapierSpatialQueries);
    const initialize = {
      kind: 'initialize',
      scenario: createCriticalImpactScenario('fatal'),
      battleId,
      playerFactionId: 'reed',
      initialRate: 1,
    } as const;
    let requests = 0;
    const send = (payload: WorkerRequestPayload, now = 0) => {
      latest = undefined;
      worker.receive(
        { schemaVersion: 1, messageKind: 'request', requestId: `critical-${++requests}`, payload },
        now,
      );
      const response = latest as WorkerResponsePayload | undefined;
      if (response?.kind !== 'ready' && response?.kind !== 'frame')
        throw new Error(`Expected a worker observation, got ${JSON.stringify(response)}.`);
      return response.observation;
    };
    try {
      expect(send(initialize).ownFatalities).toEqual([]);
      for (let now = 100; now <= 400; now += 100) worker.pulse(now);
      const paused = send({ kind: 'set-rate', rate: 0 }, 400);
      expect(paused.tick).toBe(12);
      expect(paused.ownFatalities).toEqual([
        expect.objectContaining({ entityId: CRITICAL_IMPACT_DEFENDER_ID, tick: impactTick }),
      ]);
      worker.pulse(1_400);
      expect(send({ kind: 'observe' }, 1_400)).toEqual(paused);
      worker.dispose();
      expect(send({ ...initialize, battleId: 'critical-impact-reset' }, 1_400)).toMatchObject({
        tick: 0,
        ownFatalities: [],
      });
    } finally {
      worker.dispose();
    }
  });
});
