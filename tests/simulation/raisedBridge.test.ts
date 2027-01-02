import { describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseScenario,
  type CommandOrder,
  type GroundPointMeters,
  type MoveWaypoint,
  type PositionMeters,
} from '../../packages/contracts/src/index.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import {
  createRaisedBridgeScenario,
  RAISED_BRIDGE_DECK_DESTINATION,
  RAISED_BRIDGE_GROUND_ID,
  RAISED_BRIDGE_NORTH_DESTINATION,
  RAISED_BRIDGE_NORTH_RAMP_ID,
  RAISED_BRIDGE_PLATFORM_ID,
  RAISED_BRIDGE_SOUTH_DESTINATION,
  RAISED_BRIDGE_SOUTH_RAMP_ID,
  RAISED_BRIDGE_WALKER_ID,
} from '../../packages/simulation/src/raisedBridgeScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { OVERLAP_RAMP_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';

const BATTLE_ID = 'raised-bridge-test';

function submit(
  battle: BattleSession,
  commandId: string,
  order: CommandOrder,
  groupId: string = RAISED_BRIDGE_WALKER_ID,
) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  });
}

function move(destinationSurfaceId: string, destinationMeters: GroundPointMeters): CommandOrder {
  return { kind: 'move', destinationSurfaceId, destinationMeters };
}

function walker(battle: BattleSession) {
  const observation = battle.observe('reed');
  return {
    position: observation.ownEntities[0].positionMeters,
    support: observation.ownSurfaceAssignments![0].supportId,
    movement: observation.ownGroups[0].movement?.status,
  };
}

