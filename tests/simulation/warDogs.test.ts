import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseCommand,
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type CommandOrder,
  type Scenario,
  type WarDogOrder,
} from '../../packages/contracts/src/index.js';
import { createFreeAnimalScenario } from '../../packages/simulation/src/animalScenario.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createWarDogScenario,
  WAR_DOG_GROUP_ID,
  WAR_DOG_HANDLER_ID,
  WAR_DOG_ID,
  WAR_DOG_OPPONENT_GROUP_ID,
  WAR_DOG_OPPONENT_ID,
} from '../../packages/simulation/src/warDogScenario.js';

const BATTLE_ID = 'war-dogs-test';
const RELEASE: WarDogOrder = {
  kind: 'war-dog',
  action: 'release',
  handlerEntityId: WAR_DOG_HANDLER_ID,
  dogEntityId: WAR_DOG_ID,
};

beforeAll(initializeRapier);

function battle(scenario = createWarDogScenario()) {
  return new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
}

function command(
  order: CommandOrder,
  commandId: string,
  groupId = WAR_DOG_GROUP_ID,
  factionId = 'reed',
) {
  return {
    schemaVersion: 1 as const,
    battleId: BATTLE_ID,
    issuerFactionId: factionId,
    commandId,
    groupId,
    groupRevision: 1,
    order,
  };
}

function dog(session: BattleSession) {
  return session.observe('reed').animalContacts!.find(({ entityId }) => entityId === WAR_DOG_ID)!;
}

function dogStatus(session: BattleSession) {
  return session.observe('reed').warDogs![0];
}

function opponentWounds(session: BattleSession) {
  return session
    .observe('hill')
    .ownEntities.find(({ entityId }) => entityId === WAR_DOG_OPPONENT_ID)!.condition!.wounds;
}

function until(session: BattleSession, condition: () => boolean, maxTicks = 230) {
  for (let tick = 0; tick < maxTicks && !condition(); tick++) session.advanceTicks(1);
  expect(condition()).toBe(true);
}

function addReserve(scenario: Scenario) {
  scenario.entities.push({
    ...structuredClone(scenario.entities[0]),
    entityId: 'reed-dog-reserve-1',
    positionMeters: { x: -7, y: 0, z: 8 },
    capabilities: ['group-movement'],
  });
  scenario.groups.push({
    groupId: 'reed-dog-reserve',
    factionId: 'reed',
    memberIds: ['reed-dog-reserve-1'],
    initialOrder: { kind: 'hold' },
  });
}

