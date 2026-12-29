import { beforeAll, expect, it } from 'vitest';
import {
  parseFactionObservation,
  type CommandOrder,
  type GroundPointMeters,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  createMeleeScenario,
  createPerceptionScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createWeaponPickupScenario,
  PICKUP_RESERVE_GROUP_ID,
  PICKUP_RESERVE_ID,
} from '../../packages/simulation/src/weaponPickupScenario.js';

beforeAll(initializeRapier);

function submit(
  battle: BattleSession,
  commandId: string,
  order: CommandOrder,
  factionId = 'reed',
  groupId = 'reed-line',
) {
  return battle.submit(factionId, {
    schemaVersion: 1,
    battleId: battle.battleId,
    issuerFactionId: factionId,
    groupId,
    groupRevision: 1,
    commandId,
    order,
  });
}

function observation(battle: BattleSession) {
  return battle.observe('reed', false, true);
}

function expectExactReplay(battle: BattleSession): void {
  const trace = battle.exportTrace();
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(replay.exportTrace()).toEqual(trace);
    expect(observation(replay)).toEqual(observation(battle));
  } finally {
    replay.dispose();
  }
}

function meleeFixture(): Scenario {
  const fixture = createMeleeScenario();
  const [warrior, target] = fixture.entities;
  warrior.positionMeters = { x: 0, y: 0, z: 0 };
  warrior.facingRadians = 0;
  target.positionMeters = { x: 0.1, y: 0, z: 4 };
  fixture.groups = [
    { groupId: 'reed-line', factionId: 'reed', memberIds: [warrior.entityId] },
    { groupId: 'hill-line', factionId: 'hill', memberIds: [target.entityId] },
  ];
  return fixture;
}

function rangedFixture(target: GroundPointMeters, obstacles: Scenario['obstacles'] = []): Scenario {
  const fixture = createPerceptionScenario();
  const archer = fixture.entities.find(({ entityId }) => entityId === 'reed-archer-1')!;
  const opponent = fixture.entities.find(({ entityId }) => entityId === 'hill-target-1')!;
  archer.positionMeters = { x: 0, y: 0, z: 0 };
  archer.facingRadians = 0;
  opponent.positionMeters = { ...target, y: 0 };
  fixture.entities = [archer, opponent];
  fixture.groups = [
    { groupId: 'reed-line', factionId: 'reed', memberIds: [archer.entityId] },
    { groupId: 'hill-line', factionId: 'hill', memberIds: [opponent.entityId] },
  ];
  fixture.obstacles = obstacles;
  return fixture;
}

it('projects mixed stops and removes a targeted stop by the same stable reference', () => {
  const battle = new BattleSession(
    'mixed-waypoint-order',
    meleeFixture(),
    createRapierSpatialQueries,
  );
  try {
    const target = { kind: 'queue-attack', targetEntityId: 'hill-duelist-1' } as const;
    expect(
      submit(battle, 'ground', { kind: 'queue-waypoint', waypoint: { x: 1, z: 0 } }).status,
    ).toBe('accepted');
    expect(submit(battle, 'first-attack', target).status).toBe('accepted');
    expect(submit(battle, 'second-attack', target).status).toBe('accepted');
    expect(
      submit(battle, 'remove-first', {
        kind: 'remove-waypoint',
        target: { commandId: 'first-attack', index: 0 },
      }).status,
    ).toBe('accepted');
    battle.advanceTicks(1);
    const view = observation(battle);
    expect(parseFactionObservation(view)).toEqual(view);
    expect(view.ownGroups[0]).toMatchObject({
      moveWaypointRefs: [
        { commandId: 'ground', index: 0 },
        { commandId: 'second-attack', index: 0 },
      ],
      attackWaypoints: [
        { ref: { commandId: 'second-attack', index: 0 }, targetEntityId: 'hill-duelist-1' },
      ],
    });
    expect(battle.observe('reed').ownGroups[0]).not.toHaveProperty('attackWaypoints');
    expect(battle.observe('hill', false, true).ownGroups[0]).not.toHaveProperty('attackWaypoints');
    expectExactReplay(battle);

    expect(
      submit(battle, 'remove-ground', {
        kind: 'remove-waypoint',
        target: { commandId: 'ground', index: 0 },
      }).status,
    ).toBe('accepted');
    battle.advanceTicks(1);
    expect(observation(battle).ownGroups[0].moveWaypointRefs).toEqual([
      { commandId: 'second-attack', index: 0 },
    ]);
    expect(
      submit(battle, 'remove-active', {
        kind: 'remove-waypoint',
        target: { commandId: 'second-attack', index: 0 },
      }).status,
    ).toBe('accepted');
    battle.advanceTicks(1);
    expect(observation(battle).ownGroups[0].activeOrder).toEqual({ kind: 'hold' });
  } finally {
    battle.dispose();
  }
});

