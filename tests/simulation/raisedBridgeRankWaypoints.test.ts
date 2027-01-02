import { expect, it } from 'vitest';
import {
  parseFactionObservation,
  type CommandOrder,
  type MoveWaypoint,
} from '../../packages/contracts/src/index.js';
import {
  createRaisedBridgeRankWaypointsScenario,
  RAISED_BRIDGE_COMPANY_GROUP_ID,
  RAISED_BRIDGE_GROUND_ID,
  RAISED_BRIDGE_NORTH_RAMP_ID,
  RAISED_BRIDGE_PLATFORM_ID,
  RAISED_BRIDGE_RANK_NORTH_DESTINATION,
  RAISED_BRIDGE_RANK_SOUTH_DESTINATION,
  RAISED_BRIDGE_SOUTH_RAMP_ID,
  RAISED_BRIDGE_WATCH_ID,
} from '../../packages/simulation/src/raisedBridgeScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { supportedSweepsConflict } from '../../packages/simulation/src/surfaceMovement.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  SUPPORTED_BODY_HEIGHT_METERS,
  WalkableStructureGeometry,
} from '../../packages/simulation/src/walkableStructure.js';
import { calculateWaypointRoutePreview } from '../../src/command/routePreview.js';

const battleId = 'raised-bridge-rank-waypoint-test';
const ground = RAISED_BRIDGE_GROUND_ID;
const southRamp = RAISED_BRIDGE_SOUTH_RAMP_ID;
const northRamp = RAISED_BRIDGE_NORTH_RAMP_ID;
const deck = RAISED_BRIDGE_PLATFORM_ID;
const north = { ...RAISED_BRIDGE_RANK_NORTH_DESTINATION, surfaceId: ground };
const south = { ...RAISED_BRIDGE_RANK_SOUTH_DESTINATION, surfaceId: ground };
const nearNorth = { ...north, z: 12 };
const nearSouth = { ...south, z: -12 };
const offsets = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5];

function submit(
  battle: BattleSession,
  commandId: string,
  order: CommandOrder,
  factionId = 'reed',
  groupId = RAISED_BRIDGE_COMPANY_GROUP_ID,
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

function queue(battle: BattleSession, commandId: string, waypoint: MoveWaypoint) {
  return submit(battle, commandId, { kind: 'queue-waypoint', waypoint });
}

function snapshot(battle: BattleSession) {
  const view = battle.observe('reed', false, true);
  const group = view.ownGroups[0];
  return {
    view,
    group,
    members: group.memberIds.map((id) => ({
      support: view.ownSurfaceAssignments!.find(({ entityId }) => entityId === id)!.supportId,
      position: view.ownEntities.find(({ entityId }) => entityId === id)!.positionMeters,
    })),
  };
}

function slots(stop: MoveWaypoint) {
  return offsets.map((x) => ({ support: ground, position: { x: stop.x + x, y: 0, z: stop.z } }));
}

function expectReplay(battle: BattleSession) {
  const trace = battle.exportTrace();
  const replay = replayTrace(trace);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

it.each(['paused queue', 'raw suffix'])(
  'files across and returns using a %s',
  (method) => {
    const scenario = createRaisedBridgeRankWaypointsScenario();
    const raw = method === 'raw suffix';
    if (raw) {
      scenario.entities.find(
        ({ entityId }) => entityId === RAISED_BRIDGE_WATCH_ID,
      )!.positionMeters = slots(north)[0].position;
    }
    const geometry = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
      true,
      undefined,
      new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!),
    );
    const battle = new BattleSession(battleId, scenario);
    try {
      if (raw) {
        expect(
          submit(battle, 'north', {
            kind: 'move',
            destinationSurfaceId: ground,
            destinationMeters: { x: north.x, z: north.z },
            remainingWaypointsMeters: [south],
          }).status,
        ).toBe('accepted');
      } else {
        expect(queue(battle, 'north', north).status).toBe('accepted');
        expect(queue(battle, 'south', south).status).toBe('accepted');
      }
      const finalRef = raw ? { commandId: 'north', index: 1 } : { commandId: 'south', index: 0 };
      expect(battle.tick).toBe(0);
      let previous = snapshot(battle).members;
      const visited = previous.map(({ support }) => [support]);
      let handoff = false;
      let cleared = false;
      for (let tick = 1; tick <= 5200; tick++) {
        battle.advanceTicks(1);
        const { view, group, members } = snapshot(battle);
        if (tick === 1) {
          expect(parseFactionObservation(view).ownGroups[0]).toMatchObject({
            moveWaypointRefs: [{ commandId: 'north', index: 0 }, finalRef],
            movement: { commandId: 'north' },
          });
        }
        if (
          members.filter(({ support }) => support === southRamp).length > 1 ||
          members.filter(({ support }) => support === northRamp).length > 1
        )
          throw new Error(`Overlapping ramp leases at tick ${tick}.`);
        for (const [index, { position, support }] of members.entries()) {
          const pose = geometry.supportPose(support, position);
          if (
            !pose ||
            Math.abs(position.y - pose.y) > 1e-8 ||
            (support === ground && Math.abs(position.z) < 4.5)
          )
            throw new Error(`Unsupported position for file ${index + 1} at tick ${tick}.`);
          if (previous[index].support !== support) visited[index].push(support);
          for (let other = index + 1; other < members.length; other++) {
            if (
              supportedSweepsConflict(
                { from: previous[index].position, to: position },
                { from: previous[other].position, to: members[other].position },
                CHARACTER_RADIUS_METERS * 2,
                SUPPORTED_BODY_HEIGHT_METERS,
              )
            )
              throw new Error(
                `Unsafe sweep between files ${index + 1} and ${other + 1} at tick ${tick}.`,
              );
          }
        }
        if (raw && tick === 2200) {
          expect(group).toMatchObject({
            activeOrder: { destinationMeters: { x: north.x, z: north.z } },
            movement: { status: 'blocked', reason: 'occupied', commandId: 'north' },
            moveWaypointRefs: [{ commandId: 'north', index: 0 }, finalRef],
          });
          expect(
            submit(
              battle,
              'clear-landing',
              {
                kind: 'move',
                destinationSurfaceId: ground,
                destinationMeters: { x: -11, z: north.z },
              },
              'hill',
              RAISED_BRIDGE_WATCH_ID,
            ).status,
          ).toBe('accepted');
          cleared = true;
        }
        if (
          !handoff &&
          group.activeOrder.kind === 'move' &&
          group.activeOrder.destinationMeters.z === south.z
        ) {
          expect(raw ? cleared : true).toBe(true);
          expect(members).toEqual(slots(north));
          expect(group).toMatchObject({
            movement: { status: 'moving', commandId: 'north' },
            moveWaypointRefs: [finalRef],
          });
          handoff = true;
        }
        if (group.movement?.status === 'arrived') break;
        previous = members;
      }
      const final = snapshot(battle);
      expect(handoff).toBe(true);
      expect(final.members).toEqual(slots(south));
      expect(final.group.movement).toMatchObject({ status: 'arrived', commandId: 'north' });
      expect(final.group.moveWaypointRefs).toBeUndefined();
      expect(visited).toEqual(
        visited.map(() => [
          ground,
          southRamp,
          deck,
          northRamp,
          ground,
          northRamp,
          deck,
          southRamp,
          ground,
        ]),
      );
      expectReplay(battle);
    } finally {
      battle.dispose();
    }
  },
  30_000,
);

