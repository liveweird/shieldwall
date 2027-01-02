import { beforeAll, expect, it } from 'vitest';
import {
  MAX_MOVE_WAYPOINTS,
  parseFactionObservation,
  type Command,
  type CommandOrder,
  type MoveWaypoint,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  COURIER_DRILL_DESTINATION,
  COURIER_RECEIVER_GROUP_ID,
  COURIER_RUNNER_GROUP_ID,
  createCourierYardScenario,
} from '../../packages/simulation/src/courierYardScenario.js';
import {
  createDraftScenario,
  DRAFT_DRIVER_ID,
  DRAFT_GROUP_ID,
  DRAFT_HORSE_ID,
  DRAFT_VEHICLE_ID,
} from '../../packages/simulation/src/draftScenario.js';
import { returnCrossingRun } from '../../packages/simulation/src/headless.js';
import { GROUP_SPEED_METERS_PER_SECOND } from '../../packages/simulation/src/movement.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { createReorientationScenario } from '../../packages/simulation/src/reorientationScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  BattleSession,
  DYNAMIC_GROUPS_RULESET_ID,
  LEGACY_RULESET_ID,
  MOVEMENT_RULESET_ID,
} from '../../packages/simulation/src/session.js';
import { createFordScenario } from '../../packages/simulation/src/terrainScenario.js';
import { gateContainsPoint, type NarrowGate } from '../../packages/simulation/src/traffic.js';
import {
  createVoiceYardScenario,
  VOICE_COMMANDER_GROUP_ID,
  VOICE_DRILL_DESTINATION,
  VOICE_RECEIVER_GROUP_ID,
} from '../../packages/simulation/src/voiceYardScenario.js';

beforeAll(initializeRapier);

const start = { x: -3, z: 0 };
const corner = { x: -2, z: 0 };
const end = { x: -2, z: 1 };

function scenario(withObstacle = false): Scenario {
  return {
    schemaVersion: 1,
    scenarioId: 'waypoint-test',
    rulesetId: MOVEMENT_RULESET_ID,
    seed: 33,
    tickHz: 30,
    arenaBoundsMeters: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
    factionIds: ['reed', 'hill'],
    entities: [
      {
        entityId: 'reed-1',
        factionId: 'reed',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: { ...start, y: 0 },
        facingRadians: 0,
      },
      {
        entityId: 'hill-1',
        factionId: 'hill',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: { x: 6, y: 0, z: 6 },
        facingRadians: 0,
      },
    ],
    groups: [
      { groupId: 'reed-line', factionId: 'reed', memberIds: ['reed-1'] },
      { groupId: 'hill-line', factionId: 'hill', memberIds: ['hill-1'] },
    ],
    obstacles: withObstacle
      ? [
          {
            obstacleId: 'wall',
            boundsMeters: { minX: -0.5, maxX: 0.5, minZ: -1, maxZ: 1 },
            heightMeters: 1,
          },
        ]
      : [],
    contactPolicy: 'all-visible-sandbox',
  };
}

function command(
  session: BattleSession,
  commandId: string,
  order: CommandOrder,
  groupId = 'reed-line',
): Command {
  return {
    schemaVersion: 1,
    battleId: session.battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  };
}

