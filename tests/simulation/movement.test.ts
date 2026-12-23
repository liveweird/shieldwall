import { describe, expect, it } from 'vitest';

import {
  ContractError,
  parseFactionObservation,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  createDemoScenario,
  createTacticalScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { GROUP_SPEED_METERS_PER_SECOND } from '../../packages/simulation/src/movement.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  BattleSession,
  LEGACY_SESSION_BUILD,
  MOVEMENT_SESSION_BUILD,
} from '../../packages/simulation/src/session.js';

function movementScenario(withObstacle = false): Scenario {
  return {
    schemaVersion: 1,
    scenarioId: 'movement-test',
    rulesetId: 'm1-flat-movement-v1',
    seed: 9,
    tickHz: 30,
    arenaBoundsMeters: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
    factionIds: ['blue', 'red'],
    entities: [
      {
        entityId: 'blue-1',
        factionId: 'blue',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: { x: -3, y: 0, z: 0 },
        facingRadians: 0,
      },
      {
        entityId: 'red-1',
        factionId: 'red',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: { x: 3, y: 0, z: 4 },
        facingRadians: Math.PI,
      },
    ],
    groups: [
      { groupId: 'blue-group', factionId: 'blue', memberIds: ['blue-1'] },
      { groupId: 'red-group', factionId: 'red', memberIds: ['red-1'] },
    ],
    contactPolicy: 'all-visible-sandbox',
    obstacles: withObstacle
      ? [
          {
            obstacleId: 'wall',
            boundsMeters: { minX: -0.5, maxX: 0.5, minZ: -1, maxZ: 1 },
            heightMeters: 1,
          },
        ]
      : [],
  };
}

function move(
  battleId: string,
  commandId: string,
  factionId: string,
  groupId: string,
  x: number,
  z: number,
) {
  return {
    schemaVersion: 1 as const,
    battleId,
    commandId,
    issuerFactionId: factionId,
    groupId,
    groupRevision: 1,
    order: { kind: 'move' as const, destinationMeters: { x, z } },
  };
}