it('takes a ground leg, approaches the designated melee target and strikes it', () => {
  const fixture = meleeFixture();
  fixture.entities.push({
    ...structuredClone(fixture.entities[1]),
    entityId: 'distractor',
    positionMeters: { x: 1, y: 0, z: 3.9 },
  });
  fixture.groups[1].memberIds.push('distractor');
  const battle = new BattleSession('targeted-melee-waypoint', fixture, createRapierSpatialQueries);
  try {
    expect(
      submit(battle, 'first-stop', { kind: 'queue-waypoint', waypoint: { x: 0.45, z: 1 } }).status,
    ).toBe('accepted');
    expect(
      submit(battle, 'strike', { kind: 'queue-attack', targetEntityId: 'hill-duelist-1' }).status,
    ).toBe('accepted');
    let passedGroundStop = false;
    for (let tick = 0; tick < 210; tick++) {
      battle.advanceTicks(1);
      const { ownEntities, meleeEvents } = observation(battle);
      const position = ownEntities[0].positionMeters;
      passedGroundStop ||= position.x === 0.45 && position.z === 1;
      if (meleeEvents?.some(({ attackerId }) => attackerId === 'reed-duelist-1')) {
        expect(meleeEvents[0]).toMatchObject({
          attackerId: 'reed-duelist-1',
          targetId: 'hill-duelist-1',
        });
        expect(passedGroundStop).toBe(true);
        expectExactReplay(battle);
        return;
      }
    }
    expect(observation(battle)).toMatchObject({
      meleeEvents: [expect.objectContaining({ targetId: 'hill-duelist-1' })],
    });
  } finally {
    battle.dispose();
  }
});

it('starts a new attack after an edited route arrives and continues after the target is defeated', () => {
  const battle = new BattleSession(
    'defeated-target-waypoint',
    meleeFixture(),
    createRapierSpatialQueries,
  );
  try {
    expect(
      submit(battle, 'ground', { kind: 'queue-waypoint', waypoint: { x: 0, z: 1 } }).status,
    ).toBe('accepted');
    expect(
      submit(battle, 'last-stop', { kind: 'queue-waypoint', waypoint: { x: 0, z: 2 } }).status,
    ).toBe('accepted');
    battle.advanceTicks(90);
    expect(observation(battle).ownGroups[0].movement?.status).toBe('arrived');
    expect(
      submit(battle, 'advance-and-strike', {
        kind: 'queue-attack',
        targetEntityId: 'hill-duelist-1',
      }).status,
    ).toBe('accepted');
    expect(
      submit(battle, 'fall-in', { kind: 'queue-waypoint', waypoint: { x: 2, z: 2 } }).status,
    ).toBe('accepted');
    battle.advanceTicks(1);
    expect(observation(battle).ownGroups[0].attackWaypoints).toEqual([
      { ref: { commandId: 'advance-and-strike', index: 0 }, targetEntityId: 'hill-duelist-1' },
    ]);
    battle.advanceTicks(1000);
    expect(observation(battle).enemyContacts[0].meleeState?.phase).toBe('incapacitated');
    expect(observation(battle).ownGroups[0]).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: { x: 2, z: 2 } },
      movement: { status: 'arrived' },
    });
    expectExactReplay(battle);
  } finally {
    battle.dispose();
  }
});

it('aims a real bow at the designated contact over a closer visible target', () => {
  const fixture = rangedFixture({ x: -3, z: 9 });
  fixture.entities.push({
    ...structuredClone(fixture.entities[1]),
    entityId: 'closer',
    positionMeters: { x: 3, y: 0, z: 6 },
  });
  fixture.groups[1].memberIds.push('closer');
  const battle = new BattleSession('targeted-bow-waypoint', fixture, createRapierSpatialQueries);
  try {
    expect(observation(battle).enemyContacts.map(({ entityId }) => entityId)).toEqual([
      'closer',
      'hill-target-1',
    ]);
    expect(
      submit(battle, 'shoot-target', { kind: 'queue-attack', targetEntityId: 'hill-target-1' })
        .status,
    ).toBe('accepted');
    battle.advanceTicks(65);
    const [archer] = observation(battle).ownEntities;
    expect(archer.rangedState?.phase).toBe('drawing');
    expect(Math.sin(archer.facingRadians)).toBeLessThan(-0.15);
    battle.advanceTicks(35);
    expect(observation(battle).rangedEvents).toContainEqual(
      expect.objectContaining({ kind: 'release' }),
    );
    expectExactReplay(battle);
  } finally {
    battle.dispose();
  }
});

it('turns a stationary archer toward the contact spotted by an ally before firing', () => {
  const fixture = rangedFixture({ x: 0, z: 8 });
  fixture.entities[0].facingRadians = Math.PI;
  fixture.entities.push({
    ...structuredClone(fixture.entities[1]),
    factionId: 'reed',
    entityId: 'reed-scout',
    facingRadians: 0,
    positionMeters: { x: 3, y: 0, z: 2 },
  });
  fixture.groups.push({ groupId: 'reed-scouts', factionId: 'reed', memberIds: ['reed-scout'] });
  const battle = new BattleSession('targeted-bow-turn', fixture, createRapierSpatialQueries);
  try {
    expect(observation(battle).enemyContacts[0]).toMatchObject({ visibility: 'visible' });
    expect(
      submit(battle, 'turn-and-fire', { kind: 'queue-attack', targetEntityId: 'hill-target-1' })
        .status,
    ).toBe('accepted');
    battle.advanceTicks(120);
    const view = observation(battle);
    expect(view.ownEntities[0].positionMeters).toEqual({ x: 0, y: 0, z: 0 });
    expect(view.rangedEvents).toContainEqual(expect.objectContaining({ kind: 'release' }));
    expectExactReplay(battle);
  } finally {
    battle.dispose();
  }
});

