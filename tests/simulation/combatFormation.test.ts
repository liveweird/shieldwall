import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseCommand,
  parseFactionObservation,
  type CombatFormationPolicy,
  type Command,
  type CommandOrder,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  createPerceptionScenario,
  createShieldwallScenario,
} from '../../packages/simulation/src/demoScenario.js';
import {
  createMountedScenario,
  MOUNTED_GROUP_ID,
  MOUNTED_HORSE_ID,
  MOUNTED_RIDER_ID,
} from '../../packages/simulation/src/mountedScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  distanceSquared,
  segmentsWithinDistance,
} from '../../packages/simulation/src/spatial.js';
import {
  createVoiceYardScenario,
  VOICE_RECEIVER_GROUP_ID,
} from '../../packages/simulation/src/voiceYardScenario.js';

const battleId = 'combat-formation-test';
const groupId = 'reed-wall';
const frontId = 'reed-wall-1';
const rearId = 'reed-wall-2';
const opponentId = 'hill-wall-1';

beforeAll(async () => {
  await initializeRapier();
});

function command(commandId: string, order: CommandOrder, groupRevision = 1): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision,
    order,
  };
}

function preference(policy: CombatFormationPolicy): CommandOrder {
  return { kind: 'set-combat-formation', policy };
}

function asymmetricContact(): Scenario {
  const scenario = createShieldwallScenario();
  scenario.entities = scenario.entities.filter(
    ({ entityId }) => entityId === frontId || entityId === rearId || entityId === opponentId,
  );
  const [front, rear, opponent] = scenario.entities;
  front.positionMeters = { x: 0, y: 0, z: 0.1 };
  rear.positionMeters = { x: 0, y: 0, z: 0.95 };
  rear.equipment!.weaponProfileId = 'norse-sword';
  opponent.positionMeters = { x: 0, y: 0, z: -1 };
  scenario.groups = [
    { groupId, factionId: 'reed', memberIds: [frontId, rearId] },
    { groupId: 'hill-wall', factionId: 'hill', memberIds: [opponentId] },
  ];
  return scenario;
}

function engage(session: BattleSession, policy: CombatFormationPolicy): void {
  expect(session.submit('reed', command('engage', { kind: 'engage' })).status).toBe('accepted');
  expect(session.submit('reed', command('preference', preference(policy))).status).toBe('accepted');
}