it('rejects explicit surface tags in ordinary ground queues and Move suffixes', () => {
  const session = new BattleSession('ground-waypoints', scenario());
  try {
    expect(
      session.submit(
        'reed',
        command(session, 'tagged-queue', {
          kind: 'queue-waypoint',
          waypoint: { ...end, surfaceId: 'ground' },
        }),
      ),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    expect(
      session.submit(
        'reed',
        command(session, 'tagged-suffix', {
          kind: 'move',
          destinationMeters: corner,
          remainingWaypointsMeters: [{ ...end, surfaceId: 'ground' }],
        }),
      ),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
  } finally {
    session.dispose();
  }
});

function queue(
  session: BattleSession,
  commandId: string,
  waypoint: MoveWaypoint,
  groupId?: string,
) {
  return session.submit(
    'reed',
    command(session, commandId, { kind: 'queue-waypoint', waypoint }, groupId),
  );
}

function remove(
  session: BattleSession,
  commandId: string,
  source: string,
  index: number,
  groupId?: string,
) {
  return session.submit(
    'reed',
    command(
      session,
      commandId,
      { kind: 'remove-waypoint', target: { commandId: source, index } },
      groupId,
    ),
  );
}

function twoWarriorScenario(): Scenario {
  const fixture = scenario();
  const [first] = fixture.entities;
  first.positionMeters.x = start.x - 0.6;
  fixture.entities.push({
    ...first,
    entityId: 'reed-2',
    positionMeters: { ...first.positionMeters, x: start.x + 0.6 },
  });
  fixture.groups[0].memberIds.push('reed-2');
  return fixture;
}

it('turns the actual formation after a single headed march without moving twice in one tick', () => {
  const fixture = twoWarriorScenario();
  const session = new BattleSession('waypoint-formation-facing', fixture);
  const order = command(session, 'arrange', {
    kind: 'move',
    destinationMeters: corner,
    destinationFacingRadians: Math.PI / 2,
  });
  expect(session.submit('reed', order)).toMatchObject({ status: 'accepted', executeTick: 1 });
  let previous = session.observe('reed').ownEntities;
  let turning = false;
  for (let tick = 0; tick < 60; tick++) {
    session.advanceTicks(1);
    const {
      ownEntities,
      ownGroups: [group],
    } = session.observe('reed');
    const [left, right] = ownEntities.map(({ positionMeters }) => positionMeters);
    const center = { x: (left.x + right.x) / 2, z: (left.z + right.z) / 2 };
    expect(group.activeOrder).toEqual(order.order);
    expect(group.movement?.commandId).toBe('arrange');
    for (const [index, { positionMeters: point }] of ownEntities.entries()) {
      const last = previous[index].positionMeters;
      expect(Math.hypot(point.x - last.x, point.z - last.z)).toBeLessThanOrEqual(
        GROUP_SPEED_METERS_PER_SECOND / 30 + 1e-8,
      );
    }
    if (!turning && Math.abs(center.x - corner.x) < 1e-8) {
      expect(group.movement?.status).toBe('moving');
      expect(left.z).toBe(0);
      expect(right.z).toBe(0);
      expect(ownEntities[0].facingRadians).toBe(Math.PI / 2);
      expect(session.observe('reed', true).ownGroups[0].moveFrameFacingRadians).toBe(0);
      turning = true;
    }
    if (turning) {
      expect(center.x).toBeCloseTo(corner.x, 9);
      expect(center.z).toBeCloseTo(corner.z, 9);
    } else {
      expect(left.z).toBe(0);
      expect(right.z).toBe(0);
    }
    previous = ownEntities;
  }
  const view = session.observe('reed');
  expect(turning).toBe(true);
  expect(view.ownGroups[0].movement?.status).toBe('arrived');
  expect(view.ownEntities.map(({ facingRadians }) => facingRadians)).toEqual([
    Math.PI / 2,
    Math.PI / 2,
  ]);
  expect(view.ownEntities[0].positionMeters.z).toBeCloseTo(0.6, 9);
  expect(view.ownEntities[1].positionMeters.z).toBeCloseTo(-0.6, 9);
  expect(view.ownGroups[0]).not.toHaveProperty('moveFrameFacingRadians');
  expect(parseFactionObservation(view)).toEqual(view);
  const aimedView = session.observe('reed', true);
  expect(aimedView.ownGroups[0].moveFrameFacingRadians).toBe(Math.PI / 2);
  expect(parseFactionObservation(aimedView)).toEqual(aimedView);
  const trace = session.exportTrace();
  expect(replayTrace(trace).exportTrace()).toEqual(trace);
});

it('settles mixed stop facings in order, including zero, before releasing the next legs', () => {
  const session = new BattleSession('waypoint-mixed-facing', scenario());
  const last = { x: -1, z: 1 };
  function move(destinationMeters: typeof start, destinationFacingRadians?: number): CommandOrder {
    return {
      kind: 'move',
      destinationMeters,
      ...(destinationFacingRadians !== undefined ? { destinationFacingRadians } : {}),
    };
  }
  expect(
    session.submit(
      'reed',
      command(session, 'mixed', {
        kind: 'move',
        destinationMeters: corner,
        destinationFacingRadians: 0,
        remainingWaypointsMeters: [corner, { ...end, facingRadians: Math.PI }, last],
      }),
    ).status,
  ).toBe('accepted');
  for (const [next, stop, facing] of [
    [move(end, Math.PI), corner, 0],
    [move(last), end, Math.PI],
  ] as const) {
    let advanced = false;
    for (let tick = 0; tick < 100; tick++) {
      session.advanceTicks(1);
      const {
        ownEntities: [warrior],
        ownGroups: [group],
      } = session.observe('reed');
      expect(group.movement?.commandId).toBe('mixed');
      if (
        group.activeOrder.kind === 'move' &&
        next.kind === 'move' &&
        group.activeOrder.destinationMeters.x === next.destinationMeters.x &&
        group.activeOrder.destinationMeters.z === next.destinationMeters.z
      ) {
        expect(group.activeOrder).toMatchObject(next);
        expect(warrior.positionMeters).toMatchObject(stop);
        expect(warrior.facingRadians).toBe(facing);
        advanced = true;
        break;
      }
    }
    expect(advanced).toBe(true);
  }
  session.advanceTicks(30);
  const {
    ownEntities: [warrior],
    ownGroups: [group],
  } = session.observe('reed');
  expect(group).toMatchObject({
    activeOrder: move(last),
    movement: { commandId: 'mixed', status: 'arrived' },
  });
  expect(warrior.positionMeters).toMatchObject(last);
  expect(warrior.facingRadians).toBe(Math.PI / 2);
});

it('keeps a blocked endpoint turn and its suffix installed until a hold replaces the move', () => {
  const session = new BattleSession('waypoint-facing-blocked', twoWarriorScenario());
  const order = command(session, 'edge-turn', {
    kind: 'move',
    destinationMeters: { x: start.x, z: 9.35 },
    destinationFacingRadians: Math.PI / 2,
    remainingWaypointsMeters: [end],
  });
  expect(session.submit('reed', order).status).toBe('accepted');
  session.advanceTicks(170);
  const blocked = session.observe('reed');
  expect(blocked.ownGroups[0]).toMatchObject({
    activeOrder: order.order,
    movement: { commandId: 'edge-turn', status: 'blocked', reason: 'no-route' },
  });
  expect(blocked.ownEntities[0].positionMeters.z).toBeGreaterThan(9.35);
  expect(blocked.ownEntities[0].facingRadians).toBeLessThan(Math.PI / 2);
  expect(session.submit('reed', command(session, 'halt', { kind: 'hold' })).status).toBe(
    'accepted',
  );
  session.advanceTicks(60);
  const held = session.observe('reed');
  expect(held.ownGroups[0]).toMatchObject({
    activeOrder: { kind: 'hold' },
    movement: { commandId: 'halt', status: 'holding' },
  });
  expect(held.ownEntities).toEqual(blocked.ownEntities);
});

it('keeps shieldwall files and stance while updating its terrain formation facing at the stop', () => {
  const session = new BattleSession(
    'waypoint-facing-shieldwall',
    createReorientationScenario(),
    createRapierSpatialQueries,
  );
  const groupId = 'reed-open-wall';
  const destination = { x: 0, z: -2 };
  const order = command(
    session,
    'march-and-face',
    { kind: 'move', destinationMeters: destination, destinationFacingRadians: Math.PI / 2 },
    groupId,
  );
  try {
    expect(session.submit('reed', order).status).toBe('accepted');
    let turned = false;
    for (let tick = 0; tick < 100; tick++) {
      session.advanceTicks(1);
      const { ownEntities, ownGroups } = session.observe('reed');
      const group = ownGroups.find((candidate) => candidate.groupId === groupId)!;
      const members = ownEntities.filter(({ entityId }) => group.memberIds.includes(entityId));
      const centerZ =
        members.reduce((sum, { positionMeters }) => sum + positionMeters.z, 0) / members.length;
      if (Math.abs(centerZ - destination.z) < 1e-8 && !turned) {
        expect(group.movement?.status).toBe('moving');
        expect(group.formation?.facingRadians).toBe(0);
        for (const { facingRadians } of members) expect(facingRadians).toBe(Math.PI);
        turned = true;
      }
      if (group.movement?.status === 'arrived') {
        expect(turned).toBe(true);
        expect(group.formation).toEqual({
          facingRadians: Math.PI / 2,
          filesPerRank: 4,
          stance: 'shieldwall',
        });
        for (const { facingRadians } of members) expect(facingRadians).toBe(Math.PI / 2);
        return;
      }
    }
    expect.fail('the shieldwall did not settle its destination facing');
  } finally {
    session.dispose();
  }
});

it.each([false, true])(
  'validates a future terrain stop with the footprint left by an earlier turn (live append %s)',
  (append) => {
    const fixture = createReorientationScenario();
    const groupId = 'reed-open-wall';
    fixture.groups = fixture.groups.filter(
      (group) => group.factionId === 'hill' || group.groupId === groupId,
    );
    const retained = new Set(fixture.groups.flatMap(({ memberIds }) => memberIds));
    fixture.entities = fixture.entities.filter(({ entityId }) => retained.has(entityId));
    fixture.obstacles = [];
    const session = new BattleSession(
      'waypoint-facing-terrain-edge',
      fixture,
      createRapierSpatialQueries,
    );
    const destination = { x: 12.25, z: 0 };
    const march = {
      kind: 'move' as const,
      destinationMeters: { x: 1, z: 0 },
      ...(append ? {} : { remainingWaypointsMeters: [destination] }),
    };
    try {
      const unturned = append
        ? queue(session, 'unturned', destination, groupId)
        : session.submit('reed', command(session, 'unturned', march, groupId));
      expect(unturned).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(
        session.submit(
          'reed',
          command(session, 'turned', { ...march, destinationFacingRadians: Math.PI / 2 }, groupId),
        ).status,
      ).toBe('accepted');
      if (append) {
        expect(queue(session, 'edge-after-turn', destination, groupId).status).toBe('accepted');
      }
      session.advanceTicks(600);
      expect(session.observe('reed').ownGroups[0]).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: destination },
        formation: { facingRadians: Math.PI / 2 },
        movement: { commandId: 'turned', status: 'arrived' },
      });
    } finally {
      session.dispose();
    }
  },
);