it('rejects attacks by an unarmed group and resumes its ground route after it loses its last weapon', () => {
  const unarmed = createWeaponPickupScenario('friendly');
  const armed = structuredClone(unarmed);
  delete armed.entities.find(({ entityId }) => entityId === PICKUP_RESERVE_ID)!.equipment!
    .weaponMissing;
  const empty = new BattleSession('unarmed-attack-waypoint', unarmed, createRapierSpatialQueries);
  const battle = new BattleSession('disarmed-attack-waypoint', armed, createRapierSpatialQueries);
  const order = { kind: 'queue-attack', targetEntityId: 'hill-stance-attacker-1' } as const;
  try {
    expect(observation(empty).enemyContacts).toContainEqual(
      expect.objectContaining({ entityId: order.targetEntityId, visibility: 'visible' }),
    );
    expect(submit(empty, 'unarmed-attack', order, 'reed', PICKUP_RESERVE_GROUP_ID)).toMatchObject({
      status: 'rejected',
      reason: 'weapon-unavailable',
    });
    expect(submit(battle, 'armed-attack', order, 'reed', PICKUP_RESERVE_GROUP_ID).status).toBe(
      'accepted',
    );
    const ground = { x: 1, z: 0 };
    expect(
      submit(
        battle,
        'after-disarming',
        { kind: 'queue-waypoint', waypoint: ground },
        'reed',
        PICKUP_RESERVE_GROUP_ID,
      ).status,
    ).toBe('accepted');
    battle.advanceTicks(1);
    const reserve = () =>
      observation(battle).ownGroups.find(({ groupId }) => groupId === PICKUP_RESERVE_GROUP_ID)!;
    expect(reserve().attackWaypoints).toHaveLength(1);
    expect(
      submit(
        battle,
        'drop-last-weapon',
        { kind: 'drop-weapon', entityId: PICKUP_RESERVE_ID },
        'reed',
        PICKUP_RESERVE_GROUP_ID,
      ).status,
    ).toBe('accepted');
    battle.advanceTicks(120);
    expect(reserve()).not.toHaveProperty('attackWaypoints');
    expect(reserve()).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: ground },
      movement: { status: 'arrived' },
    });
    expectExactReplay(battle);
  } finally {
    empty.dispose();
    battle.dispose();
  }
});

it('rejects invalid contacts and resumes a ground stop when a live target disappears behind cover', () => {
  const fixture = rangedFixture({ x: 2, z: 8 }, [
    {
      obstacleId: 'corner',
      heightMeters: 3,
      boundsMeters: { minX: -2, maxX: 0.5, minZ: 3, maxZ: 4 },
    },
  ]);
  const battle = new BattleSession('lost-attack-waypoint', fixture, createRapierSpatialQueries);
  try {
    for (const id of ['reed-archer-1', 'missing']) {
      expect(
        submit(battle, `invalid-${id}`, { kind: 'queue-attack', targetEntityId: id }),
      ).toMatchObject({ status: 'rejected', reason: 'target-unavailable' });
    }
    expect(
      submit(battle, 'attack', { kind: 'queue-attack', targetEntityId: 'hill-target-1' }).status,
    ).toBe('accepted');
    expect(
      submit(battle, 'after-attack', { kind: 'queue-waypoint', waypoint: { x: -1, z: 1 } }).status,
    ).toBe('accepted');
    battle.advanceTicks(6);
    expect(observation(battle).ownGroups[0].attackWaypoints).toHaveLength(1);
    expect(
      submit(
        battle,
        'duck',
        { kind: 'move', destinationMeters: { x: -1, z: 8 } },
        'hill',
        'hill-line',
      ).status,
    ).toBe('accepted');
    battle.advanceTicks(100);
    const view = observation(battle);
    expect(view.enemyContacts[0]).toMatchObject({
      entityId: 'hill-target-1',
      visibility: 'last-seen',
    });
    expect(view.ownGroups[0]).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: { x: -1, z: 1 } },
      movement: { status: 'arrived' },
    });
    expect(view.ownGroups[0]).not.toHaveProperty('attackWaypoints');
    expect(view.ownEntities[0].ammunition?.arrowsRemaining).toBe(3);
    expect(
      submit(battle, 'hidden', { kind: 'queue-attack', targetEntityId: 'hill-target-1' }),
    ).toMatchObject({ status: 'rejected', reason: 'target-unavailable' });
    expectExactReplay(battle);
  } finally {
    battle.dispose();
  }
});
