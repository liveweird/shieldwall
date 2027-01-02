import { describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  type CommandOrder,
  type GroundPointMeters,
  type MoveWaypoint,
} from '../../packages/contracts/src/index.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import {
  createRaisedBridgeCompanyScenario,
  createRaisedBridgeCompanyWaypointsScenario,
  RAISED_BRIDGE_DECK_DESTINATION,
  RAISED_BRIDGE_COMPANY_GROUP_ID,
  RAISED_BRIDGE_GROUND_ID,
  RAISED_BRIDGE_NORTH_DESTINATION,
  RAISED_BRIDGE_NORTH_RAMP_ID,
  RAISED_BRIDGE_PLATFORM_ID,
  RAISED_BRIDGE_SOUTH_DESTINATION,
  RAISED_BRIDGE_SOUTH_RAMP_ID,
  RAISED_BRIDGE_WATCH_ID,
} from '../../packages/simulation/src/raisedBridgeScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';

const BATTLE_ID = 'raised-bridge-company-test';

function submit(
  battle: BattleSession,
  commandId: string,
  order: CommandOrder,
  factionId: string = 'reed',
  groupId: string = RAISED_BRIDGE_COMPANY_GROUP_ID,
) {
  return battle.submit(factionId, {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId: factionId,
    groupId,
    groupRevision: 1,
    order,
  });
}

function move(destinationMeters: GroundPointMeters): CommandOrder {
  return { kind: 'move', destinationSurfaceId: RAISED_BRIDGE_GROUND_ID, destinationMeters };
}

function observeCompany(battle: BattleSession) {
  const observation = battle.observe('reed', false, true);
  const group = observation.ownGroups.find(
    ({ groupId }) => groupId === RAISED_BRIDGE_COMPANY_GROUP_ID,
  )!;
  const members = group.memberIds.map((id) => {
    const member = observation.ownEntities.find(({ entityId }) => entityId === id)!;
    const support = observation.ownSurfaceAssignments!.find(({ entityId }) => entityId === id)!;
    return { position: member.positionMeters, support: support.supportId };
  });
  return { group, members };
}

function advanceUntil(
  battle: BattleSession,
  predicate: (sample: ReturnType<typeof observeCompany>) => boolean,
  onStep: (sample: ReturnType<typeof observeCompany>) => void = () => {},
) {
  const limit = battle.tick + 1_500;
  while (battle.tick < limit) {
    battle.advanceTicks(1);
    const sample = observeCompany(battle);
    onStep(sample);
    if (predicate(sample)) return sample;
  }
  throw new Error(
    `The company missed its checkpoint by tick ${battle.tick}: ${JSON.stringify(observeCompany(battle))}`,
  );
}