function advanceUntil(
  battle: BattleSession,
  condition: (state: ReturnType<typeof walker>) => boolean,
  onStep?: (from: ReturnType<typeof walker>, to: ReturnType<typeof walker>) => void,
) {
  const limit = battle.tick + 1_500;
  let previous = walker(battle);
  while (battle.tick < limit) {
    battle.advanceTicks(1);
    const current = walker(battle);
    onStep?.(previous, current);
    if (condition(current)) return current;
    previous = current;
  }
  throw new Error(
    `The walker failed to reach the checkpoint by tick ${battle.tick}: ${JSON.stringify(previous)}`,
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

function raisedBridgeGeometry() {
  const scenario = createRaisedBridgeScenario();
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const geometry = new WalkableStructureGeometry(
    scenario.walkableStructure!,
    scenario.arenaBoundsMeters,
    true,
    undefined,
    terrain,
  );
  return { terrain, geometry };
}

function flight(
  terrain: TerrainModel,
  geometry: WalkableStructureGeometry,
  positionMeters: PositionMeters,
  velocityMetersPerSecond: PositionMeters,
  ticks: number,
) {
  const system = new ProjectileSystem();
  system.launch([
    {
      projectileId: 'bridge-probe-arrow',
      arrowProfileId: 'norse-iron-arrow',
      releasedTick: 0,
      positionMeters,
      velocityMetersPerSecond,
      shooterId: 'probe-archer',
      factionId: 'reed',
      sequence: 1,
    },
  ]);
  for (let tick = 1; tick <= ticks && system.observe().length > 0; tick += 1)
    system.advance(tick, [], new Map(), geometry.solids, terrain.bounds, terrain);
  return system.recentEvents().find(({ kind }) => kind === 'impact');
}

describe('raised bridge over a fordable river', () => {
  it('scopes two ramps and public terrain to the new scenario and faction observation', () => {
    const scenario = createRaisedBridgeScenario();
    expect(parseScenario(scenario).walkableStructure?.stairs).toHaveLength(2);

    const legacy = { ...scenario, rulesetId: OVERLAP_RAMP_RULESET_ID };
    expect(() => parseScenario(legacy)).toThrow();
    const [south, north] = scenario.walkableStructure!.stairs;
    const oneLink = { ...scenario.walkableStructure!, stairs: [south] };
    expect(() => parseScenario({ ...scenario, walkableStructure: oneLink })).toThrow();
    const wrongKind = { ...north, surfaceKind: undefined, stepCount: 12 };
    const stairs = { ...scenario.walkableStructure!, stairs: [south, wrongKind] };
    expect(() => parseScenario({ ...scenario, walkableStructure: stairs })).toThrow();

    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      const observation = parseFactionObservation(battle.observe('reed'));
      expect(observation.walkableStructure?.stairs).toHaveLength(2);
      expect(observation.ownSurfaceAssignments).toEqual([
        { entityId: RAISED_BRIDGE_WALKER_ID, supportId: RAISED_BRIDGE_GROUND_ID },
      ]);
      expect(() => parseFactionObservation({ ...observation, terrain: undefined })).toThrow();
      expect(() =>
        parseFactionObservation({ ...observation, walkableStructure: oneLink }),
      ).toThrow();
      expect(() =>
        parseFactionObservation({ ...observation, rulesetId: OVERLAP_RAMP_RULESET_ID }),
      ).toThrow();
    } finally {
      battle.dispose();
    }
  });

  it('rejects initial footprints in the channel and a second warrior in a crossing group', () => {
    const flooded = createRaisedBridgeScenario();
    flooded.entities[0].positionMeters = { x: -6, y: -1.65, z: 0 };
    expect(() => new BattleSession(BATTLE_ID, flooded)).toThrow(/footprint|support/i);

    const paired = createRaisedBridgeScenario();
    const partner = structuredClone(paired.entities[0]);
    partner.entityId = 'reed-bridge-partner';
    partner.positionMeters.x -= 0.9;
    paired.entities.push(partner);
    paired.groups[0].memberIds.push(partner.entityId);
    paired.surfaceAssignments!.push({
      entityId: partner.entityId,
      supportId: RAISED_BRIDGE_GROUND_ID,
    });
    expect(() => new BattleSession(BATTLE_ID, paired)).toThrow(/singleton/i);
  });

  it.each([
    {
      name: 'northbound',
      start: RAISED_BRIDGE_SOUTH_DESTINATION,
      departureRamp: RAISED_BRIDGE_SOUTH_RAMP_ID,
      arrivalRamp: RAISED_BRIDGE_NORTH_RAMP_ID,
      finish: RAISED_BRIDGE_NORTH_DESTINATION,
    },
    {
      name: 'southbound',
      start: RAISED_BRIDGE_NORTH_DESTINATION,
      departureRamp: RAISED_BRIDGE_NORTH_RAMP_ID,
      arrivalRamp: RAISED_BRIDGE_SOUTH_RAMP_ID,
      finish: RAISED_BRIDGE_SOUTH_DESTINATION,
    },
  ])(
    'crosses $name over a deep river with both ramps and a stop on the deck',
    ({ start, departureRamp, arrivalRamp, finish }) => {
      const scenario = createRaisedBridgeScenario('blocked-ford');
      scenario.entities[0].positionMeters = { ...start, y: 0 };
      scenario.walkableStructure!.stairs.reverse();
      const battle = new BattleSession(BATTLE_ID, scenario);
      const supports = new Set([RAISED_BRIDGE_GROUND_ID]);
      const record = (_: ReturnType<typeof walker>, next: ReturnType<typeof walker>) => {
        supports.add(next.support);
        if (next.support === RAISED_BRIDGE_PLATFORM_ID) expect(next.position.y).toBe(2.5);
      };
      try {
        expect(submit(battle, 'blocked-ford', move(RAISED_BRIDGE_GROUND_ID, finish))).toMatchObject(
          {
            status: 'rejected',
            reason: 'impassable-terrain',
          },
        );
        expect(
          submit(
            battle,
            'ascend-near-ramp',
            move(RAISED_BRIDGE_PLATFORM_ID, RAISED_BRIDGE_DECK_DESTINATION),
          ).status,
        ).toBe('accepted');
        expect(advanceUntil(battle, ({ movement }) => movement === 'arrived', record)).toEqual({
          position: { ...RAISED_BRIDGE_DECK_DESTINATION, y: 2.5 },
          support: RAISED_BRIDGE_PLATFORM_ID,
          movement: 'arrived',
        });
        expect([...supports]).toEqual([
          RAISED_BRIDGE_GROUND_ID,
          departureRamp,
          RAISED_BRIDGE_PLATFORM_ID,
        ]);
        expect(
          submit(battle, 'descend-far-ramp', move(RAISED_BRIDGE_GROUND_ID, finish)).status,
        ).toBe('accepted');
        expect(advanceUntil(battle, ({ movement }) => movement === 'arrived', record)).toEqual({
          position: { ...finish, y: 0 },
          support: RAISED_BRIDGE_GROUND_ID,
          movement: 'arrived',
        });
        expect([...supports]).toEqual([
          RAISED_BRIDGE_GROUND_ID,
          departureRamp,
          RAISED_BRIDGE_PLATFORM_ID,
          arrivalRamp,
        ]);
        expectExactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
    25_000,
  );

  it('uses the shallow ford for a ground order and refuses the deep bed', () => {
    const scenario = createRaisedBridgeScenario();
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const battle = new BattleSession(BATTLE_ID, scenario);
    let greatestDepth = 0;
    let midstreamX: number | undefined;
    try {
      expect(
        submit(
          battle,
          'walk-under-deck',
          move(RAISED_BRIDGE_GROUND_ID, RAISED_BRIDGE_DECK_DESTINATION),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
      expect(
        submit(battle, 'ford', move(RAISED_BRIDGE_GROUND_ID, RAISED_BRIDGE_NORTH_DESTINATION))
          .status,
      ).toBe('accepted');
      const final = advanceUntil(
        battle,
        ({ movement }) => movement === 'arrived',
        (previous, current) => {
          expect(current.support).toBe(RAISED_BRIDGE_GROUND_ID);
          const sample = terrain.sample(current.position)!;
          expect(current.position.y).toBeCloseTo(sample.heightMeters, 8);
          expect(
            terrain.inspectSweep(
              { from: previous.position, to: current.position },
              INFANTRY_TRAVERSAL_PROFILE,
            ).traversable,
          ).toBe(true);
          greatestDepth = Math.max(greatestDepth, sample.waterDepthMeters);
          if (previous.position.z < 0 && current.position.z >= 0) midstreamX = current.position.x;
        },
      );
      expect(final.position).toEqual({ ...RAISED_BRIDGE_NORTH_DESTINATION, y: 0 });
      expect(midstreamX).toBeGreaterThan(4);
      expect(midstreamX).toBeLessThan(8);
      expect(greatestDepth).toBeCloseTo(0.32, 7);
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  }, 25_000);

  it.each(['queued stops', 'tagged Move suffix'] as const)(
    'crosses a blocked ford in one run using %s and stable waypoint identities',
    (orderForm) => {
      const battle = new BattleSession(BATTLE_ID, createRaisedBridgeScenario('blocked-ford'));
      const deck = { ...RAISED_BRIDGE_DECK_DESTINATION, surfaceId: RAISED_BRIDGE_PLATFORM_ID };
      const bank = { ...RAISED_BRIDGE_NORTH_DESTINATION, surfaceId: RAISED_BRIDGE_GROUND_ID };
      const firstRef = { commandId: 'deck', index: 0 };
      const finalRef =
        orderForm === 'queued stops'
          ? { commandId: 'bank', index: 0 }
          : { commandId: 'deck', index: 1 };
      const removeDeck = { kind: 'remove-waypoint', target: firstRef } as const;
      const observeGroup = () =>
        parseFactionObservation(battle.observe('reed', false, true)).ownGroups[0];
      const supports = new Set([RAISED_BRIDGE_GROUND_ID]);

      try {
        if (orderForm === 'queued stops') {
          expect(submit(battle, 'deck', { kind: 'queue-waypoint', waypoint: deck }).status).toBe(
            'accepted',
          );
          expect(submit(battle, 'bank', { kind: 'queue-waypoint', waypoint: bank }).status).toBe(
            'accepted',
          );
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
        expect(submit(battle, 'remove-deck-while-paused', removeDeck)).toMatchObject({
          status: 'rejected',
          reason: 'impassable-terrain',
        });
        battle.advanceTicks(1);
        const installed = observeGroup();
        expect(installed).toMatchObject({
          activeOrder: {
            destinationSurfaceId: RAISED_BRIDGE_PLATFORM_ID,
            remainingWaypointsMeters: [bank],
          },
          movement: { commandId: 'deck' },
          moveWaypointRefs: [firstRef, finalRef],
        });
        expect(submit(battle, 'remove-active-deck', removeDeck)).toMatchObject({
          status: 'rejected',
          reason: 'impassable-terrain',
        });
        expect(observeGroup()).toEqual(installed);

        let visitedDeckStop = false;
        const final = advanceUntil(
          battle,
          ({ movement }) => movement === 'arrived',
          (_, next) => {
            supports.add(next.support);
            if (next.support === RAISED_BRIDGE_PLATFORM_ID && next.position.z === deck.z) {
              const group = observeGroup();
              visitedDeckStop = true;
              expect(next.position).toEqual({ ...RAISED_BRIDGE_DECK_DESTINATION, y: 2.5 });
              expect(group).toMatchObject({
                activeOrder: { destinationSurfaceId: RAISED_BRIDGE_GROUND_ID },
                movement: { commandId: 'deck' },
                moveWaypointRefs: [finalRef],
              });
            }
          },
        );
        expect(visitedDeckStop).toBe(true);
        expect([...supports]).toEqual([
          RAISED_BRIDGE_GROUND_ID,
          RAISED_BRIDGE_SOUTH_RAMP_ID,
          RAISED_BRIDGE_PLATFORM_ID,
          RAISED_BRIDGE_NORTH_RAMP_ID,
        ]);
        expect(final.position).toEqual({ ...RAISED_BRIDGE_NORTH_DESTINATION, y: 0 });
        expect(observeGroup().movement?.commandId).toBe('deck');
        expectExactReplay(battle);
      } finally {
        battle.dispose();
      }
    },
    25_000,
  );

  it('can remove the deck before departure when the resulting route can use the shallow ford', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeScenario());
    const queue = (id: string, waypoint: MoveWaypoint) =>
      submit(battle, id, { kind: 'queue-waypoint', waypoint });
    try {
      expect(
        submit(
          battle,
          'legacy-to-deck',
          move(RAISED_BRIDGE_PLATFORM_ID, RAISED_BRIDGE_DECK_DESTINATION),
        ).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      expect(battle.observe('reed', false, true).ownGroups[0].moveWaypointRefs).toBeUndefined();
      const removeDeck = {
        kind: 'remove-waypoint',
        target: { commandId: 'legacy-to-deck', index: 0 },
      } as const;
      expect(submit(battle, 'remove-legacy', removeDeck)).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(
        queue('bank', { ...RAISED_BRIDGE_NORTH_DESTINATION, surfaceId: RAISED_BRIDGE_GROUND_ID })
          .status,
      ).toBe('accepted');
      expect(submit(battle, 'remove-deck-after-append', removeDeck).status).toBe('accepted');
      battle.advanceTicks(1);
      expect(battle.observe('reed', false, true).ownGroups[0]).toMatchObject({
        activeOrder: { destinationSurfaceId: RAISED_BRIDGE_GROUND_ID },
        movement: { commandId: 'legacy-to-deck' },
        moveWaypointRefs: [{ commandId: 'bank', index: 0 }],
      });
      expect(
        advanceUntil(
          battle,
          ({ movement }) => movement === 'arrived',
          (_, current) => {
            expect(current.support).toBe(RAISED_BRIDGE_GROUND_ID);
          },
        ).position,
      ).toEqual({ ...RAISED_BRIDGE_NORTH_DESTINATION, y: 0 });
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  }, 25_000);

  it('requires explicit resting support on bridge waypoints and keeps explicit Move as a replacement', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeScenario('blocked-ford'));
    try {
      const deck = { ...RAISED_BRIDGE_DECK_DESTINATION, surfaceId: RAISED_BRIDGE_PLATFORM_ID };
      const bank = { ...RAISED_BRIDGE_NORTH_DESTINATION, surfaceId: RAISED_BRIDGE_GROUND_ID };
      expect(
        submit(battle, 'no-tag', {
          kind: 'queue-waypoint',
          waypoint: RAISED_BRIDGE_DECK_DESTINATION,
        }),
      ).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(
        submit(battle, 'old-suffix', {
          kind: 'move',
          destinationMeters: RAISED_BRIDGE_DECK_DESTINATION,
          destinationSurfaceId: RAISED_BRIDGE_PLATFORM_ID,
          remainingWaypointsMeters: [RAISED_BRIDGE_NORTH_DESTINATION],
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      expect(
        submit(battle, 'ramp-stop', {
          kind: 'queue-waypoint',
          waypoint: { x: -6, z: -7.5, surfaceId: RAISED_BRIDGE_SOUTH_RAMP_ID },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
      expect(submit(battle, 'deck', { kind: 'queue-waypoint', waypoint: deck }).status).toBe(
        'accepted',
      );
      expect(submit(battle, 'bank', { kind: 'queue-waypoint', waypoint: bank }).status).toBe(
        'accepted',
      );
      expect(
        submit(
          battle,
          'replace-crossing',
          move(RAISED_BRIDGE_PLATFORM_ID, RAISED_BRIDGE_DECK_DESTINATION),
        ).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      const group = battle.observe('reed', false, true).ownGroups[0];
      expect(group.moveWaypointRefs).toBeUndefined();
      expect(group.movement?.commandId).toBe('replace-crossing');
      expect(group.activeOrder).toEqual(
        move(RAISED_BRIDGE_PLATFORM_ID, RAISED_BRIDGE_DECK_DESTINATION),
      );
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('lets separate singleton groups ascend opposite ramps in the same tick', () => {
    const scenario = createRaisedBridgeScenario('blocked-ford');
    const partner = structuredClone(scenario.entities[0]);
    partner.entityId = 'reed-north-bridge-walker';
    partner.positionMeters = { ...RAISED_BRIDGE_NORTH_DESTINATION, y: 0 };
    partner.facingRadians = Math.PI;
    scenario.entities.push(partner);
    scenario.groups.push({
      factionId: 'reed',
      groupId: partner.entityId,
      memberIds: [partner.entityId],
      initialFormation: { filesPerRank: 1, facingRadians: partner.facingRadians },
    });
    scenario.surfaceAssignments!.push({
      entityId: partner.entityId,
      supportId: RAISED_BRIDGE_GROUND_ID,
    });

    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(
        submit(battle, 'hold-south-deck', move(RAISED_BRIDGE_PLATFORM_ID, { x: -6, z: -1.8 }))
          .status,
      ).toBe('accepted');
      expect(
        submit(
          battle,
          'hold-north-deck',
          move(RAISED_BRIDGE_PLATFORM_ID, { x: -6, z: 1.8 }),
          partner.entityId,
        ).status,
      ).toBe('accepted');
      let climbedTogether = false;
      while (battle.tick < 500) {
        battle.advanceTicks(1);
        const observation = battle.observe('reed');
        const supports = new Set(
          observation.ownSurfaceAssignments!.map(({ supportId }) => supportId),
        );
        if (supports.has(RAISED_BRIDGE_NORTH_RAMP_ID) && supports.has(RAISED_BRIDGE_SOUTH_RAMP_ID))
          climbedTogether = true;
        if (observation.ownGroups.every(({ movement }) => movement?.status === 'arrived')) break;
      }
      expect(climbedTogether).toBe(true);
      expect(
        battle.observe('reed').ownEntities.map(({ positionMeters }) => positionMeters),
      ).toEqual(
        expect.arrayContaining([
          { x: -6, y: 2.5, z: -1.8 },
          { x: -6, y: 2.5, z: 1.8 },
        ]),
      );
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  });

  it('holds near a landing, reverses on the ramp, and rejoins the deck after a second hold at its edge', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedBridgeScenario());
    const deck = move(RAISED_BRIDGE_PLATFORM_ID, RAISED_BRIDGE_DECK_DESTINATION);
    const hold = (id: string) => {
      const parked = walker(battle);
      expect(submit(battle, id, { kind: 'hold' }).status).toBe('accepted');
      battle.advanceTicks(5);
      expect(walker(battle)).toEqual({ ...parked, movement: 'holding' });
    };
    try {
      expect(submit(battle, 'approach', deck).status).toBe('accepted');
      advanceUntil(
        battle,
        ({ support, position }) => support === RAISED_BRIDGE_GROUND_ID && position.z > -10.3,
      );
      hold('hold-at-toe');
      expect(submit(battle, 'climb-after-hold', deck).status).toBe('accepted');
      advanceUntil(
        battle,
        ({ support, position }) => support === RAISED_BRIDGE_SOUTH_RAMP_ID && position.y >= 1.25,
      );
      hold('hold-mid-ramp');
      expect(
        submit(
          battle,
          'return-from-ramp',
          move(RAISED_BRIDGE_GROUND_ID, RAISED_BRIDGE_SOUTH_DESTINATION),
        ).status,
      ).toBe('accepted');
      expect(advanceUntil(battle, ({ movement }) => movement === 'arrived').position).toEqual({
        ...RAISED_BRIDGE_SOUTH_DESTINATION,
        y: 0,
      });
      expect(submit(battle, 'approach-again', deck).status).toBe('accepted');
      advanceUntil(
        battle,
        ({ support, position }) => support === RAISED_BRIDGE_PLATFORM_ID && position.z < -4.7,
      );
      hold('hold-at-deck-edge');
      expect(submit(battle, 'finish-deck-approach', deck).status).toBe('accepted');
      expect(advanceUntil(battle, ({ movement }) => movement === 'arrived').position).toEqual({
        ...RAISED_BRIDGE_DECK_DESTINATION,
        y: 2.5,
      });
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  }, 25_000);

  it('uses the suspended slab and sloping ramps for sight and projectile contacts', () => {
    const { terrain, geometry } = raisedBridgeGeometry();
    const sight = createBattleVisibilityGeometry(geometry.solids, terrain);
    const across = (y: number, z: number) => sight.blocksVision({ x: -10, y, z }, { x: -2, y, z });
    expect(across(1, 0)).toBe(false);
    expect(across(2.375, 0)).toBe(true);
    expect(across(3, 0)).toBe(false);
    for (const z of [-7.5, 7.5]) {
      expect(across(1.2, z)).toBe(true);
      expect(across(1.3, z)).toBe(false);
    }
    const east = { x: 65, y: 0, z: 0 };
    expect(flight(terrain, geometry, { x: -10, y: 1, z: 0 }, east, 5)).toBeUndefined();
    expect(flight(terrain, geometry, { x: -10, y: 3, z: 0 }, east, 5)).toBeUndefined();
    expect(flight(terrain, geometry, { x: -10, y: 2.375, z: 0 }, east, 5)).toMatchObject({
      result: 'terrain-hit',
      positionMeters: { x: expect.closeTo(-7.5, 6), z: 0 },
    });
    expect(flight(terrain, geometry, { x: -10, y: 1.2, z: 7.5 }, east, 5)).toMatchObject({
      result: 'terrain-hit',
      positionMeters: { x: expect.closeTo(-7.2, 6), z: 7.5 },
    });
    const down = { x: 0, y: -20, z: 0 };
    expect(flight(terrain, geometry, { x: -6, y: 4, z: 0 }, down, 10)).toMatchObject({
      result: 'terrain-hit',
      positionMeters: { x: -6, y: expect.closeTo(2.5, 7), z: 0 },
    });
    expect(flight(terrain, geometry, { x: 6, y: 4, z: 0 }, down, 10)).toMatchObject({
      result: 'terrain-hit',
      positionMeters: { x: 6, y: expect.closeTo(-0.25, 7), z: 0 },
    });
  });

  it('projects a wounded walker’s mark on the dry deck above deep water', () => {
    const scenario = createRaisedBridgeScenario();
    scenario.entities[0].positionMeters = { ...RAISED_BRIDGE_DECK_DESTINATION, y: 2.5 };
    scenario.entities[0].condition!.wounds = [
      { woundId: 'bridge-cut', kind: 'cut', region: 'left-arm', severity: 0.28 },
    ];
    scenario.surfaceAssignments![0].supportId = RAISED_BRIDGE_PLATFORM_ID;
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      battle.advanceTicks(6);
      expect(battle.observe('reed', false, false, true).ownBloodMarks).toEqual([
        { tick: 6, intensity: expect.closeTo(0.28, 8), positionMeters: { x: -6, y: 2.5, z: 0 } },
      ]);
      expect(battle.observe('hill', false, false, true).ownBloodMarks).toEqual([]);
      expectExactReplay(battle);
    } finally {
      battle.dispose();
    }
  });
});