describe('combat formation preference', () => {
  it('accepts each policy on its own command channel and retains it on the split and merge recipient', () => {
    const session = new BattleSession(battleId, asymmetricContact(), createRapierSpatialQueries);
    try {
      expect(session.observe('reed').ownGroups[0]).not.toHaveProperty('combatFormation');
      engage(session, 'engage-at-will');
      expect(
        session.submit('reed', command('preserve', preference('preserve-formation'))).status,
      ).toBe('accepted');
      session.advanceTicks(1);
      expect(parseFactionObservation(session.observe('reed')).ownGroups[0]).toMatchObject({
        activeOrder: { kind: 'engage' },
        combatFormation: 'preserve-formation',
        movement: { commandId: 'engage' },
      });
      expect(session.exportTrace().commands.map(({ outcome }) => outcome.status)).toEqual([
        'executed',
        'cancelled',
        'executed',
      ]);

      expect(
        session.submit(
          'reed',
          command('detach', {
            kind: 'split',
            memberIds: [rearId],
            newGroupId: 'detachment-0-rear',
          }),
        ).status,
      ).toBe('accepted');
      session.advanceTicks(1);
      expect(
        session.observe('reed').ownGroups.map(({ combatFormation }) => combatFormation),
      ).toEqual(['preserve-formation', 'preserve-formation']);
      expect(
        session.submit(
          'reed',
          command(
            'merge',
            {
              kind: 'merge',
              sourceGroupId: 'detachment-0-rear',
              sourceGroupRevision: 1,
            },
            2,
          ),
        ).status,
      ).toBe('accepted');
      session.advanceTicks(1);
      expect(session.observe('reed').ownGroups).toMatchObject([
        { memberIds: [frontId, rearId], combatFormation: 'preserve-formation' },
      ]);
      const trace = session.exportTrace();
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

  it('lets the rear warrior bypass its front rank and acquire an ordinary melee attack', () => {
    const scenario = asymmetricContact();
    const fixed = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const dispersed = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const start = scenario.entities[1].positionMeters;
    try {
      engage(fixed, 'preserve-formation');
      engage(dispersed, 'engage-at-will');
      let frontAttackedInPlace = false;
      let rearAttackedOutOfRank = false;
      let [priorFront, priorRear] = dispersed.observe('reed').ownEntities;
      for (let tick = 0; tick < 60 && !rearAttackedOutOfRank; tick += 1) {
        fixed.advanceTicks(1);
        dispersed.advanceTicks(1);
        const [fixedFront, fixedRear] = fixed.observe('reed').ownEntities;
        const [front, rear] = dispersed.observe('reed').ownEntities;
        expect(fixedRear.positionMeters).toEqual(start);
        expect(fixedRear.meleeState?.phase).toBe('ready');
        expect(
          segmentsWithinDistance(
            { from: priorFront.positionMeters, to: front.positionMeters },
            { from: priorRear.positionMeters, to: rear.positionMeters },
            2 * CHARACTER_RADIUS_METERS,
          ),
        ).toBe(false);
        frontAttackedInPlace ||= fixedFront.meleeState?.phase === 'wind-up';
        rearAttackedOutOfRank =
          rear.meleeState?.phase === 'wind-up' &&
          distanceSquared(rear.positionMeters, start) > 0.65 ** 2;
        priorFront = front;
        priorRear = rear;
      }
      expect(frontAttackedInPlace).toBe(true);
      expect(rearAttackedOutOfRank).toBe(true);
    } finally {
      fixed.dispose();
      dispersed.dispose();
    }
  });

  it('sidesteps a friendly body obstructing a spear already in reach and lands the strike', () => {
    const scenario = asymmetricContact();
    const [, rear, opponent] = scenario.entities;
    rear.equipment!.weaponProfileId = 'norse-spear';
    opponent.facingRadians = Math.PI;
    opponent.positionMeters.z = -0.55;
    scenario.groups[0].memberIds = [rearId];
    scenario.groups.push({ groupId: 'reed-front', factionId: 'reed', memberIds: [frontId] });
    const fixed = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const dispersed = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      engage(fixed, 'preserve-formation');
      engage(dispersed, 'engage-at-will');
      fixed.advanceTicks(60);
      dispersed.advanceTicks(60);
      expect(fixed.observe('reed').ownEntities[1].positionMeters).toEqual(rear.positionMeters);
      expect(fixed.observe('hill').ownEntities[0].condition?.wounds).toHaveLength(0);
      expect(Math.abs(dispersed.observe('reed').ownEntities[1].positionMeters.x)).toBeGreaterThan(
        0.35,
      );
      expect(dispersed.observe('hill').ownEntities[0].condition?.wounds.length).toBeGreaterThan(0);
      const trace = dispersed.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      fixed.dispose();
      dispersed.dispose();
    }
  });

  it.each(['a teammate', 'low cover'])(
    'approaches an open nearby opponent when a closer one is screened by %s',
    (blocker) => {
      const scenario = asymmetricContact();
      const [front, rear, opponent] = scenario.entities;
      rear.equipment!.weaponProfileId = 'norse-spear';
      opponent.positionMeters.z = -0.55;
      const open = {
        ...structuredClone(opponent),
        entityId: 'hill-wall-2',
        positionMeters: { x: 1.5, y: 0, z: 0 },
      };
      scenario.entities.push(open);
      scenario.groups[0].memberIds = [rearId];
      scenario.groups.push({ groupId: 'hill-open', factionId: 'hill', memberIds: [open.entityId] });
      scenario.groups.push({ groupId: 'reed-front', factionId: 'reed', memberIds: [frontId] });
      if (blocker === 'low cover') {
        front.positionMeters.x = -1.2;
        scenario.obstacles = [
          {
            obstacleId: 'low-cover',
            heightMeters: 1.35,
            boundsMeters: { minX: -0.3, maxX: 0.3, minZ: -0.1, maxZ: -0.05 },
          },
        ];
      }
      const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      try {
        expect(session.observe('reed').enemyContacts).toHaveLength(2);
        engage(session, 'engage-at-will');
        session.advanceTicks(1);
        expect(session.observe('reed').ownEntities[1].positionMeters.x).toBeGreaterThan(0);
      } finally {
        session.dispose();
      }
    },
  );

  it.each(['hidden', 'distant', 'hold'] as const)('does not pursue when %s', (mode) => {
    const scenario = asymmetricContact();
    if (mode === 'hidden') scenario.contactPolicy = 'hidden';
    if (mode === 'distant') scenario.entities[2].positionMeters.z = -7;
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      engage(session, 'engage-at-will');
      if (mode === 'hold') {
        session.advanceTicks(6);
        expect(session.observe('reed').ownEntities[1].positionMeters).not.toEqual(
          scenario.entities[1].positionMeters,
        );
        expect(session.submit('reed', command('hold', { kind: 'hold' })).status).toBe('accepted');
      }
      const positions = session
        .observe('reed')
        .ownEntities.map(({ positionMeters }) => positionMeters);
      session.advanceTicks(20);
      expect(
        session.observe('reed').ownEntities.map(({ positionMeters }) => positionMeters),
      ).toEqual(positions);
    } finally {
      session.dispose();
    }
  });

  it('does not use a nearby contact hidden behind an opaque screen', () => {
    const scenario = createPerceptionScenario();
    const contact = asymmetricContact();
    scenario.entities = contact.entities.map((entity) => ({
      ...entity,
      condition: { ...entity.condition!, morale: 0.9 },
      leadershipExpertise: 0,
    }));
    scenario.groups = contact.groups;
    scenario.entities[0].positionMeters = { x: 2, y: 0, z: 0.45 };
    scenario.entities[1].positionMeters.z = 0.8;
    scenario.obstacles = [
      {
        obstacleId: 'contact-screen',
        heightMeters: 3,
        boundsMeters: { minX: -4, maxX: 4, minZ: -0.3, maxZ: -0.2 },
      },
    ];
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      engage(session, 'engage-at-will');
      session.advanceTicks(60);
      const observation = session.observe('reed');
      expect(observation.enemyContacts).toEqual([]);
      expect(observation.ownEntities.map(({ positionMeters }) => positionMeters)).toEqual(
        scenario.entities.slice(0, 2).map(({ positionMeters }) => positionMeters),
      );
    } finally {
      session.dispose();
    }
  });

  it('keeps the explicit Engage order and policy when a casualty changes the roster revision', () => {
    const scenario = asymmetricContact();
    scenario.entities[0].condition = {
      stamina: 1,
      wounds: [{ woundId: 'old-wound', region: 'left-leg', kind: 'cut', severity: 0.6 }],
      bloodLossFraction: 0.41999,
      incapacitated: false,
    };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      engage(session, 'engage-at-will');
      session.advanceTicks(1);
      expect(session.observe('reed').ownGroups[0]).toMatchObject({
        memberIds: [rearId],
        revision: 2,
        activeOrder: { kind: 'engage' },
        combatFormation: 'engage-at-will',
      });
    } finally {
      session.dispose();
    }
  });

  it('rechecks transport authority when Mount executes before a pending policy change', () => {
    const session = new BattleSession(
      battleId,
      createMountedScenario(),
      createRapierSpatialQueries,
    );
    const mountedCommand = (id: string, order: CommandOrder) => ({
      ...command(id, order),
      groupId: MOUNTED_GROUP_ID,
    });
    try {
      expect(
        session.submit('reed', mountedCommand('fixed-rank', preference('preserve-formation')))
          .status,
      ).toBe('accepted');
      session.advanceTicks(1);
      expect(
        session.submit(
          'reed',
          mountedCommand('mount', {
            kind: 'mount',
            riderEntityId: MOUNTED_RIDER_ID,
            horseEntityId: MOUNTED_HORSE_ID,
          }),
        ).status,
      ).toBe('accepted');
      expect(
        session.submit('reed', mountedCommand('at-will', preference('engage-at-will'))).status,
      ).toBe('accepted');
      session.advanceTicks(1);
      expect(session.exportTrace().commands.at(-1)?.outcome).toMatchObject({
        status: 'cancelled',
        reason: 'unsupported-order',
      });
      expect(
        session.observe('reed').ownGroups.find(({ groupId }) => groupId === MOUNTED_GROUP_ID)
          ?.combatFormation,
      ).toBe('preserve-formation');
    } finally {
      session.dispose();
    }
  });

  it('rejects invalid policies and prevents remote setup from bypassing voice authority', () => {
    const policy = preference('engage-at-will');
    expect(() =>
      parseCommand({
        ...command('invalid', policy),
        order: { kind: 'set-combat-formation', policy: 'flank' },
      }),
    ).toThrow();
    const session = new BattleSession(
      battleId,
      createVoiceYardScenario(),
      createRapierSpatialQueries,
    );
    try {
      expect(
        session.submit('reed', { ...command('remote', policy), groupId: VOICE_RECEIVER_GROUP_ID }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    } finally {
      session.dispose();
    }
  });
});