it('marches every leg in order with one tick budget, one command and exact replay', () => {
  const session = new BattleSession('waypoint-test', scenario());
  const order = command(session, 'march', {
    kind: 'move',
    destinationMeters: corner,
    remainingWaypointsMeters: [corner, corner, end],
  });
  expect(session.submit('reed', order)).toMatchObject({ status: 'accepted', executeTick: 1 });
  let previous = start;
  let settledCorner = false;
  for (let tick = 0; tick < 45; tick += 1) {
    session.advanceTicks(1);
    const view = session.observe('reed');
    const point = view.ownEntities[0].positionMeters;
    const group = view.ownGroups[0];
    expect(Math.hypot(point.x - previous.x, point.z - previous.z)).toBeLessThanOrEqual(
      GROUP_SPEED_METERS_PER_SECOND / 30 + 1e-8,
    );
    expect(group.movement?.commandId).toBe('march');
    if (!settledCorner) {
      expect(point.z).toBe(0);
      if (point.x === corner.x) {
        settledCorner = true;
        expect(group.activeOrder).toEqual({ kind: 'move', destinationMeters: end });
        expect(group.movement?.status).toBe('moving');
        expect(session.observe('reed', false, true).ownGroups[0].moveWaypointRefs).toEqual([
          { commandId: 'march', index: 3 },
        ]);
        expect(remove(session, 'consumed', 'march', 1)).toMatchObject({
          status: 'rejected',
          reason: 'waypoint-unavailable',
        });
      }
    } else {
      expect(point.x).toBe(corner.x);
    }
    previous = point;
  }
  const view = session.observe('reed');
  expect(settledCorner).toBe(true);
  expect(view.ownGroups[0].movement?.status).toBe('arrived');
  expect(view.ownEntities[0].positionMeters).toMatchObject(end);
  expect(parseFactionObservation(view)).toEqual(view);
  expect(session.exportTrace().commands).toEqual([
    expect.objectContaining({
      command: order,
      outcome: expect.objectContaining({ status: 'executed' }),
    }),
    expect.objectContaining({
      outcome: expect.objectContaining({ commandId: 'consumed', status: 'rejected' }),
    }),
  ]);
  const trace = session.exportTrace();
  expect(replayTrace(trace).exportTrace()).toEqual(trace);
});