describe('S27 war dog commands and combat', () => {
  it('validates authored pairs, the order shape, and the receiving group and faction', () => {
    const scenario = createWarDogScenario();
    expect(() => parseScenario({ ...scenario, dogHandlers: undefined })).toThrow();
    expect(() => parseScenario({ ...scenario, rulesetId: 'm5-free-animals-v1' })).toThrow();
    expect(() =>
      parseCommand({
        ...command(RELEASE, 'bad-aim'),
        order: { ...RELEASE, targetEntityId: WAR_DOG_OPPONENT_ID },
      }),
    ).toThrow();
    const noCapability = structuredClone(scenario);
    noCapability.entities[0].capabilities = ['group-movement'];
    expect(() => battle(noCapability)).toThrow();
    const duplicates = structuredClone(scenario);
    duplicates.dogHandlers!.push(duplicates.dogHandlers![0]);
    expect(() => battle(duplicates)).toThrow();
    const horse = structuredClone(scenario);
    horse.animals![0].profileId = 'horse-v1';
    expect(() => battle(horse)).toThrow();
    const oldWithHandler = createFreeAnimalScenario();
    oldWithHandler.entities[0].capabilities.push('handle-war-dog');
    expect(() => battle(oldWithHandler)).toThrow();

    addReserve(scenario);
    const session = battle(scenario);
    const old = battle(createFreeAnimalScenario());
    const remoteScenario = createWarDogScenario();
    remoteScenario.animals![0].positionMeters.z = -13;
    const remote = battle(remoteScenario);
    try {
      expect(
        session.submit('reed', command(RELEASE, 'wrong-group', 'reed-dog-reserve')).status,
      ).toBe('rejected');
      expect(
        session.submit('hill', command(RELEASE, 'enemy-handler', WAR_DOG_OPPONENT_GROUP_ID, 'hill'))
          .status,
      ).toBe('rejected');
      expect(
        session.submit('reed', command({ ...RELEASE, dogEntityId: 'untrained-dog' }, 'wrong-dog')),
      ).toMatchObject({
        status: 'rejected',
        reason: 'war-dog-unavailable',
      });
      expect(old.submit('reed', command(RELEASE, 'old-rules', 'reed-yard-watch'))).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(dogStatus(remote).canCommand).toBe(false);
      expect(remote.submit('reed', command(RELEASE, 'out-of-range'))).toMatchObject({
        status: 'rejected',
        reason: 'war-dog-unavailable',
      });
    } finally {
      session.dispose();
      old.dispose();
      remote.dispose();
    }
  });

  it('holds and follows independently of a concurrent group move', () => {
    const session = battle();
    try {
      const start = dog(session).positionMeters;
      const hold = command({ ...RELEASE, action: 'hold' }, 'hold-dog');
      const move = command({ kind: 'move', destinationMeters: { x: 4, z: 5 } }, 'move-handler');
      const accepted = session.submit('reed', hold);
      expect(accepted.status).toBe('accepted');
      expect(session.submit('reed', hold)).toEqual(accepted);
      expect(session.submit('reed', move).status).toBe('accepted');
      const applied = session.advanceTicks(1);
      expect(applied).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ commandId: 'hold-dog', status: 'executed' }),
          expect.objectContaining({ commandId: 'move-handler', status: 'executed' }),
        ]),
      );
      session.advanceTicks(85);
      expect(dogStatus(session).mode).toBe('holding');
      expect(dog(session).positionMeters).toEqual(start);
      expect(session.observe('reed').ownEntities[0].positionMeters.x).toBeGreaterThan(1);
      expect(
        session.submit('reed', command({ ...RELEASE, action: 'follow' }, 'follow-handler')).status,
      ).toBe('accepted');
      until(session, () => dog(session).positionMeters.x > 0.8);
      expect(dogStatus(session).mode).toBe('following');
    } finally {
      session.dispose();
    }
  });

  it('reevaluates the group revision when the handler regroups before an order executes', () => {
    const scenario = createWarDogScenario();
    addReserve(scenario);
    scenario.groups[0].memberIds.push(...scenario.groups.pop()!.memberIds);
    const session = battle(scenario);
    try {
      const newGroupId = `${session.observe('reed').groupCreationPrefix}handler`;
      const split = command(
        { kind: 'split', newGroupId, memberIds: [WAR_DOG_HANDLER_ID] },
        'split-handler',
      );
      expect(session.submit('reed', split).status).toBe('accepted');
      expect(session.submit('reed', command(RELEASE, 'stale-release')).status).toBe('accepted');
      expect(session.advanceTicks(1)).toEqual([
        expect.objectContaining({ commandId: 'split-handler', status: 'executed' }),
        expect.objectContaining({
          commandId: 'stale-release',
          status: 'cancelled',
          reason: 'stale-group',
        }),
      ]);
      expect(dogStatus(session).mode).toBe('following');
      expect(
        session.submit('reed', command(RELEASE, 'release-with-current-group', newGroupId)).status,
      ).toBe('accepted');
      session.advanceTicks(1);
      expect(dogStatus(session).mode).toBe('released');
    } finally {
      session.dispose();
    }
  });

  it('recalls a committed attack before impact, then releases again for shared wound resolution', () => {
    const session = battle();
    try {
      expect(session.submit('reed', command(RELEASE, 'first-release')).status).toBe('accepted');
      until(session, () => dog(session).activity === 'attacking');
      expect(
        session.submit('reed', command({ ...RELEASE, action: 'recall' }, 'recall')).status,
      ).toBe('accepted');
      session.advanceTicks(1);
      expect(dogStatus(session).mode).toBe('recalling');
      until(session, () => dogStatus(session).mode === 'following');
      expect(opponentWounds(session)).toEqual([]);
      expect(session.submit('reed', command(RELEASE, 'second-release')).status).toBe('accepted');
      until(session, () => opponentWounds(session).some(({ kind }) => kind === 'puncture'));
      expect(session.observe('reed').meleeEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            attackerId: WAR_DOG_ID,
            targetId: WAR_DOG_OPPONENT_ID,
            result: 'hit',
          }),
        ]),
      );
      expect(parseFactionObservation(session.observe('hill')).warDogs).toEqual([]);
      expect(dog(session)).not.toHaveProperty('ownHorseCondition');
      const trace = parseReplayTrace(session.exportTrace());
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      session.dispose();
    }
  });

  it('keeps hidden warriors out of pursuit and keeps dog sight out of faction intelligence', () => {
    const sheltered = battle(createWarDogScenario('screened'));
    const outOfHumanView = createWarDogScenario();
    outOfHumanView.entities[0].facingRadians = 0;
    const dogOnly = battle(outOfHumanView);
    try {
      const start = dog(sheltered).positionMeters;
      expect(sheltered.submit('reed', command(RELEASE, 'release-behind-screen')).status).toBe(
        'accepted',
      );
      sheltered.advanceTicks(145);
      expect(dog(sheltered).positionMeters).toEqual(start);
      expect(sheltered.exportTrace().finalWarDogs?.[0]).not.toHaveProperty('targetEntityId');
      expect(sheltered.observe('reed').enemyContacts).toEqual([]);
      expect(sheltered.observe('hill').animalContacts).toEqual([]);

      expect(dogOnly.submit('reed', command(RELEASE, 'release-dog-only')).status).toBe('accepted');
      until(dogOnly, () => opponentWounds(dogOnly).length > 0);
      expect(dogOnly.observe('reed').enemyContacts).toEqual([]);
      expect(dogOnly.observe('reed').meleeEvents).toEqual([]);
    } finally {
      sheltered.dispose();
      dogOnly.dispose();
    }
  });

  it('breaks pursuit on handler loss while the dog remains a separate living actor', () => {
    const scenario = createWarDogScenario();
    addReserve(scenario);
    const handler = scenario.entities[0];
    handler.condition!.bloodLossFraction = 0.41974;
    handler.condition!.wounds = [
      { woundId: 'old-wound', kind: 'puncture', region: 'left-arm', severity: 0.1 },
    ];
    const session = battle(scenario);
    try {
      expect(session.submit('reed', command(RELEASE, 'release-before-loss')).status).toBe(
        'accepted',
      );
      session.advanceTicks(1);
      expect(dogStatus(session).mode).toBe('released');
      until(
        session,
        () =>
          session
            .observe('reed')
            .ownEntities.find(({ entityId }) => entityId === WAR_DOG_HANDLER_ID)?.condition
            ?.incapacitated === true,
      );
      expect(dogStatus(session)).toMatchObject({
        mode: 'separated',
        canCommand: false,
        injuryFraction: 0,
      });
      expect(session.exportTrace().finalWarDogs?.[0]).not.toHaveProperty('targetEntityId');
      session.advanceTicks(90);
      expect(opponentWounds(session)).toEqual([]);
      expect(dog(session).activity).not.toBe('incapacitated');
    } finally {
      session.dispose();
    }
  });

  it('refuses release when the handler is routing', () => {
    const scenario = createWarDogScenario();
    addReserve(scenario);
    scenario.entities[0].condition!.morale = 0.1;
    const session = battle(scenario);
    try {
      session.advanceTicks(1);
      expect(
        session.observe('reed').ownEntities.find(({ entityId }) => entityId === WAR_DOG_HANDLER_ID)
          ?.moraleState?.status,
      ).toBe('routing');
      expect(dogStatus(session)).toMatchObject({ mode: 'separated', canCommand: false });
      expect(session.submit('reed', command(RELEASE, 'release-while-routing')).status).toBe(
        'rejected',
      );
      session.advanceTicks(90);
      expect(opponentWounds(session)).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('takes separate damage and disengages when the opponent counters the dog in melee', () => {
    const scenario = createWarDogScenario();
    scenario.groups[1].initialOrder = { kind: 'engage' };
    const session = battle(scenario);
    try {
      expect(session.submit('reed', command(RELEASE, 'release-against-spear')).status).toBe(
        'accepted',
      );
      until(session, () => dogStatus(session).injuryFraction > 0);
      until(session, () => ['fleeing', 'incapacitated'].includes(dog(session).activity), 10);
      expect(dogStatus(session).canCommand).toBe(false);
      expect(session.observe('hill').meleeEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            attackerId: WAR_DOG_OPPONENT_ID,
            targetId: WAR_DOG_ID,
            result: 'hit',
          }),
        ]),
      );
    } finally {
      session.dispose();
    }
  });

  it('matches ordered motion and combat at equal battle ticks after a pause', () => {
    const run = (rate: 1 | 2 | 4) => {
      const session = battle();
      const clock = new FixedTickScheduler(0, 0);
      try {
        expect(session.submit('reed', command(RELEASE, 'release')).status).toBe('accepted');
        session.advanceTicks(clock.pulse(150).steps);
        expect(session.tick).toBe(0);
        clock.setRate(rate, 150);
        for (let now = 155; session.tick < 270; now += 5) {
          const { steps } = clock.pulse(now);
          if (steps === 0) continue;
          session.advanceTicks(steps);
          if (session.tick === 150) {
            session.submit('reed', command({ ...RELEASE, action: 'recall' }, 'recall'));
          }
        }
        return session.exportTrace();
      } finally {
        session.dispose();
      }
    };
    const normal = run(1);
    expect(normal.commands.map(({ outcome }) => outcome.status)).toEqual(['executed', 'executed']);
    expect(run(2)).toEqual(normal);
    expect(run(4)).toEqual(normal);
  });
});
