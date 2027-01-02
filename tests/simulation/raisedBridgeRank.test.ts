import { expect, it, vi } from 'vitest';
import {
  parseFactionObservation,
  type CommandOrder,
  type GroundPointMeters,
} from '../../packages/contracts/src/index.js';
import {
  createRaisedBridgeRankScenario,
  RAISED_BRIDGE_COMPANY_GROUP_ID,
  RAISED_BRIDGE_DECK_DESTINATION,
  RAISED_BRIDGE_GROUND_ID,
  RAISED_BRIDGE_NORTH_RAMP_ID,
  RAISED_BRIDGE_PLATFORM_ID,
  RAISED_BRIDGE_RANK_NORTH_DESTINATION,
  RAISED_BRIDGE_RANK_SOUTH_DESTINATION,
  RAISED_BRIDGE_SOUTH_RAMP_ID,
  RAISED_BRIDGE_WATCH_ID,
} from '../../packages/simulation/src/raisedBridgeScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  RAISED_BRIDGE_COMPANIES_RULESET_ID,
  RAISED_BRIDGE_COMPANY_WAYPOINTS_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { supportedSweepsConflict } from '../../packages/simulation/src/surfaceMovement.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  SUPPORTED_BODY_HEIGHT_METERS,
  WalkableStructureGeometry,
} from '../../packages/simulation/src/walkableStructure.js';
import {
  calculateRoutePreview,
  calculateWaypointRoutePreview,
} from '../../src/command/routePreview.js';

const battleId = 'raised-bridge-rank';
const offsets = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5];
const north = RAISED_BRIDGE_RANK_NORTH_DESTINATION;
const south = RAISED_BRIDGE_RANK_SOUTH_DESTINATION;
const ground = RAISED_BRIDGE_GROUND_ID;
const southRamp = RAISED_BRIDGE_SOUTH_RAMP_ID;
const northRamp = RAISED_BRIDGE_NORTH_RAMP_ID;
const deck = RAISED_BRIDGE_PLATFORM_ID;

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

function move(
  destinationMeters: GroundPointMeters,
  destinationSurfaceId = ground,
): Extract<CommandOrder, { kind: 'move' }> {
  return { kind: 'move', destinationSurfaceId, destinationMeters };
}