it('removes just one duplicate suffix and preserves the in-flight destination and replay', () => {
  const session = new BattleSession('waypoint-remove-suffix', scenario());
  const control = new BattleSession(session.battleId, scenario());
  const order = command(session, 'march', {
    kind: 'move',
    destinationMeters: corner,
    remainingWaypointsMeters: [end, { ...end, facingRadians: 0 }],
  });
  try {
    for (const battle of [session, control]) {
      expect(battle.submit('reed', order).status).toBe('accepted');
      battle.advanceTicks(2);
    }
    const before = session.observe('reed', false, true);
    expect(before.ownGroups[0].moveWaypointRefs).toEqual(
      [0, 1, 2].map((index) => ({ commandId: 'march', index })),
    );
    expect(parseFactionObservation(before)).toEqual(before);
    expect(session.observe('reed').ownGroups[0]).not.toHaveProperty('moveWaypointRefs');
    expect(session.observe('hill', false, true).ownGroups[0]).not.toHaveProperty(
      'moveWaypointRefs',
    );
    expect(remove(session, 'remove-one', 'march', 1).status).toBe('accepted');
    expect(remove(session, 'remove-again', 'march', 1)).toMatchObject({
      status: 'rejected',
      reason: 'waypoint-unavailable',
    });
    expect(session.observe('reed', false, true)).toEqual(before);
    expect(session.advanceTicks(1)).toMatchObject([
      { commandId: 'remove-one', status: 'executed' },
    ]);
    control.advanceTicks(1);
    const edited = session.observe('reed', false, true);
    const baseline = control.observe('reed');
    expect(edited.ownEntities).toEqual(baseline.ownEntities);
    expect(edited.ownGroups[0].movement).toEqual(baseline.ownGroups[0].movement);
    expect(edited.ownGroups[0]).toMatchObject({
      activeOrder: { ...order.order, remainingWaypointsMeters: [{ ...end, facingRadians: 0 }] },
      moveWaypointRefs: [
        { commandId: 'march', index: 0 },
        { commandId: 'march', index: 2 },
      ],
    });
    const trace = session.exportTrace();
    const replay = replayTrace(trace);
    try {
      expect(replay.exportTrace()).toEqual(trace);
      expect(replay.observe('reed', false, true)).toEqual(edited);
    } finally {
      replay.dispose();
    }
  } finally {
    control.dispose();
    session.dispose();
  }
});

it('can remove an appended stop in the same tick and accepts one replacement at capacity', () => {
  const session = new BattleSession('waypoint-remove-capacity', scenario());
  const suffix = Array.from({ length: MAX_MOVE_WAYPOINTS - 2 }, () => end);
  expect(
    session.submit(
      'reed',
      command(session, 'march', {
        kind: 'move',
        destinationMeters: corner,
        remainingWaypointsMeters: suffix,
      }),
    ).status,
  ).toBe('accepted');
  expect(queue(session, 'original-append', end).status).toBe('accepted');
  expect(remove(session, 'clear-append', 'original-append', 0).status).toBe('accepted');
  expect(queue(session, 'replacement-append', { x: 2, z: 2 }).status).toBe('accepted');
  expect(queue(session, 'overflow', end)).toMatchObject({
    status: 'rejected',
    reason: 'waypoint-queue-full',
  });
  expect(session.advanceTicks(1).map(({ status }) => status)).toEqual(Array(4).fill('executed'));
  expect(session.observe('reed', false, true).ownGroups[0].moveWaypointRefs?.at(-1)).toEqual({
    commandId: 'replacement-append',
    index: 0,
  });
  session.dispose();
});

it('starts the surviving head immediately at the current footprint angle, then holds on final removal', () => {
  const session = new BattleSession('waypoint-remove-turn', twoWarriorScenario());
  expect(
    session.submit(
      'reed',
      command(session, 'march', {
        kind: 'move',
        destinationMeters: start,
        destinationFacingRadians: Math.PI / 2,
        remainingWaypointsMeters: [end],
      }),
    ).status,
  ).toBe('accepted');
  session.advanceTicks(3);
  const turning = session.observe('reed', true, true);
  const facing = turning.ownGroups[0].moveFrameFacingRadians!;
  expect(facing).toBeGreaterThan(0);
  expect(facing).toBeLessThan(Math.PI / 2);
  expect(remove(session, 'skip-turn', 'march', 0).status).toBe('accepted');
  expect(session.advanceTicks(1)).toMatchObject([{ commandId: 'skip-turn', status: 'executed' }]);
  const resumed = session.observe('reed', true, true);
  expect(resumed.ownGroups[0]).toMatchObject({
    activeOrder: { kind: 'move', destinationMeters: end },
    movement: { commandId: 'march', status: 'moving' },
    moveFrameFacingRadians: facing,
    moveWaypointRefs: [{ commandId: 'march', index: 1 }],
  });
  for (const [index, warrior] of resumed.ownEntities.entries()) {
    const position = warrior.positionMeters;
    const previous = turning.ownEntities[index].positionMeters;
    const travelled = Math.hypot(position.x - previous.x, position.z - previous.z);
    expect(travelled).toBeGreaterThan(0);
    expect(travelled).toBeLessThanOrEqual(GROUP_SPEED_METERS_PER_SECOND / 30 + 1e-8);
  }
  expect(remove(session, 'remove-last', 'march', 1).status).toBe('accepted');
  expect(session.advanceTicks(6)).toMatchObject([{ commandId: 'remove-last', status: 'executed' }]);
  const stopped = session.observe('reed', true, true);
  expect(stopped.ownGroups[0]).toMatchObject({
    activeOrder: { kind: 'hold' },
    movement: { commandId: 'remove-last', status: 'holding' },
  });
  expect(stopped.ownGroups[0]).not.toHaveProperty('moveWaypointRefs');
  expect(stopped.ownEntities).toEqual(resumed.ownEntities);
  session.dispose();
});

it.each([0, 1])('rejects removal of a necessary turn at stop %i atomically', (turnIndex) => {
  const session = new BattleSession('waypoint-retain-needed-turn', twoWarriorScenario());
  const edge = { x: 9.2, z: 0 };
  const turn = { ...end, facingRadians: Math.PI / 2 };
  expect(
    session.submit(
      'reed',
      command(session, 'march', {
        kind: 'move',
        destinationMeters: corner,
        ...(turnIndex === 0 ? { destinationFacingRadians: turn.facingRadians } : {}),
        remainingWaypointsMeters: turnIndex === 0 ? [edge] : [turn, edge],
      }),
    ).status,
  ).toBe('accepted');
  session.advanceTicks(1);
  const before = session.observe('reed', false, true);
  expect(remove(session, 'remove-turn', 'march', turnIndex)).toMatchObject({
    status: 'rejected',
    reason: 'outside-arena',
  });
  expect(session.observe('reed', false, true)).toEqual(before);
  session.dispose();
});

