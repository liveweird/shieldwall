import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  parseWorkerResponse,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { createFreeAnimalScenario } from '../../packages/simulation/src/animalScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { FIRE_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'free-animal-test';

beforeAll(initializeRapier);

function battle(scenario = createFreeAnimalScenario()) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

describe('S24 free animals in the battle session', () => {
  it('gates animal fields, identities, neutral membership and combined population', () => {
    const scenario = createFreeAnimalScenario();
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(() => parseScenario({ ...scenario, animals: undefined })).toThrow(/animals/);
    expect(() => parseScenario({ ...scenario, rulesetId: FIRE_RULESET_ID })).toThrow(/animals/);

    const duplicate = structuredClone(scenario);
    duplicate.animals![0].entityId = duplicate.entities[0].entityId;
    expect(() => battle(duplicate)).toThrow(/Duplicate entityId/);

    const membership = structuredClone(scenario);
    membership.groups[0].memberIds.push(membership.animals![0].entityId);
    expect(() => battle(membership)).toThrow(/unavailable member/);

    const overlap = structuredClone(scenario);
    overlap.animals![0].positionMeters = overlap.entities[0].positionMeters;
    expect(() => battle(overlap)).toThrow(/overlaps an initial animal/);

    const oversized = structuredClone(scenario);
    oversized.entities.push({
      ...oversized.entities[0],
      entityId: 'extra-human',
      positionMeters: { x: 2, y: 0, z: -11 },
    });
    oversized.animals = Array.from({ length: 198 }, (_, index) => ({
      ...scenario.animals![0],
      entityId: `animal-${index}`,
    }));
    expect(() => battle(oversized)).toThrow(/200 combined actors/);
  });

  it('freezes a screened horse contact while another faction still observes it move', () => {
    const session = battle();
    const contact = (factionId: string) =>
      session.observe(factionId).animalContacts!.find(({ entityId }) => entityId === 'yard-horse');
    try {
      const initial = session.observe('reed');
      expect(parseFactionObservation(initial)).toEqual(initial);
      expect(initial.ownEntities.map(({ entityId }) => entityId)).toEqual(['reed-yard-observer']);
      expect(contact('reed')?.visibility).toBe('visible');

      while (contact('reed')?.visibility === 'visible' && session.tick < 240)
        session.advanceTicks(1);
      const hidden = contact('reed');
      expect(hidden?.visibility).toBe('last-seen');
      expect(hidden!.observedTick).toBeLessThan(session.tick);
      const hiddenPose = session
        .exportTrace()
        .finalAnimals!.find(({ entityId }) => entityId === 'yard-horse')!;
      session.advanceTicks(20);
      expect(contact('reed')).toEqual(hidden);
      expect(contact('hill')).toMatchObject({ visibility: 'visible', observedTick: session.tick });
      expect(contact('hill')!.positionMeters.x).toBeGreaterThan(hiddenPose.positionMeters.x);

      while (contact('reed')?.visibility === 'last-seen' && session.tick < 420)
        session.advanceTicks(1);
      expect(contact('reed')).toMatchObject({ visibility: 'visible', observedTick: session.tick });
      expect(contact('reed')?.observedTick).toBeGreaterThan(hidden!.observedTick);
      expect(contact('reed')).not.toHaveProperty('fearFraction');
      expect(session.observe('reed').enemyContacts).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('omits a never-observed animal and keeps neutral bodies in human movement clearance', () => {
    const screened = createFreeAnimalScenario();
    screened.animals![0].positionMeters = { x: 0, y: 0, z: 4 };
    const screenedSession = battle(screened);
    try {
      expect(
        screenedSession.observe('reed').animalContacts!.map(({ entityId }) => entityId),
      ).not.toContain('yard-horse');
      expect(screenedSession.observe('hill').animalContacts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ entityId: 'yard-horse', visibility: 'visible' }),
        ]),
      );
    } finally {
      screenedSession.dispose();
    }

    const crossing = createFreeAnimalScenario();
    crossing.animals = [
      {
        entityId: 'stationary-horse',
        profileId: 'horse-v1',
        positionMeters: { x: 0, y: 0, z: -6 },
        facingRadians: 0,
      },
    ];
    const session = battle(crossing);
    try {
      expect(
        session.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: 'walk-through-yard',
          issuerFactionId: 'reed',
          groupId: 'reed-yard-watch',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: 0, z: -3 } },
        }).status,
      ).toBe('accepted');
      const clearance =
        animalProfile('horse-v1').body.clearanceRadiusMeters + CHARACTER_RADIUS_METERS;
      let blockedByOccupancy = false;
      for (let tick = 0; tick < 120; tick += 1) {
        session.advanceTicks(1);
        const observation = session.observe('reed');
        const { x, z } = observation.ownEntities[0].positionMeters;
        expect(Math.hypot(x, z + 6)).toBeGreaterThanOrEqual(clearance - 1e-8);
        blockedByOccupancy ||= observation.ownGroups[0].movement?.reason === 'occupied';
      }
      expect(blockedByOccupancy).toBe(true);
      expect(session.exportTrace().finalAnimals![0].positionMeters).toEqual({ x: 0, y: 0, z: -6 });
    } finally {
      session.dispose();
    }
  });

  it('preserves infantry observations in a zero-animal battle', () => {
    const withAnimals = createFreeAnimalScenario();
    withAnimals.animals = [];
    const inherited = { ...withAnimals, rulesetId: FIRE_RULESET_ID };
    delete inherited.animals;
    const session = battle(withAnimals);
    const control = battle(inherited);
    try {
      session.advanceTicks(450);
      control.advanceTicks(450);
      for (const factionId of withAnimals.factionIds) {
        const { animalContacts, ...humanObservation } = session.observe(factionId);
        expect(animalContacts).toEqual([]);
        expect({ ...humanObservation, rulesetId: FIRE_RULESET_ID }).toEqual(
          control.observe(factionId),
        );
      }
      expect(session.exportTrace().finalAnimals).toEqual([]);
      expect(control.exportTrace()).not.toHaveProperty('finalAnimals');
    } finally {
      session.dispose();
      control.dispose();
    }
  });

  it('replays private animal injuries and behaviour independently of their contacts', () => {
    const scenario = createFreeAnimalScenario('hazard');
    const controlScenario = structuredClone(scenario);
    delete controlScenario.fire!.patches[0].ignitionTick;
    const session = battle(scenario);
    const control = battle(controlScenario);
    try {
      session.advanceTicks(150);
      control.advanceTicks(150);
      const trace = session.exportTrace();
      const horse = trace.finalAnimals!.find(({ entityId }) => entityId === 'yard-horse')!;
      expect(horse.injuryFraction).toBeGreaterThan(0);
      expect(horse.positionMeters).not.toEqual(trace.initialScenario.animals![0].positionMeters);
      expect(
        control.exportTrace().finalAnimals!.find(({ entityId }) => entityId === 'yard-horse'),
      ).toMatchObject({
        activity: 'resting',
        injuryFraction: 0,
        positionMeters: scenario.animals![0].positionMeters,
      });
      expect(parseReplayTrace(trace)).toEqual(trace);

      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
      horse.injuryFraction /= 2;
      expect(() => replayTrace(trace, createRapierSpatialQueries)).toThrow(/deterministic replay/);
      session.advanceTicks(750);
      const recovered = session
        .exportTrace()
        .finalAnimals!.find(({ entityId }) => entityId === 'yard-horse')!;
      expect(recovered.injuryFraction).toBeGreaterThan(horse.injuryFraction);
      expect(recovered.activity).toBe('resting');
    } finally {
      session.dispose();
      control.dispose();
    }
  });

  it.each([1, 2, 4] as const)(
    'matches a paused yard at equal ticks through the %i× Worker',
    (rate) => {
      const scenario = createFreeAnimalScenario();
      const session = battle(scenario);
      const received: { frame?: Extract<WorkerResponse['payload'], { kind: 'frame' }> } = {};
      const worker = new WorkerSession((value) => {
        const { payload } = parseWorkerResponse(value);
        if (payload.kind === 'frame') received.frame = payload;
      }, createRapierSpatialQueries);
      let sequence = 0;
      const send = (payload: WorkerRequestPayload, now = 0) =>
        worker.receive(
          {
            schemaVersion: 1,
            requestId: `animal-clock-${++sequence}`,
            messageKind: 'request',
            payload,
          },
          now,
        );
      try {
        send({ kind: 'initialize', battleId, scenario, playerFactionId: 'reed', initialRate: 0 });
        worker.pulse(150);
        send({ kind: 'observe' }, 150);
        expect(received.frame?.observation).toEqual(session.observe('reed'));

        send({ kind: 'set-rate', rate }, 150);
        for (
          let now = 155;
          (received.frame?.observation.tick ?? 0) < 150 && now < 5_300;
          now += 5
        ) {
          worker.pulse(now);
        }
        session.advanceTicks(150);
        expect(received.frame?.observation).toEqual(session.observe('reed'));
      } finally {
        session.dispose();
        worker.dispose();
      }
    },
  );
});