function observe(battle: BattleSession) {
  const view = battle.observe('reed', false, true);
  const group = view.ownGroups[0];
  const members = group.memberIds.map((id) => ({
    position: view.ownEntities.find(({ entityId }) => entityId === id)!.positionMeters,
    support: view.ownSurfaceAssignments!.find(({ entityId }) => entityId === id)!.supportId,
  }));
  return { view, group, members };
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

it.each([
  { start: south, finish: north, ramps: [southRamp, northRamp], pause: false },
  { start: north, finish: south, ramps: [northRamp, southRamp], pause: true },
])(
  'takes all six across from $start.z to $finish.z on supported sweeps',
  ({ start, finish, ramps, pause }) => {
    const scenario = createRaisedBridgeRankScenario();
    for (const entity of scenario.entities)
      if (entity.factionId === 'reed') entity.positionMeters.z = start.z;
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const geometry = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
      true,
      undefined,
      terrain,
    );
    const battle = new BattleSession(battleId, scenario);
    try {
      const expectedRank = offsets.map((x) => ({
        support: ground,
        position: { x: finish.x + x, y: 0, z: finish.z },
      }));
      expect(submit(battle, 'cross', move(finish)).status).toBe('accepted');
      let previous = observe(battle).members;
      const visited = previous.map(({ support }) => [support]);
      let paused = false;
      let concurrent = false;
      let checkedSweeps = 0;
      let partialArrival = false;
      while (battle.tick < 3600) {
        battle.advanceTicks(1);
        const { group, members } = observe(battle);
        if (
          members.filter(({ support }) => support === southRamp).length > 1 ||
          members.filter(({ support }) => support === northRamp).length > 1
        )
          throw new Error(`Overlapping ramp leases at tick ${battle.tick}.`);
        const movingSupports = members.filter(({ support }) => support !== ground);
        if (new Set(movingSupports.map(({ support }) => support)).size > 1) concurrent = true;
        for (const [index, { position, support }] of members.entries()) {
          // A moving center can touch the seam shared by two supports.
          const pose = geometry.supportPose(support, position);
          if (
            !pose ||
            Math.abs(position.y - pose.y) > 1e-8 ||
            Math.max(Math.abs(position.x), Math.abs(position.z)) >
              scenario.arenaBoundsMeters.maxX - CHARACTER_RADIUS_METERS ||
            (support === ground && Math.abs(position.z) < 4.5)
          )
            throw new Error(`Unsupported position for file ${index + 1} at tick ${battle.tick}.`);
          if (previous[index].support !== support) visited[index].push(support);
          for (let other = index + 1; other < members.length; other++) {
            checkedSweeps++;
            if (
              supportedSweepsConflict(
                { from: previous[index].position, to: position },
                { from: previous[other].position, to: members[other].position },
                CHARACTER_RADIUS_METERS * 2,
                SUPPORTED_BODY_HEIGHT_METERS,
              )
            )
              throw new Error(
                `Unsafe sweep between files ${index + 1} and ${other + 1} at tick ${battle.tick}.`,
              );
          }
        }
        const settled = members.filter(
          ({ position, support }, index) =>
            support === ground &&
            position.x === expectedRank[index].position.x &&
            position.z === finish.z,
        ).length;
        if (settled > 0 && settled < 6) {
          partialArrival = true;
          if (group.movement?.status === 'arrived')
            throw new Error('Rank arrived before its last member.');
        }
        if (group.movement?.status === 'arrived') break;
        previous = members;
        if (pause && !paused && members.some(({ support }) => support === ramps[0])) {
          expect(submit(battle, 'hold', { kind: 'hold' }).status).toBe('accepted');
          battle.advanceTicks(30);
          const held = observe(battle);
          expect(held.group.movement?.status).toBe('holding');
          expect(held.members).toEqual(members);
          expect(submit(battle, 'resume', move(finish)).status).toBe('accepted');
          paused = true;
        }
      }
      const final = observe(battle);
      expect(final.members).toEqual(expectedRank);
      expect(final.group).toMatchObject({
        movement: { status: 'arrived', commandId: pause ? 'resume' : 'cross' },
        moveDestinationOffsetsMeters: offsets.map((x) => ({ x, z: 0 })),
      });
      expect(checkedSweeps).toBeGreaterThan(15 * 1500);
      expect(partialArrival).toBe(true);
      expect(concurrent).toBe(true);
      expect(paused).toBe(pause);
      expect(visited).toEqual(visited.map(() => [ground, ramps[0], deck, ramps[1], ground]));
      expectReplay(battle);
    } finally {
      battle.dispose();
    }
  },
  30_000,
);

