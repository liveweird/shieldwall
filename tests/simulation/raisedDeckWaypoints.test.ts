import { describe, expect, it } from 'vitest';
import { parseFactionObservation, type CommandOrder } from '../../packages/contracts/src/index.js';
import {
  createRaisedDeckScenario,
  createRaisedDeckWaypointsScenario,
  RAISED_DECK_DESTINATION,
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_HILL_OBSERVER_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
  RAISED_DECK_STAIR_WALKER_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';

const battleId = 'raised-deck-waypoints-test';
const upstairs = { ...RAISED_DECK_DESTINATION, surfaceId: RAISED_DECK_PLATFORM_ID };
const downstairs = { ...RAISED_DECK_DESTINATION, surfaceId: RAISED_DECK_GROUND_ID };

function submit(
  battle: BattleSession,
  commandId: string,
  order: CommandOrder,
  factionId = 'reed',
  groupId = RAISED_DECK_STAIR_WALKER_ID,
) {
  return battle.submit(factionId, {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: factionId,
    groupId,
    groupRevision: 1,
    order,
  });
}

function read(battle: BattleSession) {
  const view = battle.observe('reed', false, true);
  return {
    group: view.ownGroups.find(({ groupId }) => groupId === RAISED_DECK_STAIR_WALKER_ID)!,
    position: view.ownEntities.find(({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID)!
      .positionMeters,
    support: view.ownSurfaceAssignments!.find(
      ({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID,
    )!.supportId,
  };
}

function until(battle: BattleSession, condition: (state: ReturnType<typeof read>) => boolean) {
  const deadline = battle.tick + 1_000;
  while (battle.tick < deadline) {
    battle.advanceTicks(1);
    const state = read(battle);
    if (condition(state)) return state;
  }
  throw new Error(
    `Walker did not reach checkpoint by tick ${battle.tick}: ${JSON.stringify(read(battle))}`,
  );
}

function exactReplay(battle: BattleSession) {
  const trace = battle.exportTrace();
  const replay = replayTrace(trace);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

describe('Raised Deck tagged waypoints', () => {
  it.each(['queued stops', 'direct suffix'])(
    'visits the same coordinates on the deck and floor using %s',
    (method) => {
      const battle = new BattleSession(battleId, createRaisedDeckWaypointsScenario());
      try {
        const finalRef =
          method === 'queued stops'
            ? { commandId: 'floor', index: 0 }
            : { commandId: 'deck', index: 1 };
        if (method === 'queued stops') {
          expect(
            submit(battle, 'deck', { kind: 'queue-waypoint', waypoint: upstairs }).status,
          ).toBe('accepted');
          expect(
            submit(battle, 'floor', { kind: 'queue-waypoint', waypoint: downstairs }).status,
          ).toBe('accepted');
        } else {
          expect(
            submit(battle, 'deck', {
              kind: 'move',
              destinationMeters: RAISED_DECK_DESTINATION,
              destinationSurfaceId: upstairs.surfaceId,
              remainingWaypointsMeters: [downstairs],
            }).status,
          ).toBe('accepted');
        }
        expect(battle.tick).toBe(0);
        battle.advanceTicks(1);
        let previous = read(battle);
        expect(
          parseFactionObservation(battle.observe('reed', false, true)).ownSurfaceAssignments,
        ).toHaveLength(2);
        expect(read(battle).group).toMatchObject({
          movement: { commandId: 'deck' },
          moveWaypointRefs: [{ commandId: 'deck', index: 0 }, finalRef],
        });
        const transitions = [previous.support];
        let deckStop = false;
        const floor = until(battle, (state) => {
          expect(
            Math.hypot(
              state.position.x - previous.position.x,
              state.position.y - previous.position.y,
              state.position.z - previous.position.z,
            ),
          ).toBeLessThan(0.15);
          if (state.support !== previous.support) transitions.push(state.support);
          previous = state;
          if (
            state.support === upstairs.surfaceId &&
            state.position.z === 0 &&
            state.position.x === 0
          ) {
            if (!deckStop)
              expect(state.group).toMatchObject({
                activeOrder: { destinationSurfaceId: downstairs.surfaceId },
                movement: { commandId: 'deck' },
                moveWaypointRefs: [finalRef],
              });
            deckStop = true;
          }
          return state.group.movement?.status === 'arrived';
        });
        expect(deckStop).toBe(true);
        expect(transitions).toEqual([
          downstairs.surfaceId,
          RAISED_DECK_STAIRS_ID,
          upstairs.surfaceId,
          RAISED_DECK_STAIRS_ID,
          downstairs.surfaceId,
        ]);
        expect(floor.position).toEqual({ x: 0, y: 0, z: 0 });
        expect(floor.group.movement?.commandId).toBe('deck');
        exactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
  );

  it('holds on the stairs, resumes a queue, holds near the upper landing and edits the new queue', () => {
    const scenario = createRaisedDeckWaypointsScenario();
    const geometry = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
      false,
      undefined,
      undefined,
      'stair-landing',
    );
    const battle = new BattleSession(battleId, scenario);
    try {
      expect(submit(battle, 'climb', { kind: 'queue-waypoint', waypoint: upstairs }).status).toBe(
        'accepted',
      );
      until(battle, ({ support, position }) => support === RAISED_DECK_STAIRS_ID && position.y > 1);
      expect(submit(battle, 'hold-on-stairs', { kind: 'hold' }).status).toBe('accepted');
      battle.advanceTicks(1);
      const stairs = read(battle);
      battle.advanceTicks(3);
      expect(read(battle)).toEqual(stairs);
      expect(
        submit(battle, 'resume-climb', { kind: 'queue-waypoint', waypoint: upstairs }).status,
      ).toBe('accepted');
      const edge = until(
        battle,
        ({ support, position }) =>
          support === upstairs.surfaceId && position.z < -3 + CHARACTER_RADIUS_METERS,
      );
      expect(
        geometry.supportPose(upstairs.surfaceId, edge.position, CHARACTER_RADIUS_METERS),
      ).toBeUndefined();
      expect(submit(battle, 'hold-at-landing', { kind: 'hold' }).status).toBe('accepted');
      battle.advanceTicks(2);
      expect(read(battle).position).toEqual(edge.position);
      expect(
        submit(battle, 'deck-after-hold', { kind: 'queue-waypoint', waypoint: upstairs }).status,
      ).toBe('accepted');
      expect(
        submit(battle, 'invalid-edge-stop', {
          kind: 'queue-waypoint',
          waypoint: { x: 0, z: -3, surfaceId: upstairs.surfaceId },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
      expect(
        submit(battle, 'return-floor', { kind: 'queue-waypoint', waypoint: downstairs }).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      expect(read(battle).group.moveWaypointRefs).toEqual([
        { commandId: 'deck-after-hold', index: 0 },
        { commandId: 'return-floor', index: 0 },
      ]);
      expect(
        submit(battle, 'skip-deck-stop', {
          kind: 'remove-waypoint',
          target: { commandId: 'deck-after-hold', index: 0 },
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      expect(read(battle).group.moveWaypointRefs).toEqual([
        { commandId: 'return-floor', index: 0 },
      ]);
      const final = until(battle, ({ group }) => group.movement?.status === 'arrived');
      expect(final).toMatchObject({
        position: { x: 0, y: 0, z: 0 },
        support: downstairs.surfaceId,
        group: { movement: { commandId: 'deck-after-hold' } },
      });
      exactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('can reverse a descent from a radius-safe centerline after an off-center deck stop', () => {
    const battle = new BattleSession(battleId, createRaisedDeckWaypointsScenario());
    try {
      expect(
        submit(battle, 'off-center-stop', {
          kind: 'queue-waypoint',
          waypoint: { ...upstairs, x: 1.6 },
        }).status,
      ).toBe('accepted');
      expect(
        submit(battle, 'descend', { kind: 'queue-waypoint', waypoint: downstairs }).status,
      ).toBe('accepted');
      until(
        battle,
        ({ position, support }) =>
          support === upstairs.surfaceId && position.x === 1.6 && position.z === 0,
      );
      const threshold = until(
        battle,
        ({ position, support }) =>
          support === upstairs.surfaceId && position.z < -3 + CHARACTER_RADIUS_METERS,
      );
      expect(threshold.position.x).toBe(0);
      expect(submit(battle, 'hold-before-descent', { kind: 'hold' }).status).toBe('accepted');
      battle.advanceTicks(1);
      expect(read(battle).position).toEqual(threshold.position);
      expect(
        submit(battle, 'reverse-to-deck', {
          kind: 'queue-waypoint',
          waypoint: { ...upstairs, x: -1 },
        }).status,
      ).toBe('accepted');
      const arrived = until(battle, ({ group, support }) => {
        expect(support).toBe(upstairs.surfaceId);
        return group.movement?.status === 'arrived';
      });
      expect(arrived.position).toEqual({ x: -1, y: 3, z: 0 });
      exactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('keeps the shared stair reservation during Hold until the occupant reaches the deck', () => {
    const scenario = createRaisedDeckWaypointsScenario();
    const other = scenario.entities.find(
      ({ entityId }) => entityId === RAISED_DECK_HILL_OBSERVER_ID,
    )!;
    other.positionMeters = { x: -1.5, y: 3, z: 0 };
    scenario.surfaceAssignments!.find(({ entityId }) => entityId === other.entityId)!.supportId =
      upstairs.surfaceId;
    const battle = new BattleSession(battleId, scenario);
    try {
      const deck = { ...upstairs, x: 1.5 };
      expect(submit(battle, 'reed-climb', { kind: 'queue-waypoint', waypoint: deck }).status).toBe(
        'accepted',
      );
      until(battle, ({ support, position }) => support === RAISED_DECK_STAIRS_ID && position.y > 1);
      expect(submit(battle, 'reed-hold', { kind: 'hold' }).status).toBe('accepted');
      expect(
        submit(
          battle,
          'hill-descend',
          { kind: 'queue-waypoint', waypoint: downstairs },
          'hill',
          other.entityId,
        ).status,
      ).toBe('accepted');
      battle.advanceTicks(20);
      expect(battle.observe('hill').ownGroups[0].movement).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
      expect(battle.observe('hill').ownEntities[0].positionMeters).toEqual(other.positionMeters);
      expect(submit(battle, 'reed-resume', { kind: 'queue-waypoint', waypoint: deck }).status).toBe(
        'accepted',
      );
      until(battle, () => battle.observe('hill').ownGroups[0].movement?.status === 'arrived');
      expect(battle.observe('hill').ownSurfaceAssignments?.[0].supportId).toBe(
        downstairs.surfaceId,
      );
      expect(battle.observe('hill').ownEntities[0].positionMeters).toEqual({ x: 0, y: 0, z: 0 });
      exactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('rejects transit stops, facing and styled queues atomically and keeps legacy tagged orders rejected', () => {
    const battle = new BattleSession(battleId, createRaisedDeckWaypointsScenario());
    const legacy = new BattleSession(battleId, createRaisedDeckScenario());
    try {
      expect(
        submit(legacy, 'legacy-tag', { kind: 'queue-waypoint', waypoint: upstairs }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      expect(submit(battle, 'deck', { kind: 'queue-waypoint', waypoint: upstairs }).status).toBe(
        'accepted',
      );
      expect(
        submit(battle, 'stairs', {
          kind: 'queue-waypoint',
          waypoint: { x: 0, z: -5, surfaceId: RAISED_DECK_STAIRS_ID },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
      expect(
        submit(battle, 'facing', {
          kind: 'queue-waypoint',
          waypoint: { ...upstairs, facingRadians: 0 },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      expect(
        submit(battle, 'style', {
          kind: 'move',
          style: 'charge',
          destinationMeters: RAISED_DECK_DESTINATION,
          destinationSurfaceId: upstairs.surfaceId,
          remainingWaypointsMeters: [downstairs],
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      battle.advanceTicks(1);
      expect(read(battle).group.moveWaypointRefs).toEqual([{ commandId: 'deck', index: 0 }]);
      exactReplay(legacy);
      exactReplay(battle);
    } finally {
      legacy.dispose();
      battle.dispose();
    }
  });
});