it('checks edits against the projected preceding footprint and retains refused stops', () => {
  const battle = new BattleSession(battleId, createRaisedBridgeRankWaypointsScenario());
  const preview = (stops: MoveWaypoint[]) =>
    calculateWaypointRoutePreview(snapshot(battle).view, RAISED_BRIDGE_COMPANY_GROUP_ID, stops);
  try {
    const reordered = {
      ...snapshot(battle).view,
      ownEntities: [...snapshot(battle).view.ownEntities].reverse(),
    };
    expect(
      calculateWaypointRoutePreview(reordered, RAISED_BRIDGE_COMPANY_GROUP_ID, [north, nearNorth]),
    ).toEqual(preview([north, nearNorth]));
    expect(preview([nearSouth])?.kind).toBe('formation');
    expect(preview([nearNorth])).toMatchObject({ kind: 'unreachable', blockedWaypointIndex: 0 });
    expect(preview([north, nearNorth])).toMatchObject({
      kind: 'single-file',
      legs: [{ kind: 'single-file' }, { kind: 'formation' }],
    });
    expect(preview([north, nearSouth])).toMatchObject({
      kind: 'unreachable',
      blockedWaypointIndex: 1,
    });
    const deckStop = { x: north.x, z: 0, surfaceId: deck };
    expect(preview([deckStop])).toMatchObject({ kind: 'unreachable', blockedWaypointIndex: 0 });
    for (const [commandId, stop] of [
      ['unsafe-north', nearNorth],
      ['deck', deckStop],
    ] as const) {
      expect(queue(battle, commandId, stop)).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
    }

    expect(queue(battle, 'far-north', north).status).toBe('accepted');
    expect(queue(battle, 'unsafe-return', nearSouth)).toMatchObject({
      status: 'rejected',
      reason: 'impassable-terrain',
    });
    expect(queue(battle, 'near-north', nearNorth).status).toBe('accepted');
    expect(
      submit(battle, 'unsafe-remove', {
        kind: 'remove-waypoint',
        target: { commandId: 'far-north', index: 0 },
      }),
    ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
    expect(battle.tick).toBe(0);
    battle.advanceTicks(1);
    expect(snapshot(battle).group.moveWaypointRefs).toEqual([
      { commandId: 'far-north', index: 0 },
      { commandId: 'near-north', index: 0 },
    ]);
    expect(
      submit(battle, 'safe-remove', {
        kind: 'remove-waypoint',
        target: { commandId: 'near-north', index: 0 },
      }).status,
    ).toBe('accepted');
    battle.advanceTicks(1);
    expect(snapshot(battle).group).toMatchObject({
      movement: { commandId: 'far-north' },
      moveWaypointRefs: [{ commandId: 'far-north', index: 0 }],
    });
    expect(submit(battle, 'hold', { kind: 'hold' }).status).toBe('accepted');
    const beforeHold = snapshot(battle).members;
    battle.advanceTicks(30);
    expect(snapshot(battle)).toMatchObject({
      members: beforeHold,
      group: { movement: { status: 'holding', commandId: 'hold' } },
    });
    expect(snapshot(battle).group.moveWaypointRefs).toBeUndefined();
    expect(queue(battle, 'resumed', north).status).toBe('accepted');
    battle.advanceTicks(1);
    expect(snapshot(battle).group).toMatchObject({
      movement: { commandId: 'resumed' },
      moveWaypointRefs: [{ commandId: 'resumed', index: 0 }],
    });
    expectReplay(battle);
  } finally {
    battle.dispose();
  }
});
