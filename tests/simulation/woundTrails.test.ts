import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseWorkerResponse,
  type Command,
  type FactionObservation,
  type LivingEntity,
  type WorkerRequestPayload,
  type WorkerResponsePayload,
  type Wound,
} from '../../packages/contracts/src/index.js';
import { createCpuSkirmishScenario } from '../../packages/simulation/src/demoScenario.js';
import { ENGAGEMENT_DEFENDER_ID } from '../../packages/simulation/src/engagementStanceScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import {
  createRaisedDeckCombatScenario,
  RAISED_DECK_COMBAT_REED_ID,
} from '../../packages/simulation/src/raisedDeckCombatScenario.js';
import {
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { createTerrainGateScenario } from '../../packages/simulation/src/terrainGateScenario.js';
import { createWeaponLossScenario } from '../../packages/simulation/src/weaponLossScenario.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';
import { WoundTrails } from '../../packages/simulation/src/woundTrails.js';

const BATTLE_ID = 'wound-trails';

function injure(entity: LivingEntity, severity: number, kind: Wound['kind'] = 'cut'): void {
  entity.condition!.wounds.push({
    woundId: `${entity.entityId}-preset-injury`,
    region: 'left-arm',
    kind,
    severity,
  });
}

function woundedDeck() {
  const scenario = createRaisedDeckCombatScenario('screened');
  injure(scenario.entities[0], 0.2);
  injure(scenario.entities[1], 0.62, 'puncture');
  return scenario;
}

const walkBelowDeck: Command = {
  schemaVersion: 1,
  battleId: BATTLE_ID,
  commandId: 'walk-below-deck',
  groupId: RAISED_DECK_COMBAT_REED_ID,
  issuerFactionId: 'reed',
  groupRevision: 1,
  order: {
    kind: 'move',
    destinationSurfaceId: RAISED_DECK_GROUND_ID,
    destinationMeters: { x: 1.7, z: 0 },
  },
};

function workerHarness() {
  let latest: WorkerResponsePayload | undefined;
  const worker = new WorkerSession((response) => {
    latest = parseWorkerResponse(response).payload;
  }, createRapierSpatialQueries);
  let index = 0;
  function send(payload: WorkerRequestPayload, now = 0): WorkerResponsePayload | undefined {
    latest = undefined;
    worker.receive(
      { schemaVersion: 1, messageKind: 'request', requestId: `wound-trail-${++index}`, payload },
      now,
    );
    return latest;
  }
  return { worker, send };
}

function observation(payload: WorkerResponsePayload | undefined): FactionObservation {
  if (payload?.kind !== 'frame' && payload?.kind !== 'ready')
    throw new Error(`Expected an observation, got ${JSON.stringify(payload)}.`);
  return payload.observation;
}

beforeAll(async () => {
  await initializeRapier();
});

describe('L19 owned ground marks', () => {
  it('moves a trail below a screened deck without sharing marks or changing default replay', () => {
    const battle = new BattleSession(BATTLE_ID, woundedDeck());
    try {
      expect(battle.observe('reed', false, false, true).ownBloodMarks).toEqual([]);
      expect(battle.submit('reed', walkBelowDeck).status).toBe('accepted');
      battle.advanceTicks(132);
      const lower = parseFactionObservation(battle.observe('reed', false, false, true));
      const upper = battle.observe('hill', false, false, true);
      expect(lower.enemyContacts).toHaveLength(0);
      expect(lower.ownEntities[0].positionMeters).toMatchObject({ x: 1.7, y: 0, z: 0 });
      expect(lower.ownBloodMarks!.length).toBeGreaterThan(5);
      expect(lower.ownBloodMarks!.at(-1)?.positionMeters.x).toBeGreaterThan(1.48);
      for (const mark of lower.ownBloodMarks!) {
        expect(mark.tick % 6).toBe(0);
        expect(mark.positionMeters.y).toBe(0);
        expect(mark.intensity).toBeCloseTo(0.2);
      }
      expect(upper.ownBloodMarks).toHaveLength(1);
      expect(upper.ownBloodMarks![0].positionMeters).toEqual({ x: 1.7, y: 3, z: 0 });
      expect(upper.ownBloodMarks![0].intensity).toBeGreaterThan(lower.ownBloodMarks![0].intensity);

      expect(battle.observe('reed')).not.toHaveProperty('ownBloodMarks');
      const trace = battle.exportTrace();
      expect(trace.finalObservations?.every((view) => !('ownBloodMarks' in view))).toBe(true);
      const replayed = replayTrace(trace);
      try {
        expect(JSON.stringify(replayed.exportTrace())).toBe(JSON.stringify(trace));
        expect(replayed.observe('reed', false, false, true)).toEqual(lower);
        expect(replayed.observe('hill', false, false, true)).toEqual(upper);
      } finally {
        replayed.dispose();
      }

      lower.ownBloodMarks![0].positionMeters.x = 999;
      lower.ownBloodMarks!.pop();
      const detached = battle.observe('reed', false, false, true).ownBloodMarks!;
      expect(detached.length).toBeGreaterThan(lower.ownBloodMarks!.length);
      expect(detached[0].positionMeters.x).not.toBe(999);
    } finally {
      battle.dispose();
    }
  });

  it('bounds faction histories independently and evicts old marks in tick and entity order', () => {
    const {
      entities: [reed, hill],
    } = woundedDeck();
    const reedLine = ['r-5', 'r-3', 'r-1', 'r-4', 'r-2'].map((entityId, index) => ({
      ...structuredClone(reed),
      entityId,
      positionMeters: { x: index, y: 0, z: 0 },
    }));
    const trails = new WoundTrails([...reedLine, hill], () => true);
    for (let tick = 6; tick <= 432; tick += 6) {
      for (const member of reedLine) member.positionMeters.z += 0.3;
      trails.capture(tick);
    }
    const red = trails.marksFor('reed');
    expect(red).toHaveLength(256);
    expect(red[0].tick).toBe(126);
    expect(red.slice(-5).map(({ positionMeters }) => positionMeters.x)).toEqual([2, 4, 1, 3, 0]);
    expect(trails.marksFor('hill')).toMatchObject([
      { tick: 426, positionMeters: hill.positionMeters },
    ]);

    for (const member of reedLine) member.condition!.incapacitated = true;
    for (let tick = 438; tick <= 792; tick += 6) trails.capture(tick);
    expect(trails.marksFor('reed')).toEqual([]);
    expect(trails.marksFor('hill')).toMatchObject([
      { tick: 786, positionMeters: hill.positionMeters },
    ]);
  });

  it('starts fresh marks after the sampled melee impact and stops when the warrior loses consciousness', () => {
    const scenario = createWeaponLossScenario('grip');
    const injured = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
    injured.condition!.bloodLossFraction = 0.41999;
    const battle = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
    try {
      battle.advanceTicks(30);
      const impact = battle.observe('reed', false, false, true);
      expect(impact.ownBloodMarks).toEqual([]);
      expect(
        impact.ownEntities.find(({ entityId }) => entityId === injured.entityId)?.condition?.wounds,
      ).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'cut' })]));
      battle.advanceTicks(36);
      const after = battle.observe('reed', false, false, true);
      expect(
        after.ownEntities.find(({ entityId }) => entityId === injured.entityId)?.condition
          ?.incapacitated,
      ).toBe(true);
      expect(after.ownBloodMarks).toEqual([]);
    } finally {
      battle.dispose();
    }

    injured.condition!.bloodLossFraction = 0;
    const survivor = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
    try {
      let firstImpact = -1;
      while (survivor.tick < 30) {
        survivor.advanceTicks(1);
        const view = survivor.observe('reed', false, false, true);
        expect(view.ownBloodMarks).toEqual([]);
        if (
          view.ownEntities
            .find(({ entityId }) => entityId === injured.entityId)
            ?.condition?.wounds.some(({ kind }) => kind === 'cut')
        ) {
          firstImpact = survivor.tick;
          break;
        }
      }
      expect(firstImpact).toBeGreaterThan(0);
      const firstSample = (Math.floor(firstImpact / 6) + 1) * 6;
      survivor.advanceTicks(firstSample - survivor.tick);
      const view = survivor.observe('reed', false, false, true);
      expect(view.ownBloodMarks).toEqual([
        {
          tick: firstSample,
          positionMeters: view.ownEntities.find(({ entityId }) => entityId === injured.entityId)!
            .positionMeters,
          intensity: expect.any(Number),
        },
      ]);
    } finally {
      survivor.dispose();
    }
  });

  it('omits continuous transit heights while climbing steps and resumes on the landing', () => {
    const battle = new BattleSession(BATTLE_ID, woundedDeck());
    try {
      expect(
        battle.submit('reed', {
          ...walkBelowDeck,
          commandId: 'take-stairs',
          order: {
            kind: 'move',
            destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
            destinationMeters: { x: -1.7, z: 0 },
          },
        }).status,
      ).toBe('accepted');
      let climbed = false;
      for (let tick = 0; tick < 480; tick += 6) {
        battle.advanceTicks(6);
        const view = battle.observe('reed', false, false, true);
        const supportId = view.ownSurfaceAssignments![0].supportId;
        if (supportId === RAISED_DECK_STAIRS_ID) {
          climbed = true;
          expect(view.ownBloodMarks!.every(({ positionMeters }) => positionMeters.y === 0)).toBe(
            true,
          );
        } else if (
          supportId === RAISED_DECK_PLATFORM_ID &&
          view.ownGroups[0].movement?.status === 'arrived'
        ) {
          expect(climbed).toBe(true);
          expect(view.ownBloodMarks!.some(({ positionMeters }) => positionMeters.y === 3)).toBe(
            true,
          );
          return;
        }
      }
      throw new Error('Warrior never arrived on the deck.');
    } finally {
      battle.dispose();
    }
  });

  it('emits no marks for blunt wounds or on a submerged ford while active bleeding continues', () => {
    const scenario = createTerrainGateScenario('wide');
    const bleeding = scenario.entities.find(({ entityId }) => entityId === 'reed-south-line-1')!;
    const bruised = scenario.entities.find(({ entityId }) => entityId === 'reed-south-line-2')!;
    bleeding.positionMeters = { x: 0.475, y: -0.16, z: 0 };
    bruised.positionMeters = { x: 1.325, y: -0.16, z: 0 };
    injure(bleeding, 0.3);
    injure(bruised, 0.33, 'blunt');
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    expect(terrain.sample(bleeding.positionMeters)?.waterDepthMeters).toBeGreaterThan(0);
    const battle = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
    try {
      battle.advanceTicks(36);
      const before = battle.observe('reed', false, false, true);
      expect(before.ownBloodMarks).toEqual([]);
      expect(
        before.ownEntities.find(({ entityId }) => entityId === bleeding.entityId)!.condition!
          .bloodLossFraction,
      ).toBeGreaterThan(0);
      expect(
        battle.submit('reed', {
          ...walkBelowDeck,
          commandId: 'leave-ford',
          groupId: 'reed-south-line',
          order: { kind: 'move', destinationMeters: { x: 0.9, z: 8 } },
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(420);
      const marks = battle.observe('reed', false, false, true).ownBloodMarks!;
      expect(marks.length).toBeGreaterThan(2);
      for (const { positionMeters, intensity } of marks) {
        expect(terrain.sample(positionMeters)?.waterDepthMeters).toBe(0);
        expect(intensity).toBeCloseTo(0.3);
      }
    } finally {
      battle.dispose();
    }
  });

  it.each([1, 2, 4] as const)('matches a headless walk and holds marks paused at %i×', (rate) => {
    const scenario = woundedDeck();
    const battle = new BattleSession(BATTLE_ID, scenario);
    const { worker, send } = workerHarness();
    try {
      const initial = observation(
        send({
          kind: 'initialize',
          battleId: BATTLE_ID,
          scenario,
          playerFactionId: 'reed',
          initialRate: rate,
          includeOwnBloodMarks: true,
        }),
      );
      expect(initial.ownBloodMarks).toEqual([]);
      expect(send({ kind: 'submit-command', command: walkBelowDeck })).toMatchObject({
        kind: 'command-outcome',
        outcome: { status: 'accepted' },
      });
      const endMs = 6_000 / rate;
      for (let now = 50; now <= endMs; now += 50) worker.pulse(now);
      const frame = observation(send({ kind: 'set-rate', rate: 0 }, endMs));
      expect(frame.tick).toBe(180);
      battle.submit('reed', walkBelowDeck);
      battle.advanceTicks(180);
      expect(frame.ownBloodMarks).toEqual(battle.observe('reed', false, false, true).ownBloodMarks);
      expect(frame.ownBloodMarks!.length).toBeGreaterThan(5);
      worker.pulse(endMs + 1_000);
      expect(observation(send({ kind: 'observe' }, endMs + 1_000))).toEqual(frame);
    } finally {
      battle.dispose();
      worker.dispose();
    }
  });

  it('switches faction snapshots at the same tick and starts fresh when the worker restarts', () => {
    const scenario = createCpuSkirmishScenario();
    injure(scenario.entities[0], 0.1);
    injure(
      scenario.entities.find(({ factionId }) => factionId === 'hill')!,
      0.55,
    );
    const { worker, send } = workerHarness();
    const settings = {
      kind: 'initialize-spectator',
      battleId: BATTLE_ID,
      scenario,
      viewFactionId: 'reed',
      initialRate: 1,
      includeOwnBloodMarks: true,
    } as const;
    try {
      expect(observation(send(settings)).ownBloodMarks).toEqual([]);
      worker.pulse(200);
      const reeds = observation(send({ kind: 'set-rate', rate: 0 }, 200));
      expect(reeds).toMatchObject({ tick: 6, factionId: 'reed' });
      expect(reeds.ownBloodMarks).toHaveLength(1);
      expect(reeds.ownBloodMarks![0].intensity).toBeCloseTo(0.1);
      const hills = observation(send({ kind: 'set-view-faction', factionId: 'hill' }, 200));
      expect(hills).toMatchObject({ tick: 6, factionId: 'hill' });
      expect(hills.ownBloodMarks).toHaveLength(1);
      expect(hills.ownBloodMarks![0].intensity).toBeCloseTo(0.55);
      expect(observation(send({ kind: 'set-view-faction', factionId: 'reed' }, 200))).toEqual(
        reeds,
      );
      worker.dispose();
      expect(observation(send({ ...settings, battleId: 'new-battle' })).ownBloodMarks).toEqual([]);
    } finally {
      worker.dispose();
    }
  });
});