it('lets a newer ordinary order supersede pending edits', () => {
  const session = new BattleSession('waypoint-remove-superseded', scenario());
  expect(queue(session, 'first-stop', corner).status).toBe('accepted');
  session.advanceTicks(1);
  expect(remove(session, 'remove', 'first-stop', 0).status).toBe('accepted');
  expect(session.submit('reed', command(session, 'hold', { kind: 'hold' })).status).toBe(
    'accepted',
  );
  expect(remove(session, 'remove-stale', 'first-stop', 0)).toMatchObject({
    status: 'rejected',
    reason: 'waypoint-unavailable',
  });
  expect(session.advanceTicks(1)).toMatchObject([{ commandId: 'hold', status: 'executed' }]);
  expect(session.commandOutcomes('reed')).toContainEqual(
    expect.objectContaining({ commandId: 'remove', status: 'cancelled', reason: 'superseded' }),
  );
  session.dispose();
});

it('preserves a running leg while appending and starts a fresh route after arrival', () => {
  const session = new BattleSession('live-waypoint-running', scenario());
  const control = new BattleSession(session.battleId, scenario());
  const march = command(session, 'march', { kind: 'move', destinationMeters: corner });
  try {
    for (const battle of [session, control]) {
      expect(battle.submit('reed', march).status).toBe('accepted');
      battle.advanceTicks(4);
    }
    const waypoint = { ...end, facingRadians: 0 };
    const previous = session.observe('reed');
    expect(queue(session, 'append', waypoint)).toMatchObject({
      status: 'accepted',
      executeTick: 5,
    });
    expect(session.observe('reed')).toEqual(previous);
    expect(session.advanceTicks(1)).toMatchObject([
      { commandId: 'append', status: 'executed', executeTick: 5 },
    ]);
    control.advanceTicks(1);
    const active = session.observe('reed');
    const baseline = control.observe('reed');
    expect(active.ownEntities).toEqual(baseline.ownEntities);
    expect(active.ownGroups[0].movement).toEqual(baseline.ownGroups[0].movement);
    expect(active.ownGroups[0].activeOrder).toEqual({
      ...march.order,
      remainingWaypointsMeters: [waypoint],
    });

    session.advanceTicks(120);
    expect(session.observe('reed').ownGroups[0]).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: end, destinationFacingRadians: 0 },
      movement: { status: 'arrived', commandId: 'march' },
    });
    const next = { x: -3, z: 1 };
    expect(queue(session, 'new-head', next).status).toBe('accepted');
    session.advanceTicks(20);
    const completed = session.observe('reed');
    expect(completed.ownGroups[0]).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: next },
      movement: { status: 'arrived', commandId: 'new-head' },
    });
    expect(completed.ownEntities[0].positionMeters).toMatchObject(next);
    const trace = session.exportTrace();
    const replay = replayTrace(trace);
    try {
      expect(replay.observe('reed')).toEqual(completed);
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
  } finally {
    control.dispose();
    session.dispose();
  }
});

it('counts pending clicks against a pending move and releases capacity when a stop is consumed', () => {
  const session = new BattleSession('live-waypoint-capacity', scenario());
  const move = command(session, 'primary', { kind: 'move', destinationMeters: start });
  try {
    expect(session.submit('reed', move).status).toBe('accepted');
    const suffix = Array.from({ length: MAX_MOVE_WAYPOINTS - 1 }, (_, index) => ({
      x: -2,
      z: index,
    }));
    for (const [index, waypoint] of suffix.entries())
      expect(queue(session, `append-${index}`, waypoint)).toMatchObject({
        status: 'accepted',
        executeTick: 1,
        sequence: index + 1,
      });
    expect(queue(session, 'overflow', end)).toMatchObject({
      status: 'rejected',
      reason: 'waypoint-queue-full',
    });
    expect(session.advanceTicks(1).map(({ commandId }) => commandId)).toEqual([
      'primary',
      ...suffix.map((_point, index) => `append-${index}`),
    ]);
    expect(session.observe('reed').ownGroups[0]).toMatchObject({
      activeOrder: { destinationMeters: suffix[0], remainingWaypointsMeters: suffix.slice(1) },
      movement: { commandId: 'primary' },
    });
    expect(queue(session, 'now-fits', end).status).toBe('accepted');
    expect(queue(session, 'still-full', end)).toMatchObject({
      status: 'rejected',
      reason: 'waypoint-queue-full',
    });
  } finally {
    session.dispose();
  }
});

it.each([{ kind: 'hold' }, { kind: 'move', destinationMeters: { x: -4, z: 0 } }] as const)(
  'supersedes a pending primary move and its pending clicks with $kind',
  (replacement) => {
    const session = new BattleSession('live-waypoint-supersession', scenario());
    try {
      const primary = command(session, 'head', { kind: 'move', destinationMeters: corner });
      const append = command(session, 'append', { kind: 'queue-waypoint', waypoint: end });
      expect(session.submit('reed', primary).status).toBe('accepted');
      expect(session.submit('reed', append).status).toBe('accepted');
      expect(session.submit('reed', command(session, 'replacement', replacement)).status).toBe(
        'accepted',
      );
      for (const removed of [primary, append])
        expect(session.submit('reed', removed)).toMatchObject({
          status: 'cancelled',
          reason: 'superseded',
        });
      session.advanceTicks(1);
      expect(session.observe('reed').ownGroups[0]).toMatchObject({
        activeOrder: replacement,
        movement: { commandId: 'replacement' },
      });
    } finally {
      session.dispose();
    }
  },
);

it('keeps voice recipients under the delivery rules while allowing direct commander movement', () => {
  const session = new BattleSession(
    'live-waypoint-voice',
    createVoiceYardScenario(),
    createRapierSpatialQueries,
  );
  try {
    expect(
      queue(session, 'remote', VOICE_DRILL_DESTINATION, VOICE_RECEIVER_GROUP_ID),
    ).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    expect(queue(session, 'direct', { x: 1, z: 10 }, VOICE_COMMANDER_GROUP_ID).status).toBe(
      'accepted',
    );
  } finally {
    session.dispose();
  }
});