function expectExactReplay(battle: BattleSession) {
  const trace = battle.exportTrace();
  const replay = replayTrace(trace);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

describe('raised bridge companies', () => {
  it.each([
    {
      start: RAISED_BRIDGE_SOUTH_DESTINATION,
      finish: RAISED_BRIDGE_NORTH_DESTINATION,
      ascent: RAISED_BRIDGE_SOUTH_RAMP_ID,
      descent: RAISED_BRIDGE_NORTH_RAMP_ID,
    },
    {
      start: RAISED_BRIDGE_NORTH_DESTINATION,
      finish: RAISED_BRIDGE_SOUTH_DESTINATION,
      ascent: RAISED_BRIDGE_NORTH_RAMP_ID,
      descent: RAISED_BRIDGE_SOUTH_RAMP_ID,
    },
  ])(
    'moves the entire rank from $start.z to $finish.z on a single order',
    ({ start, finish, ascent, descent }) => {
      const scenario = createRaisedBridgeCompanyScenario();
      for (const entity of scenario.entities)
        if (entity.factionId === 'reed') entity.positionMeters.z = start.z;
      scenario.walkableStructure!.stairs.reverse();
      const geometry = new WalkableStructureGeometry(
        scenario.walkableStructure!,
        scenario.arenaBoundsMeters,
        true,
        undefined,
        new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!),
      );
      const battle = new BattleSession(BATTLE_ID, scenario);
      try {
        expect(submit(battle, 'one-crossing', move(finish)).status).toBe('accepted');
        const visited = [new Set<string>(), new Set<string>()];
        const result = advanceUntil(
          battle,
          ({ group }) => group.movement?.status === 'arrived',
          ({ group, members: [left, right] }) => {
            expect(
              Math.hypot(right.position.x - left.position.x, right.position.z - left.position.z),
            ).toBeGreaterThanOrEqual(CHARACTER_RADIUS_METERS * 2 - 1e-8);
            expect(group.moveDestinationOffsetsMeters).toEqual([
              { x: -0.5, z: 0 },
              { x: 0.5, z: 0 },
            ]);
            for (const [index, { position, support }] of [left, right].entries()) {
              expect(geometry.supportPose(support, position)?.y).toBeCloseTo(position.y, 8);
              visited[index].add(support);
            }
            if (left.support === right.support)
              expect([ascent, descent]).not.toContain(left.support);
          },
        );
        for (const supports of visited)
          expect([...supports]).toEqual([
            RAISED_BRIDGE_GROUND_ID,
            ascent,
            RAISED_BRIDGE_PLATFORM_ID,
            descent,
          ]);
        expect(result.members).toEqual([
          { position: { x: finish.x - 0.5, y: 0, z: finish.z }, support: RAISED_BRIDGE_GROUND_ID },
          { position: { x: finish.x + 0.5, y: 0, z: finish.z }, support: RAISED_BRIDGE_GROUND_ID },
        ]);
        expect(
          parseFactionObservation(battle.observe('reed')).ownGroups[0].movement?.commandId,
        ).toBe('one-crossing');
        expectExactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
  );

  it('rejects a move atomically if only one destination slot fits', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeCompanyScenario());
    try {
      const initial = observeCompany(battle);
      expect(submit(battle, 'partial-slot', move({ x: 15.5, z: 12 }))).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(
        submit(battle, 'explicit-facing', {
          kind: 'move',
          destinationSurfaceId: RAISED_BRIDGE_GROUND_ID,
          destinationMeters: RAISED_BRIDGE_NORTH_DESTINATION,
          destinationFacingRadians: Math.PI,
        }),
      ).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      battle.advanceTicks(10);
      expect(observeCompany(battle)).toEqual(initial);
    } finally {
      battle.dispose();
    }
  });

  it('holds a split company on its actual supports and resumes the crossing', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeCompanyScenario());
    try {
      expect(submit(battle, 'outbound', move(RAISED_BRIDGE_NORTH_DESTINATION)).status).toBe(
        'accepted',
      );
      const split = advanceUntil(
        battle,
        ({ members }) =>
          members.some(
            ({ support, position }) => support === RAISED_BRIDGE_SOUTH_RAMP_ID && position.y > 0.2,
          ) && members.some(({ support }) => support === RAISED_BRIDGE_GROUND_ID),
      );
      expect(submit(battle, 'pause-group', { kind: 'hold' }).status).toBe('accepted');
      const holding = advanceUntil(battle, ({ group }) => group.movement?.status === 'holding');
      battle.advanceTicks(20);
      expect(observeCompany(battle)).toEqual(holding);
      expect(holding.members.map(({ support }) => support)).toEqual(
        split.members.map(({ support }) => support),
      );

      expect(submit(battle, 'resume-company', move(RAISED_BRIDGE_NORTH_DESTINATION)).status).toBe(
        'accepted',
      );
      const final = advanceUntil(battle, ({ group }) => group.movement?.status === 'arrived');
      expect(final.members.map(({ position }) => position.z)).toEqual([12, 12]);
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it.each(['legacy move', 'surface queue'])(
    'waits for an occupied formation slot with a %s',
    (method) => {
      const scenario =
        method === 'surface queue'
          ? createRaisedBridgeCompanyWaypointsScenario()
          : createRaisedBridgeCompanyScenario();
      const watcher = scenario.entities.find(
        ({ entityId }) => entityId === RAISED_BRIDGE_WATCH_ID,
      )!;
      watcher.positionMeters = { x: -6.5, y: 0, z: 12 };
      const battle = new BattleSession(BATTLE_ID, scenario);
      try {
        if (method === 'surface queue') {
          expect(queue(battle, 'wait-for-slot').status).toBe('accepted');
          expect(queue(battle, 'bank-slot', bank).status).toBe('accepted');
        } else {
          expect(
            submit(battle, 'wait-for-slot', move(RAISED_BRIDGE_NORTH_DESTINATION)).status,
          ).toBe('accepted');
        }
        advanceUntil(
          battle,
          ({ group, members }) =>
            group.movement?.status === 'blocked' &&
            members.every(
              ({ support, position }) => support === RAISED_BRIDGE_GROUND_ID && position.z > 10,
            ),
        );
        battle.advanceTicks(20);
        expect(observeCompany(battle).group.movement).toMatchObject({
          status: 'blocked',
          reason: 'occupied',
          commandId: 'wait-for-slot',
        });
        expect(
          submit(battle, 'clear-slot', move({ x: -9, z: 13 }), 'hill', RAISED_BRIDGE_WATCH_ID)
            .status,
        ).toBe('accepted');
        const final = advanceUntil(battle, ({ group }) => group.movement?.status === 'arrived');
        expect(final.members.map(({ position }) => position.z)).toEqual([12, 12]);
        expect(final.group.movement?.commandId).toBe('wait-for-slot');
        expectExactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
  );
});

const deck = { ...RAISED_BRIDGE_DECK_DESTINATION, surfaceId: RAISED_BRIDGE_PLATFORM_ID };
const bank = { ...RAISED_BRIDGE_NORTH_DESTINATION, surfaceId: RAISED_BRIDGE_GROUND_ID };

function queue(battle: BattleSession, commandId: string, waypoint: MoveWaypoint = deck) {
  return submit(battle, commandId, { kind: 'queue-waypoint', waypoint });
}

function expectSlots(
  members: ReturnType<typeof observeCompany>['members'],
  anchor: GroundPointMeters,
  y: number,
  support: string,
) {
  expect(members).toEqual(
    [-0.5, 0.5].map((x) => ({
      support,
      position: { x: anchor.x + x, y, z: anchor.z },
    })),
  );
}

describe('raised bridge company waypoints', () => {
  it.each(['queued stops', 'direct suffix'])(
    'settles both members on the deck and far bank with %s',
    (form) => {
      const battle = new BattleSession(BATTLE_ID, createRaisedBridgeCompanyWaypointsScenario());
      try {
        const finalRef =
          form === 'queued stops'
            ? { commandId: 'bank', index: 0 }
            : { commandId: 'deck', index: 1 };
        if (form === 'queued stops') {
          expect(queue(battle, 'deck').status).toBe('accepted');
          expect(queue(battle, 'bank', bank).status).toBe('accepted');
        } else {
          expect(
            submit(battle, 'deck', {
              kind: 'move',
              destinationMeters: RAISED_BRIDGE_DECK_DESTINATION,
              destinationSurfaceId: RAISED_BRIDGE_PLATFORM_ID,
              remainingWaypointsMeters: [bank],
            }).status,
          ).toBe('accepted');
        }
        expect(battle.tick).toBe(0);
        battle.advanceTicks(1);
        expect(
          parseFactionObservation(battle.observe('reed', false, true)).ownGroups[0],
        ).toMatchObject({
          movement: { commandId: 'deck' },
          moveWaypointRefs: [{ commandId: 'deck', index: 0 }, finalRef],
        });
        const checkpoint = advanceUntil(
          battle,
          ({ group }) =>
            group.activeOrder.kind === 'move' &&
            group.activeOrder.destinationSurfaceId === RAISED_BRIDGE_GROUND_ID,
        );
        expectSlots(checkpoint.members, deck, 2.5, deck.surfaceId);
        expect(checkpoint.group).toMatchObject({
          movement: { commandId: 'deck' },
          moveWaypointRefs: [finalRef],
        });
        const arrived = advanceUntil(battle, ({ group }) => group.movement?.status === 'arrived');
        expectSlots(arrived.members, bank, 0, bank.surfaceId);
        expect(arrived.group.movement?.commandId).toBe('deck');
        expectExactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
  );

  it('can remove the deck stop when both routes still cross the closed ford by ramp', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeCompanyWaypointsScenario());
    try {
      expect(queue(battle, 'deck').status).toBe('accepted');
      expect(queue(battle, 'bank', bank).status).toBe('accepted');
      expect(
        submit(battle, 'skip-deck', {
          kind: 'remove-waypoint',
          target: { commandId: 'deck', index: 0 },
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      expect(observeCompany(battle).group).toMatchObject({
        activeOrder: { destinationSurfaceId: bank.surfaceId },
        movement: { commandId: 'deck' },
        moveWaypointRefs: [{ commandId: 'bank', index: 0 }],
      });
      const arrived = advanceUntil(battle, ({ group }) => group.movement?.status === 'arrived');
      expectSlots(arrived.members, bank, 0, bank.surfaceId);
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('rejects invalid slots and a removal that would introduce ramp self-blocking', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeCompanyWaypointsScenario());
    try {
      const nearGate = { ...deck, z: -4.6 };
      expect(queue(battle, 'unsafe-from-ground', nearGate)).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(queue(battle, 'blocks-ramp-exit', { ...deck, x: -6.66, z: -3.98 })).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(queue(battle, 'deck').status).toBe('accepted');
      expect(queue(battle, 'second-slot-off-deck', { ...deck, x: -4.95 })).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(
        queue(battle, 'ramp-stop', { ...deck, surfaceId: RAISED_BRIDGE_SOUTH_RAMP_ID }),
      ).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(queue(battle, 'near-gate-from-deck', nearGate).status).toBe('accepted');
      expect(
        submit(battle, 'unsafe-remove', {
          kind: 'remove-waypoint',
          target: { commandId: 'deck', index: 0 },
        }),
      ).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      battle.advanceTicks(1);
      expect(observeCompany(battle).group.moveWaypointRefs).toEqual([
        { commandId: 'deck', index: 0 },
        { commandId: 'near-gate-from-deck', index: 0 },
      ]);
    } finally {
      battle.dispose();
    }
  });

  it('caps the queue at eight stops and rejects facing and attack waypoints', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeCompanyWaypointsScenario());
    try {
      for (let index = 0; index < 8; index += 1)
        expect(queue(battle, `stop-${index}`, { ...bank, z: -13 - index / 4 }).status).toBe(
          'accepted',
        );
      expect(queue(battle, 'overflow')).toMatchObject({
        status: 'rejected',
        reason: 'waypoint-queue-full',
      });
      expect(
        submit(battle, 'facing', {
          kind: 'queue-waypoint',
          waypoint: { ...deck, facingRadians: 0 },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      expect(
        submit(battle, 'attack', {
          kind: 'queue-attack',
          targetEntityId: RAISED_BRIDGE_WATCH_ID,
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    } finally {
      battle.dispose();
    }
  });

  it('keeps tagged orders unavailable to the version-one company', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeCompanyScenario());
    try {
      expect(queue(battle, 'deck')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(
        submit(battle, 'suffix', {
          kind: 'move',
          destinationMeters: RAISED_BRIDGE_DECK_DESTINATION,
          destinationSurfaceId: RAISED_BRIDGE_PLATFORM_ID,
          remainingWaypointsMeters: [bank],
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    } finally {
      battle.dispose();
    }
  });
});