it('uses the same observed slot geometry for direct previews and authority, with old caps and no waypoint edits', () => {
  const scenario = createRaisedBridgeRankScenario();
  const battle = new BattleSession(battleId, scenario);
  try {
    const view = parseFactionObservation(observe(battle).view);
    // Faction entity iteration order must not change the preview's member-to-slot mapping.
    const reOrdered = { ...view, ownEntities: [...view.ownEntities].reverse() };
    const plan = calculateRoutePreview(view, RAISED_BRIDGE_COMPANY_GROUP_ID, north, ground);
    expect(plan).toMatchObject({
      kind: 'single-file',
      destination: { ...north, supportId: ground },
      points: expect.arrayContaining([
        expect.objectContaining({ supportId: southRamp }),
        expect.objectContaining({ supportId: northRamp }),
      ]),
    });
    expect(calculateRoutePreview(reOrdered, RAISED_BRIDGE_COMPANY_GROUP_ID, north, ground)).toEqual(
      plan,
    );
    for (const [id, point, support] of [
      ['near-bank', { ...north, z: 12 }, ground],
      ['deck', RAISED_BRIDGE_DECK_DESTINATION, deck],
    ] as const) {
      expect(
        calculateRoutePreview(view, RAISED_BRIDGE_COMPANY_GROUP_ID, point, support)?.kind,
      ).toBe('unreachable');
      expect(submit(battle, id, move(point, support))).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
    }
    const waypoint = { ...north, surfaceId: ground };
    expect(
      calculateWaypointRoutePreview(view, RAISED_BRIDGE_COMPANY_GROUP_ID, [waypoint]),
    ).toBeNull();
    expect(submit(battle, 'queue', { kind: 'queue-waypoint', waypoint })).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    expect(
      submit(battle, 'raw-plan', {
        ...move(north),
        kind: 'move',
        remainingWaypointsMeters: [{ ...south, surfaceId: ground }],
      }),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    expect(submit(battle, 'direct', move(north)).status).toBe('accepted');
  } finally {
    battle.dispose();
  }
  for (const rulesetId of [
    RAISED_BRIDGE_COMPANIES_RULESET_ID,
    RAISED_BRIDGE_COMPANY_WAYPOINTS_RULESET_ID,
  ])
    expect(() => new BattleSession(battleId, { ...scenario, rulesetId })).toThrow(/at most two/);
});

it('waits for occupied outer landing space and finishes after it clears', () => {
  const scenario = createRaisedBridgeRankScenario();
  scenario.entities.find(({ entityId }) => entityId === RAISED_BRIDGE_WATCH_ID)!.positionMeters = {
    x: north.x + offsets[0],
    y: 0,
    z: north.z,
  };
  const battle = new BattleSession(battleId, scenario);
  try {
    expect(submit(battle, 'cross-occupied', move(north)).status).toBe('accepted');
    battle.advanceTicks(2400);
    const blocked = observe(battle);
    expect(blocked.group.movement).toMatchObject({ status: 'blocked', reason: 'occupied' });
    expect(blocked.members[0].position).not.toEqual({ x: north.x + offsets[0], y: 0, z: north.z });
    expect(
      submit(battle, 'clear-landing', move({ x: -11, z: north.z }), 'hill', RAISED_BRIDGE_WATCH_ID)
        .status,
    ).toBe('accepted');
    while (battle.tick < 3600 && observe(battle).group.movement?.status !== 'arrived')
      battle.advanceTicks(1);
    expect(observe(battle).group.movement).toMatchObject({
      status: 'arrived',
      commandId: 'cross-occupied',
    });
    expect(observe(battle).members).toEqual(
      offsets.map((x) => ({
        support: ground,
        position: { x: north.x + x, y: 0, z: north.z },
      })),
    );
    expectReplay(battle);
  } finally {
    battle.dispose();
  }
}, 30_000);

it('reuses rank geometry across detached frames while updating live route origins', () => {
  const battle = new BattleSession(battleId, createRaisedBridgeRankScenario());
  const reset = new BattleSession('restarted-bridge-rank', createRaisedBridgeRankScenario());
  try {
    const initial = observe(battle).view;
    expect(submit(battle, 'cross-for-preview', move(north)).status).toBe('accepted');
    battle.advanceTicks(110);
    const latest = observe(battle).view;
    const rampMember = latest.ownSurfaceAssignments!.find(
      ({ supportId }) => supportId === southRamp,
    )!;
    const rampPosition = latest.ownEntities.find(
      ({ entityId }) => entityId === rampMember.entityId,
    )!.positionMeters;
    expect(latest.terrain).not.toBe(initial.terrain);
    expect(latest.walkableStructure).not.toBe(initial.walkableStructure);

    const route = vi.spyOn(WalkableStructureGeometry.prototype, 'route');
    try {
      expect(
        calculateRoutePreview(initial, RAISED_BRIDGE_COMPANY_GROUP_ID, north, ground)?.kind,
      ).toBe('single-file');
      const geometry = route.mock.contexts[0];
      expect(geometry).toBeInstanceOf(WalkableStructureGeometry);
      route.mockClear();

      expect(
        calculateRoutePreview(latest, RAISED_BRIDGE_COMPANY_GROUP_ID, north, ground)?.kind,
      ).toBe('single-file');
      expect(new Set(route.mock.contexts)).toEqual(new Set([geometry]));
      expect(
        route.mock.calls.some(
          ([origin]) => origin.supportId === southRamp && origin.positionMeters === rampPosition,
        ),
      ).toBe(true);
      route.mockClear();

      expect(
        calculateRoutePreview(reset.observe('reed'), RAISED_BRIDGE_COMPANY_GROUP_ID, north, ground)
          ?.kind,
      ).toBe('single-file');
      expect(route.mock.contexts[0]).not.toBe(geometry);
    } finally {
      route.mockRestore();
    }
  } finally {
    reset.dispose();
    battle.dispose();
  }
});