it('keeps a courier under delivery authority after reserving a courier order', () => {
  const session = new BattleSession(
    'live-waypoint-courier',
    createCourierYardScenario(),
    createRapierSpatialQueries,
  );
  try {
    expect(
      queue(session, 'remote', COURIER_DRILL_DESTINATION, COURIER_RECEIVER_GROUP_ID),
    ).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    const dispatch = command(
      session,
      'dispatch',
      { kind: 'move', destinationMeters: COURIER_DRILL_DESTINATION },
      COURIER_RECEIVER_GROUP_ID,
    );
    expect(session.submit('reed', { ...dispatch, delivery: 'courier' }).status).toBe('accepted');
    expect(queue(session, 'busy', { x: 1, z: 8 }, COURIER_RUNNER_GROUP_ID)).toMatchObject({
      status: 'rejected',
      reason: 'courier-busy',
    });
  } finally {
    session.dispose();
  }
});

it.each(['append', 'remove'])(
  'revalidates an accepted %s after an earlier same-tick order takes transport authority',
  (edit) => {
    const fixture = createDraftScenario();
    const session = new BattleSession(
      'live-waypoint-transport',
      fixture,
      createRapierSpatialQueries,
    );
    try {
      if (edit === 'remove') {
        const { x, z } = fixture.entities.find(
          ({ entityId }) => entityId === DRAFT_DRIVER_ID,
        )!.positionMeters;
        const approach = {
          kind: 'move' as const,
          destinationMeters: { x, z },
          remainingWaypointsMeters: [{ x: 5, z: 13 }],
        };
        expect(
          session.submit('reed', command(session, 'foot-plan', approach, DRAFT_GROUP_ID)).status,
        ).toBe('accepted');
        session.advanceTicks(1);
      }
      const harness = command(
        session,
        'harness',
        {
          kind: 'harness',
          driverEntityId: DRAFT_DRIVER_ID,
          horseEntityId: DRAFT_HORSE_ID,
          vehicleId: DRAFT_VEHICLE_ID,
        },
        DRAFT_GROUP_ID,
      );
      expect(session.submit('reed', harness).status).toBe('accepted');
      const outcome =
        edit === 'append'
          ? queue(session, 'during-harness', { x: 5, z: 13 }, DRAFT_GROUP_ID)
          : remove(session, 'during-harness', 'foot-plan', 1, DRAFT_GROUP_ID);
      expect(outcome.status).toBe('accepted');
      expect(session.advanceTicks(1)).toMatchObject([
        { commandId: 'during-harness', status: 'cancelled', reason: 'unsupported-order' },
      ]);
      expect(
        session.observe('reed').ownGroups.find(({ groupId }) => groupId === DRAFT_GROUP_ID)
          ?.activeOrder,
      ).toEqual({ kind: 'hold' });
    } finally {
      session.dispose();
    }
  },
);

it('rejects an out-of-arena suffix and retains the incumbent order', () => {
  const session = new BattleSession('waypoint-invalid', scenario());
  const incumbent = { kind: 'move', destinationMeters: corner } as const;
  session.submit('reed', command(session, 'incumbent', incumbent));
  session.advanceTicks(1);
  const invalid = { ...end, x: 11 };
  expect(
    session.submit(
      'reed',
      command(session, 'invalid', {
        ...incumbent,
        remainingWaypointsMeters: [end, invalid],
      }),
    ),
  ).toMatchObject({ status: 'rejected', reason: 'outside-arena' });
  session.advanceTicks(20);
  expect(session.observe('reed').ownGroups[0]).toMatchObject({ activeOrder: incumbent });
  expect(session.observe('reed').ownEntities[0].positionMeters).toMatchObject(corner);
});

it('retains the blocked leg and its suffix while projecting the route only to the owner', () => {
  const session = new BattleSession('waypoint-blocked', scenario(true));
  const blocked = { x: 0, z: 0 };
  expect(
    session.submit(
      'reed',
      command(session, 'blocked', {
        kind: 'move',
        destinationMeters: corner,
        remainingWaypointsMeters: [blocked, end],
      }),
    ).status,
  ).toBe('accepted');
  session.advanceTicks(90);
  const view = session.observe('reed');
  expect(view.ownGroups[0]).toMatchObject({
    activeOrder: { kind: 'move', destinationMeters: blocked, remainingWaypointsMeters: [end] },
    movement: { commandId: 'blocked', status: 'blocked', reason: 'no-route' },
  });
  expect(view.ownEntities[0].positionMeters).toMatchObject(corner);
  const opposing = session.observe('hill');
  expect(opposing.enemyContacts.map(({ entityId }) => entityId)).toContain('reed-1');
  expect(JSON.stringify(opposing)).not.toContain('remainingWaypointsMeters');
});