describe('deterministic flat-arena movement', () => {
  it.each([1, 2, 4] as const)(
    'produces identical tactical positions at equal ticks when running at %i×',
    (rate) => {
      const scenario = createTacticalScenario();
      const direct = new BattleSession('rate-battle', scenario);
      const scheduled = new BattleSession('rate-battle', scenario);
      const first = move('rate-battle', 'advance', 'reed', 'reed-reserve', -5, 20);
      const replacement = move('rate-battle', 'turn', 'reed', 'reed-reserve', -3, 18);

      direct.submit('reed', first);
      direct.advanceTicks(20);
      direct.submit('reed', replacement);
      direct.advanceTicks(100);

      const clock = new FixedTickScheduler(0, rate);
      scheduled.submit('reed', first);
      let wallMs = 0;
      while (scheduled.tick < 120) {
        wallMs += 5;
        const { steps } = clock.pulse(wallMs);
        if (steps === 0) continue;
        scheduled.advanceTicks(steps);
        if (scheduled.tick === 20) scheduled.submit('reed', replacement);
      }
      expect(scheduled.observe('reed')).toEqual(direct.observe('reed'));
      expect(scheduled.exportTrace()).toEqual(direct.exportTrace());
    },
  );

  it('rejects initial formations that lack the clearance used by the static route planner', () => {
    const nearWall = movementScenario(true);
    nearWall.entities[0].positionMeters.x = 0.84;
    expect(() => new BattleSession('near-wall', nearWall)).toThrow(ContractError);

    const spanningWall = movementScenario(true);
    spanningWall.entities[0].positionMeters.x = -1.5;
    spanningWall.entities.push({
      ...structuredClone(spanningWall.entities[0]),
      entityId: 'blue-2',
      positionMeters: { x: 1.5, y: 0, z: 0 },
    });
    spanningWall.groups[0].memberIds.push('blue-2');
    expect(() => new BattleSession('spanning-wall', spanningWall)).toThrow(ContractError);

    const enormous = movementScenario();
    enormous.arenaBoundsMeters.maxX = Number.MAX_VALUE;
    expect(() => new BattleSession('enormous', enormous)).toThrow(ContractError);
  });

  it('moves 200 independently grouped agents through disjoint clear lanes', () => {
    const entities: Scenario['entities'] = [];
    const groups: Scenario['groups'] = [];
    for (const faction of ['blue', 'red'] as const) {
      for (let index = 0; index < 100; index += 1) {
        const entityId = `${faction}-${index}`;
        entities.push({
          entityId,
          factionId: faction,
          speciesId: 'human',
          capabilities: ['group-movement'],
          positionMeters: {
            x: faction === 'blue' ? -20 : 20,
            y: 0,
            z: -37.125 + index * 0.75,
          },
          facingRadians: faction === 'blue' ? Math.PI / 2 : (Math.PI * 3) / 2,
        });
        groups.push({ groupId: `${entityId}-group`, factionId: faction, memberIds: [entityId] });
      }
    }
    const scenario: Scenario = {
      schemaVersion: 1,
      scenarioId: 'population-smoke',
      rulesetId: 'm1-flat-movement-v1',
      seed: 200,
      tickHz: 30,
      arenaBoundsMeters: { minX: -30, maxX: 30, minZ: -40, maxZ: 40 },
      factionIds: ['blue', 'red'],
      entities,
      groups,
      contactPolicy: 'hidden',
      obstacles: [],
    };
    const session = new BattleSession('population-battle', scenario);
    for (const group of groups) {
      const faction = group.factionId;
      session.submit(
        faction,
        move(
          'population-battle',
          `move-${group.groupId}`,
          faction,
          group.groupId,
          faction === 'blue' ? -17 : 17,
          entities.find((entity) => entity.entityId === group.memberIds[0])!.positionMeters.z,
        ),
      );
    }
    session.advanceTicks(60);
    const finalEntities = [
      ...session.observe('blue').ownEntities,
      ...session.observe('red').ownEntities,
    ];
    expect(
      session.observe('blue').ownGroups.every((group) => group.movement?.status === 'arrived'),
    ).toBe(true);
    expect(
      session.observe('red').ownGroups.every((group) => group.movement?.status === 'arrived'),
    ).toBe(true);
    for (let left = 0; left < finalEntities.length; left += 1) {
      for (let right = left + 1; right < finalEntities.length; right += 1) {
        expect(
          Math.hypot(
            finalEntities[left].positionMeters.x - finalEntities[right].positionMeters.x,
            finalEntities[left].positionMeters.z - finalEntities[right].positionMeters.z,
          ),
        ).toBeGreaterThanOrEqual(0.64);
      }
    }
  });

  it('moves at the fixed speed, preserves formation offsets, and replays identically', () => {
    const scenario = createTacticalScenario();
    const first = new BattleSession('tactical-battle', scenario);
    const second = new BattleSession('tactical-battle', scenario);
    const command = move('tactical-battle', 'advance', 'reed', 'reed-reserve', 12, 14);
    first.submit('reed', command);
    second.submit('reed', command);
    const before = first
      .observe('reed')
      .ownEntities.filter((entity) => entity.entityId.startsWith('reed-'));
    first.advanceTicks(20);
    second.advanceTicks(20);
    expect(first.observe('reed')).toEqual(second.observe('reed'));

    const after = first
      .observe('reed')
      .ownEntities.filter((entity) => entity.entityId.startsWith('reed-'));
    const reserveBefore = before.slice(8);
    const reserveAfter = after.slice(8);
    const displacement = Math.hypot(
      reserveAfter[0].positionMeters.x - reserveBefore[0].positionMeters.x,
      reserveAfter[0].positionMeters.z - reserveBefore[0].positionMeters.z,
    );
    expect(displacement).toBeLessThanOrEqual((GROUP_SPEED_METERS_PER_SECOND * 20) / 30 + 1e-9);
    expect(
      reserveAfter.map((entity) => entity.positionMeters.x - reserveAfter[0].positionMeters.x),
    ).toEqual(
      reserveBefore.map((entity) => entity.positionMeters.x - reserveBefore[0].positionMeters.x),
    );
    expect(first.exportTrace().build).toBe(MOVEMENT_SESSION_BUILD);
    expect(replayTrace(first.exportTrace()).observe('reed')).toEqual(first.observe('reed'));
  });

  it('rejects a movement replay with a tampered final position', () => {
    const session = new BattleSession('tamper-battle', movementScenario());
    session.submit('blue', move('tamper-battle', 'advance', 'blue', 'blue-group', 2, 0));
    session.advanceTicks(10);
    const trace = session.exportTrace() as ReturnType<BattleSession['exportTrace']> & {
      finalObservations: ReturnType<BattleSession['observe']>[];
    };
    trace.finalObservations[0].ownEntities[0].positionMeters.x += 1;
    expect(() => replayTrace(trace)).toThrow(ContractError);
  });

  it('routes rigidly around a static blocker and arrives at the true destination', () => {
    const session = new BattleSession('route-battle', movementScenario(true));
    session.submit('blue', move('route-battle', 'route', 'blue', 'blue-group', 3, 0));
    let maximumAbsZ = 0;
    for (let tick = 0; tick < 180; tick += 1) {
      session.advanceTicks(1);
      const position = session.observe('blue').ownEntities[0].positionMeters;
      maximumAbsZ = Math.max(maximumAbsZ, Math.abs(position.z));
      expect(
        position.x > -0.82 && position.x < 0.82 && position.z > -1.32 && position.z < 1.32,
      ).toBe(false);
    }
    const observation = session.observe('blue');
    expect(maximumAbsZ).toBeGreaterThanOrEqual(1.36);
    expect(observation.ownEntities[0].positionMeters).toEqual({ x: 3, y: 0, z: 0 });
    expect(observation.ownGroups[0].movement).toMatchObject({
      status: 'arrived',
      commandId: 'route',
    });
  });

  it('waits for occupied space, then recovers when the blocker clears', () => {
    const scenario = movementScenario();
    scenario.entities[1].positionMeters = { x: 0, y: 0, z: 0 };
    const session = new BattleSession('crossing-battle', scenario);
    session.submit('blue', move('crossing-battle', 'cross', 'blue', 'blue-group', 3, 0));
    session.advanceTicks(45);
    expect(session.observe('blue').ownGroups[0].movement).toMatchObject({
      status: 'blocked',
      reason: 'occupied',
    });
    const blockedX = session.observe('blue').ownEntities[0].positionMeters.x;

    session.submit('red', move('crossing-battle', 'clear', 'red', 'red-group', 0, 4));
    session.advanceTicks(140);
    expect(session.observe('blue').ownEntities[0].positionMeters.x).toBeGreaterThan(blockedX);
    expect(session.observe('blue').ownGroups[0].movement?.status).toBe('arrived');
  });

  it('stops on a hold execution tick and a rejected replacement does not stop movement', () => {
    const session = new BattleSession('orders-battle', movementScenario());
    session.submit('blue', move('orders-battle', 'move', 'blue', 'blue-group', 2, 0));
    session.advanceTicks(5);
    const beforeRejected = session.observe('blue').ownEntities[0].positionMeters.x;
    expect(
      session.submit('blue', move('orders-battle', 'invalid', 'blue', 'blue-group', 20, 0)),
    ).toMatchObject({ status: 'rejected', reason: 'outside-arena' });
    session.advanceTicks(1);
    expect(session.observe('blue').ownEntities[0].positionMeters.x).toBeGreaterThan(beforeRejected);

    session.submit('blue', {
      ...move('orders-battle', 'hold', 'blue', 'blue-group', 0, 0),
      order: { kind: 'hold' as const },
    });
    const beforeHold = session.observe('blue').ownEntities[0].positionMeters;
    session.advanceTicks(1);
    expect(session.observe('blue').ownEntities[0].positionMeters).toEqual(beforeHold);
    expect(session.observe('blue').ownGroups[0].movement).toMatchObject({
      status: 'holding',
      commandId: 'hold',
    });
  });

  it('normalizes westward facing and rejects initial disks crossing the arena edge', () => {
    const session = new BattleSession('west-battle', movementScenario());
    session.submit('blue', move('west-battle', 'west', 'blue', 'blue-group', -6, 0));
    session.advanceTicks(2);
    const observation = session.observe('blue');
    expect(observation.ownEntities[0].facingRadians).toBeCloseTo((Math.PI * 3) / 2);
    expect(parseFactionObservation(observation)).toEqual(observation);

    const edgeScenario = movementScenario();
    edgeScenario.entities[0].positionMeters.x = -9.8;
    expect(() => new BattleSession('edge-battle', edgeScenario)).toThrow(ContractError);
  });

  it('keeps the legacy scenario intent-only and its trace metadata unchanged', () => {
    const session = new BattleSession('legacy-battle', createDemoScenario());
    session.submit('reed', move('legacy-battle', 'legacy', 'reed', 'reed-reserve', 12, 14));
    session.advanceTicks(30);
    const observation = session.observe('reed');
    expect(observation.ownEntities[8].positionMeters).toEqual({ x: -8, y: 0, z: 14 });
    expect(observation.ownGroups[1]).not.toHaveProperty('movement');
    expect(observation).not.toHaveProperty('arenaBoundsMeters');
    expect(observation.enemyContacts[0]).not.toHaveProperty('facingRadians');
    expect(session.exportTrace().build).toBe(LEGACY_SESSION_BUILD);
    expect(replayTrace(session.exportTrace()).observe('reed')).toEqual(observation);
  });
});
