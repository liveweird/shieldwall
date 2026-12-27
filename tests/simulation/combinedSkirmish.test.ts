import { beforeAll, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type CommandOrder,
} from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import {
  createDraftScenario,
  DRAFT_DRIVER_ID,
  DRAFT_GROUP_ID,
  DRAFT_HORSE_ID,
  DRAFT_VEHICLE_ID,
} from '../../packages/simulation/src/draftScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { COMBINED_SKIRMISH_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createWarDogScenario,
  WAR_DOG_GROUP_ID,
  WAR_DOG_HANDLER_ID,
  WAR_DOG_ID,
} from '../../packages/simulation/src/warDogScenario.js';

const BATTLE_ID = 'combined-associations';
const RIDER_ID = 'reed-rider';
const DOG_ID = 'reed-dog';
const MOUNT = {
  kind: 'mount',
  riderEntityId: RIDER_ID,
  horseEntityId: DRAFT_HORSE_ID,
} as const;
const HARNESS = {
  kind: 'harness',
  driverEntityId: DRAFT_DRIVER_ID,
  horseEntityId: DRAFT_HORSE_ID,
  vehicleId: DRAFT_VEHICLE_ID,
} as const;
const RELEASE = {
  kind: 'war-dog',
  handlerEntityId: RIDER_ID,
  dogEntityId: DOG_ID,
  action: 'release',
} as const;

beforeAll(initializeRapier);

function fixture() {
  const scenario = createDraftScenario();
  scenario.rulesetId = COMBINED_SKIRMISH_RULESET_ID;
  scenario.entities.push({
    ...scenario.entities[0],
    entityId: RIDER_ID,
    capabilities: ['group-movement', 'mount-horse', 'handle-war-dog'],
    positionMeters: { x: -1.9, y: 0, z: 9 },
    facingRadians: Math.PI / 2,
  });
  scenario.groups.push({ factionId: 'reed', groupId: RIDER_ID, memberIds: [RIDER_ID] });
  scenario.animals!.push({
    entityId: DOG_ID,
    profileId: 'dog-v1',
    positionMeters: { x: -3.4, y: 0, z: 9 },
    facingRadians: Math.PI / 2,
  });
  scenario.dogHandlers = [{ handlerEntityId: RIDER_ID, dogEntityId: DOG_ID }];
  return scenario;
}

function submit(session: BattleSession, order: CommandOrder, groupId: string, commandId: string) {
  return session.submit('reed', {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    issuerFactionId: 'reed',
    commandId,
    groupId,
    groupRevision: 1,
    order,
  });
}

it('requires all combined scenario, observation, and diagnostic collections', () => {
  const scenario = fixture();
  for (const field of ['animals', 'vehicles', 'dogHandlers'] as const) {
    expect(() => parseScenario({ ...scenario, [field]: undefined })).toThrow();
  }
  const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
  try {
    const observation = parseFactionObservation(session.observe('reed'));
    const trace = parseReplayTrace(session.exportTrace());
    for (const field of ['animalContacts', 'mounts', 'vehicleContacts', 'harnesses', 'warDogs']) {
      expect(() => parseFactionObservation({ ...observation, [field]: undefined })).toThrow();
    }
    for (const field of [
      'finalAnimals',
      'finalMounts',
      'finalVehicles',
      'finalHarnesses',
      'finalWarDogs',
    ]) {
      expect(() => parseReplayTrace({ ...trace, [field]: undefined })).toThrow();
    }
    expect(observation.warDogs).toMatchObject([{ dogEntityId: DOG_ID, canCommand: true }]);
    expect(session.observe('hill').warDogs).toEqual([]);
  } finally {
    session.dispose();
  }
});

it.each(['mount', 'harness'] as const)(
  'honors the first scheduled %s reservation for a shared horse while the dog still takes orders',
  (first) => {
    const run = (rate: 1 | 2 | 4) => {
      const session = new BattleSession(BATTLE_ID, fixture(), createRapierSpatialQueries);
      const clock = new FixedTickScheduler(0, 0);
      try {
        const orders = [
          { order: MOUNT, groupId: RIDER_ID },
          { order: HARNESS, groupId: DRAFT_GROUP_ID },
        ];
        if (first === 'harness') orders.reverse();
        for (const { order, groupId } of orders) {
          expect(submit(session, order, groupId, order.kind).status).toBe('accepted');
        }
        expect(submit(session, RELEASE, RIDER_ID, 'release').status).toBe('accepted');
        session.advanceTicks(clock.pulse(150).steps);
        expect(session.tick).toBe(0);
        clock.setRate(rate, 150);
        for (let now = 155; session.tick < 75; now += 5) {
          session.advanceTicks(clock.pulse(now).steps);
        }
        return session.exportTrace();
      } finally {
        session.dispose();
      }
    };
    const trace = run(1);
    expect(trace.commands.map(({ outcome }) => outcome.status)).toEqual([
      'executed',
      'cancelled',
      'executed',
    ]);
    expect(trace.finalMounts).toHaveLength(first === 'mount' ? 1 : 0);
    expect(trace.finalHarnesses).toHaveLength(first === 'harness' ? 1 : 0);
    expect(trace.finalWarDogs).toMatchObject([{ dogEntityId: DOG_ID, mode: 'released' }]);
    expect(run(2)).toEqual(trace);
    expect(run(4)).toEqual(trace);
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
  },
);

it('resolves a dog bite while a separate rider and loaded draft team stay attached', () => {
  const scenario = fixture();
  const dogDrill = createWarDogScenario();
  const rider = scenario.entities.find(({ entityId }) => entityId === RIDER_ID)!;
  rider.facingRadians = (3 * Math.PI) / 2;
  rider.capabilities = ['group-movement', 'mount-horse'];
  const [handler, opponent] = dogDrill.entities;
  handler.positionMeters.x += 10;
  opponent.positionMeters.x += 10;
  scenario.entities[1] = opponent;
  scenario.entities.push(handler);
  scenario.groups.push(dogDrill.groups[0]);
  const [dog] = dogDrill.animals!;
  dog.positionMeters.x += 10;
  scenario.animals![1] = dog;
  scenario.animals!.push({
    entityId: 'separate-mount',
    profileId: 'horse-v1',
    positionMeters: { x: -4.1, y: 0, z: 9 },
    facingRadians: 0,
  });
  scenario.dogHandlers = dogDrill.dogHandlers;
  const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
  try {
    expect(
      submit(session, { ...MOUNT, horseEntityId: 'separate-mount' }, RIDER_ID, 'mount').status,
    ).toBe('accepted');
    expect(submit(session, HARNESS, DRAFT_GROUP_ID, 'harness').status).toBe('accepted');
    expect(
      submit(
        session,
        {
          ...RELEASE,
          handlerEntityId: WAR_DOG_HANDLER_ID,
          dogEntityId: WAR_DOG_ID,
        },
        WAR_DOG_GROUP_ID,
        'release',
      ).status,
    ).toBe('accepted');
    session.advanceTicks(100);
    const reed = session.observe('reed');
    expect(reed.mounts).toMatchObject([{ phase: 'mounted', horseEntityId: 'separate-mount' }]);
    expect(reed.harnesses).toMatchObject([{ phase: 'harnessed', vehicleId: DRAFT_VEHICLE_ID }]);
    expect(reed.meleeEvents).toContainEqual(
      expect.objectContaining({
        attackerId: WAR_DOG_ID,
        targetId: opponent.entityId,
        result: 'hit',
      }),
    );
    expect(session.observe('hill').ownEntities[0].condition?.wounds).toHaveLength(1);
  } finally {
    session.dispose();
  }
});