it.each([
  { route: 'to the second gate', destination: { x: 15, z: -10 }, edit: 'advance' },
  { route: 'back through the first gate', destination: { x: -15, z: -10 }, edit: 'append' },
  {
    route: 'after removal while inside the first gate',
    destination: { x: 15, z: -10 },
    edit: 'remove',
  },
])(
  'lets a waypoint continue $route from an occupied two-gate claim',
  ({ destination, edit }) => {
    const { battleId, scenario, commands, finalTick } = returnCrossingRun();
    const [west, east] = commands!;
    const intermediate = { x: -10, z: 3 };
    west.command.order = {
      kind: 'move',
      destinationMeters: intermediate,
      ...(edit === 'append'
        ? {}
        : {
            remainingWaypointsMeters:
              edit === 'remove' ? [destination, intermediate] : [destination],
          }),
    };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const internal = session as unknown as {
        trafficReservations: readonly { occupiedGates?: readonly NarrowGate[] }[];
      };
      expect(session.submit('reed', west.command).status).toBe('accepted');
      session.advanceTicks(east.receivedTick);
      expect(session.submit('reed', east.command).status).toBe('accepted');
      const westView = () => {
        const { ownEntities, ownGroups } = session.observe('reed');
        const group = ownGroups.find(({ groupId }) => groupId === west.command.groupId)!;
        return {
          order: group.activeOrder,
          status: group.movement?.status,
          positions: ownEntities
            .filter(({ entityId }) => group.memberIds.includes(entityId))
            .map(({ positionMeters }) => positionMeters),
        };
      };
      const continuation = { kind: 'move', destinationMeters: destination };
      const continuing = () => {
        const { order } = westView();
        return order.kind === 'move' && order.destinationMeters.z === destination.z;
      };
      if (edit === 'append') {
        while (session.tick < 600 && !internal.trafficReservations.length) session.advanceTicks(1);
        const [claimBeforeAppend] = internal.trafficReservations;
        expect(claimBeforeAppend).toBeDefined();
        expect(queue(session, 'append-return', destination, west.command.groupId).status).toBe(
          'accepted',
        );
        session.advanceTicks(1);
        expect(internal.trafficReservations).toContain(claimBeforeAppend);
        expect(westView().order).toMatchObject({
          kind: 'move',
          destinationMeters: intermediate,
          remainingWaypointsMeters: [destination],
        });
      }
      if (edit === 'remove') {
        while (
          session.tick < 600 &&
          !internal.trafficReservations[0]?.occupiedGates?.some((gate) =>
            westView().positions.some((point) => gateContainsPoint(gate, point)),
          )
        )
          session.advanceTicks(1);
        const [claimBeforeRemoval] = internal.trafficReservations;
        expect(westView().order).toMatchObject({
          kind: 'move',
          destinationMeters: intermediate,
          remainingWaypointsMeters: [destination, intermediate],
        });
        expect(
          remove(session, 'remove-tail', west.command.commandId, 2, west.command.groupId).status,
        ).toBe('accepted');
        session.advanceTicks(1);
        expect(internal.trafficReservations).toContain(claimBeforeRemoval);
        expect(
          remove(session, 'remove-head', west.command.commandId, 0, west.command.groupId).status,
        ).toBe('accepted');
        session.advanceTicks(1);
        expect(internal.trafficReservations).toContain(claimBeforeRemoval);
      }
      while (session.tick < 600 && !continuing()) session.advanceTicks(1);
      const atStop = westView();
      expect(atStop.order).toEqual(continuation);
      const claim = internal.trafficReservations[0];
      expect(claim.occupiedGates).toHaveLength(2);
      expect(
        claim.occupiedGates!.filter((gate) =>
          atStop.positions.some((point) => gateContainsPoint(gate, point)),
        ),
      ).toHaveLength(1);
      session.advanceTicks(1);
      expect(internal.trafficReservations).toContain(claim);
      expect(westView()).toMatchObject({ status: 'moving' });
      expect(westView().positions).not.toEqual(atStop.positions);
      while (session.tick < finalTick) {
        const { ownEntities, ownGroups } = session.observe('reed');
        for (const gate of claim.occupiedGates!) {
          const occupants = ownGroups.filter(({ memberIds }) =>
            ownEntities.some(
              ({ entityId, positionMeters }) =>
                memberIds.includes(entityId) && gateContainsPoint(gate, positionMeters),
            ),
          );
          expect(occupants.length).toBeLessThanOrEqual(1);
        }
        if (ownGroups.every(({ movement }) => movement?.status === 'arrived')) break;
        session.advanceTicks(1);
      }
      expect(session.observe('reed').ownGroups.map(({ movement }) => movement?.status)).toEqual([
        'arrived',
        'arrived',
      ]);
    } finally {
      session.dispose();
    }
  },
  60_000,
);

it.each([{ kind: 'hold' }, { kind: 'move', destinationMeters: { x: -4, z: 0 } }] as const)(
  'discards a suffix when replaced by $kind',
  (replacement) => {
    const session = new BattleSession('waypoint-release', scenario());
    session.submit(
      'reed',
      command(session, 'march', {
        kind: 'move',
        destinationMeters: corner,
        remainingWaypointsMeters: [end],
      }),
    );
    session.advanceTicks(2);
    const before = session.observe('reed').ownEntities[0].positionMeters;
    session.submit('reed', command(session, 'replacement', replacement));
    session.advanceTicks(70);
    expect(session.observe('reed').ownGroups[0]).toMatchObject({
      activeOrder: replacement,
      movement: { commandId: 'replacement' },
    });
    expect(session.observe('reed').ownEntities[0].positionMeters).toMatchObject(
      replacement.kind === 'move' ? replacement.destinationMeters : before,
    );
  },
);

it.each([{ remainingWaypointsMeters: [end] }, { destinationFacingRadians: 0 }])(
  'rejects extended moves in the movement-disabled ruleset (%j)',
  (extension) => {
    const fixture = scenario();
    fixture.rulesetId = LEGACY_RULESET_ID;
    delete fixture.obstacles;
    const session = new BattleSession('waypoint-unsupported', fixture);
    expect(
      session.submit(
        'reed',
        command(session, 'disabled', {
          kind: 'move',
          destinationMeters: corner,
          ...extension,
        }),
      ),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
  },
);

it('rejects impassable terrain in a suffix and restricts otherwise legal withdrawal to one stop', () => {
  const fixture = createFordScenario();
  fixture.skirmish!.aiFactionIds = [];
  const session = new BattleSession('waypoint-ford', fixture, createRapierSpatialQueries);
  const move = { kind: 'move', destinationMeters: { x: -8, z: -11 } } as const;
  try {
    expect(
      session.submit(
        'reed',
        command(
          session,
          'water',
          {
            ...move,
            remainingWaypointsMeters: [{ x: -12, z: 0 }],
          },
          'reed-wall',
        ),
      ),
    ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
    expect(
      session.submit(
        'reed',
        command(
          session,
          'styled-plan',
          {
            ...move,
            style: 'withdraw',
            remainingWaypointsMeters: [move.destinationMeters],
          },
          'reed-wall',
        ),
      ),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    expect(
      session.submit(
        'reed',
        command(
          session,
          'styled',
          {
            ...move,
            style: 'withdraw',
          },
          'reed-wall',
        ),
      ).status,
    ).toBe('accepted');
    expect(queue(session, 'pending-withdrawal', move.destinationMeters, 'reed-wall')).toMatchObject(
      {
        status: 'rejected',
        reason: 'unsupported-order',
      },
    );
    session.advanceTicks(1);
    expect(queue(session, 'running-withdrawal', move.destinationMeters, 'reed-wall')).toMatchObject(
      {
        status: 'rejected',
        reason: 'unsupported-order',
      },
    );
    expect(
      session.observe('reed').ownGroups.find(({ groupId }) => groupId === 'reed-wall'),
    ).toMatchObject({
      activeOrder: { ...move, style: 'withdraw' },
      movement: { commandId: 'styled' },
    });
  } finally {
    session.dispose();
  }
});

it('drops an active waypoint plan on merge and revalidates commands for the removed group', () => {
  const fixture = scenario();
  fixture.rulesetId = DYNAMIC_GROUPS_RULESET_ID;
  fixture.entities.push({
    ...fixture.entities[0],
    entityId: 'reed-2',
    positionMeters: { ...start, z: -2, y: 0 },
  });
  fixture.groups.push({ groupId: 'reed-reserve', factionId: 'reed', memberIds: ['reed-2'] });
  const session = new BattleSession('waypoint-regroup', fixture);
  const plan = {
    kind: 'move' as const,
    destinationMeters: corner,
    remainingWaypointsMeters: [end],
  };
  expect(session.submit('reed', command(session, 'first-plan', plan)).status).toBe('accepted');
  session.advanceTicks(2);
  expect(
    session.submit(
      'reed',
      command(
        session,
        'merge',
        {
          kind: 'merge',
          sourceGroupId: 'reed-line',
          sourceGroupRevision: 1,
        },
        'reed-reserve',
      ),
    ).status,
  ).toBe('accepted');
  expect(session.submit('reed', command(session, 'pending-plan', plan)).status).toBe('accepted');
  expect(session.advanceTicks(1)).toEqual([
    expect.objectContaining({ commandId: 'merge', status: 'executed' }),
    expect.objectContaining({ commandId: 'pending-plan', status: 'cancelled' }),
  ]);
  session.advanceTicks(50);
  expect(session.observe('reed').ownGroups).toEqual([
    expect.objectContaining({ groupId: 'reed-reserve', activeOrder: { kind: 'hold' } }),
  ]);
});

it('delivers the complete voice plan before the receiving group can march', () => {
  const session = new BattleSession(
    'waypoint-voice',
    createVoiceYardScenario(),
    createRapierSpatialQueries,
  );
  try {
    const order = command(
      session,
      'speak',
      {
        kind: 'move',
        destinationMeters: VOICE_DRILL_DESTINATION,
        remainingWaypointsMeters: [{ x: 4, z: -7 }],
      },
      VOICE_RECEIVER_GROUP_ID,
    );
    expect(session.submit('reed', order).status).toBe('accepted');
    session.advanceTicks(29);
    const recipient = () =>
      session.observe('reed').ownGroups.find(({ groupId }) => groupId === VOICE_RECEIVER_GROUP_ID)!;
    expect(recipient().activeOrder).toEqual({ kind: 'hold' });
    expect(session.advanceTicks(1)).toEqual([
      expect.objectContaining({ commandId: 'speak', status: 'executed', executeTick: 30 }),
    ]);
    expect(recipient().activeOrder).toEqual(order.order);
    session.advanceTicks(190);
    expect(recipient()).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: { x: 4, z: -7 } },
      movement: { commandId: 'speak', status: 'arrived' },
    });
    expect(recipient().activeOrder).not.toHaveProperty('remainingWaypointsMeters');
  } finally {
    session.dispose();
  }
});

it.each([
  { operation: 'final waypoint leg', single: false },
  { operation: 'headed single stop', single: true },
])('discards a $operation when harnessing takes movement authority', ({ single }) => {
  const fixture = createDraftScenario();
  const session = new BattleSession('waypoint-draft', fixture, createRapierSpatialQueries);
  try {
    const { x, z } = fixture.entities.find(
      ({ entityId }) => entityId === DRAFT_DRIVER_ID,
    )!.positionMeters;
    const destinationMeters = single ? { x, z } : { x: 5, z: 13 };
    const finalMove = {
      kind: 'move' as const,
      destinationMeters,
      ...(single ? { destinationFacingRadians: 0 } : {}),
    };
    const footMove = single
      ? finalMove
      : {
          ...finalMove,
          destinationMeters: { x, z },
          remainingWaypointsMeters: [destinationMeters],
        };
    expect(
      session.submit('reed', command(session, 'foot-plan', footMove, DRAFT_GROUP_ID)).status,
    ).toBe('accepted');
    session.advanceTicks(1);
    const driver = () =>
      session.observe('reed').ownGroups.find(({ groupId }) => groupId === DRAFT_GROUP_ID)!;
    expect(driver().activeOrder).toEqual(finalMove);
    expect(
      session.submit(
        'reed',
        command(
          session,
          'harness',
          {
            kind: 'harness',
            driverEntityId: DRAFT_DRIVER_ID,
            horseEntityId: DRAFT_HORSE_ID,
            vehicleId: DRAFT_VEHICLE_ID,
          },
          DRAFT_GROUP_ID,
        ),
      ).status,
    ).toBe('accepted');
    session.advanceTicks(1);
    expect(driver().activeOrder).toEqual({ kind: 'hold' });
    expect(
      session.submit('reed', command(session, 'late-plan', footMove, DRAFT_GROUP_ID)),
    ).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    expect(queue(session, 'late-append', destinationMeters, DRAFT_GROUP_ID)).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    session.advanceTicks(65);
    expect(driver().activeOrder).toEqual({ kind: 'hold' });
  } finally {
    session.dispose();
  }
});
