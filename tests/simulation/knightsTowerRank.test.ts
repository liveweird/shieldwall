import { beforeAll, expect, it } from 'vitest';
import {
  parseScenario,
  type GroundPointMeters,
  type PositionMeters,
} from '../../packages/contracts/src/index.js';
import { knightsTowerRun } from '../../packages/simulation/src/headless.js';
import {
  createKnightsTowerRankScenario,
  createKnightsTowerScenario,
  KNIGHTS_TOWER_GUARDED_RANK_SCENARIO_ID,
  KNIGHTS_TOWER_RANK_SCENARIO_ID,
} from '../../packages/simulation/src/knightsTowerScenario.js';
import { obstacleContact } from '../../packages/simulation/src/meleeGeometry.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import {
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { supportedSweepsConflict } from '../../packages/simulation/src/surfaceMovement.js';
import {
  SUPPORTED_BODY_HEIGHT_METERS,
  WalkableStructureGeometry,
} from '../../packages/simulation/src/walkableStructure.js';

beforeAll(initializeRapier);

function crossingX(from: PositionMeters, to: PositionMeters, z: number) {
  if (from.z <= z || to.z > z) return undefined;
  return from.x + ((from.z - z) / (from.z - to.z)) * (to.x - from.x);
}

const rankTrials = [
  {
    variant: 'clear',
    scenarioId: KNIGHTS_TOWER_RANK_SCENARIO_ID,
    stages: [182, 307, 4_511, 8_651],
  },
  {
    variant: 'guarded-staged',
    scenarioId: KNIGHTS_TOWER_GUARDED_RANK_SCENARIO_ID,
    stages: [182, 307, 4_511, 4_540, 8_593],
  },
] as const;

function verifyRoundTrip({ variant, scenarioId, stages }: (typeof rankTrials)[number]) {
  const { battleId, scenario: rawScenario, commands = [], finalTick } = knightsTowerRun(variant);
  const scenario = parseScenario(rawScenario);
  const original = createKnightsTowerScenario();
  expect(scenario.scenarioId).toBe(scenarioId);
  expect(scenario.rulesetId).toBe(original.rulesetId);
  expect(scenario.obstacles).toEqual(original.obstacles);
  expect(scenario.walkableStructure).toEqual(original.walkableStructure);
  const geometry = new WalkableStructureGeometry(
    scenario.walkableStructure!,
    scenario.arenaBoundsMeters,
    true,
    scenario.obstacles,
  );
  // Expand grounded boxes by the warrior's upright envelope, allowing exact tangency.
  const tolerance = 1e-8;
  const radius = CHARACTER_RADIUS_METERS - tolerance;
  const bodyHeight = SUPPORTED_BODY_HEIGHT_METERS - tolerance;
  const wallClearance = scenario.obstacles!.map((wall) => {
    const { minX, maxX, minZ, maxZ } = wall.boundsMeters;
    return {
      ...wall,
      boundsMeters: {
        minX: minX - radius,
        maxX: maxX + radius,
        minZ: minZ - radius,
        maxZ: maxZ + radius,
      },
      baseElevationMeters: (wall.baseElevationMeters ?? 0) - bodyHeight,
      heightMeters: wall.heightMeters + bodyHeight - tolerance,
    };
  });
  const guards = scenario.entities.filter(({ factionId }) => factionId === 'hill');
  if (variant === 'guarded-staged') {
    expect(guards).toEqual(original.entities.filter(({ factionId }) => factionId === 'hill'));
    expect(guards.map(({ positionMeters }) => positionMeters)).toEqual([
      { x: 1.7, y: 3, z: 0 },
      { x: expect.closeTo(0.8, 8), y: 3, z: 0 },
    ]);
    const clear = createKnightsTowerRankScenario();
    expect(scenario.entities.filter(({ factionId }) => factionId === 'reed')).toEqual(
      clear.entities.filter(({ factionId }) => factionId === 'reed'),
    );
    expect(scenario.groups).toEqual(clear.groups);
    expect(scenario.surfaceAssignments).toEqual(clear.surfaceAssignments);
  }
  const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  const gateCrossings = new Set<string>();
  const doorCrossings = new Set<string>();
  const climbed = new Set<string>();
  const descended = new Set<string>();
  let maxStairOccupancy = 0;
  let checkedSweeps = 0;
  let checkedGuardSweeps = 0;

  function observe() {
    const view = battle.observe('reed', false, true);
    const group = view.ownGroups[0];
    return {
      group,
      members: group.memberIds.map((id) => ({
        id,
        position: view.ownEntities.find(({ entityId }) => entityId === id)!.positionMeters,
        support: view.ownSurfaceAssignments!.find(({ entityId }) => entityId === id)!.supportId,
      })),
    };
  }

  function expectSlots(
    members: ReturnType<typeof observe>['members'],
    destination: GroundPointMeters,
  ) {
    expect(members).toHaveLength(6);
    for (const [index, { position }] of members.entries()) {
      expect(position.x).toBeCloseTo(destination.x + (0.5 - (index % 2)) * 0.9, 8);
      expect(position.z).toBeCloseTo(destination.z + (Math.floor(index / 2) - 1) * 0.9, 8);
    }
  }

  try {
    expect(observe().group.formation?.filesPerRank).toBe(2);
    let previous = observe().members;
    for (const [stage, { receivedTick, command }] of commands.entries()) {
      expect(battle.tick).toBe(receivedTick);
      expect(battle.submit('reed', command)).toMatchObject({
        status: 'accepted',
        executeTick: battle.tick + 1,
      });
      while (battle.tick < stages[stage]) {
        battle.advanceTicks(1);
        const { group, members } = observe();
        const onStair = members.filter(({ support }) => support === RAISED_DECK_STAIRS_ID);
        maxStairOccupancy = Math.max(maxStairOccupancy, onStair.length);
        for (const [index, { id, position: to, support }] of members.entries()) {
          const { position: from } = previous[index];
          const pose = geometry.supportPose(support, to);
          if (!pose || Math.abs(to.y - pose.y) > 1e-8)
            throw new Error(`Invalid support for ${id} at tick ${battle.tick}.`);
          if (wallClearance.some((wall) => obstacleContact({ from, to }, wall)))
            throw new Error(`Wall contact for ${id} at tick ${battle.tick}.`);
          for (const guard of guards) {
            checkedGuardSweeps++;
            if (
              supportedSweepsConflict(
                { from, to },
                { from: guard.positionMeters, to: guard.positionMeters },
                CHARACTER_RADIUS_METERS * 2,
                SUPPORTED_BODY_HEIGHT_METERS,
              )
            )
              throw new Error(
                `Overlapping sweeps for ${id} and guard ${guard.entityId} at tick ${battle.tick}.`,
              );
          }
          for (let other = index + 1; other < members.length; other++) {
            checkedSweeps++;
            if (
              supportedSweepsConflict(
                { from, to },
                { from: previous[other].position, to: members[other].position },
                CHARACTER_RADIUS_METERS * 2,
                SUPPORTED_BODY_HEIGHT_METERS,
              )
            )
              throw new Error(
                `Overlapping sweeps for ${id} and ${members[other].id} at tick ${battle.tick}.`,
              );
          }
          const gate = stage === 0 ? crossingX(from, to, 11.95) : undefined;
          if (gate !== undefined) {
            expect(Math.abs(gate)).toBeLessThan(1.6 - CHARACTER_RADIUS_METERS);
            gateCrossings.add(id);
          }
          const door = stage === 1 ? crossingX(from, to, 3.2) : undefined;
          if (door !== undefined) {
            expect(Math.abs(door)).toBeLessThan(1.05 - CHARACTER_RADIUS_METERS);
            doorCrossings.add(id);
          }
          if (support === RAISED_DECK_STAIRS_ID) (stage === 2 ? climbed : descended).add(id);
        }
        previous = members;
        if (group.movement?.status === 'arrived' && battle.tick !== stages[stage])
          throw new Error(`Unexpected early arrival for ${command.commandId} at ${battle.tick}.`);
      }

      const { group, members } = observe();
      expect(group.movement).toMatchObject({
        status: 'arrived',
        commandId: command.commandId,
        changedTick: stages[stage],
      });
      if (command.order.kind !== 'move') throw new Error('Expected an ordinary Move.');
      expect(new Set(members.map(({ support }) => support))).toEqual(
        new Set([command.order.destinationSurfaceId]),
      );
      expectSlots(members, command.order.destinationMeters);
    }

    const settled = observe();
    const memberIds = new Set(settled.group.memberIds);
    for (const traversed of [gateCrossings, doorCrossings, climbed, descended])
      expect(traversed).toEqual(memberIds);
    expect(maxStairOccupancy).toBe(1);
    expect(battle.tick).toBe(finalTick);
    expect(checkedSweeps).toBe(finalTick * 15);
    expect(checkedGuardSweeps).toBe(finalTick * 12);
    expect(settled.group.formation?.filesPerRank).toBe(2);
    expect(
      battle.observe('hill', false, true).ownEntities.map(({ positionMeters }) => positionMeters),
    ).toEqual(guards.map(({ positionMeters }) => positionMeters));

    const trace = battle.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
    } finally {
      replay.dispose();
    }
  } finally {
    battle.dispose();
  }
}

it.each(rankTrials)(
  'files all six through both openings and up and down the stair in $variant',
  verifyRoundTrip,
  120_000,
);

it('blocks direct descent with the stock guard positions before anyone enters the stair', () => {
  const {
    battleId,
    scenario: rawScenario,
    commands = [],
    finalTick,
  } = knightsTowerRun('guarded-direct');
  const battle = new BattleSession(
    battleId,
    parseScenario(rawScenario),
    createRapierSpatialQueries,
  );

  try {
    const arrivals = [182, 307, 4_511];
    for (const [index, { receivedTick, command }] of commands.entries()) {
      expect(battle.tick).toBe(receivedTick);
      expect(battle.submit('reed', command)).toMatchObject({
        status: 'accepted',
        executeTick: receivedTick + 1,
      });
      if (index >= arrivals.length) break;
      battle.advanceTicks(arrivals[index] - receivedTick);
      expect(battle.observe('reed').ownGroups[0].movement).toMatchObject({
        status: 'arrived',
        commandId: command.commandId,
        changedTick: arrivals[index],
      });
    }

    const initial = battle.observe('reed', false, true).ownGroups[0].memberIds;
    for (let tick = battle.tick + 1; tick <= finalTick; tick++) {
      battle.advanceTicks(1);
      const observed = battle.observe('reed', false, true);
      const supports = observed.ownSurfaceAssignments?.map(({ supportId }) => supportId);
      if (
        supports?.length !== initial.length ||
        supports.some((support) => support !== RAISED_DECK_PLATFORM_ID)
      )
        throw new Error(`The company left the deck during the direct descent at tick ${tick}.`);
      if (tick === 4_792)
        expect(observed.ownGroups[0].movement).toMatchObject({
          status: 'blocked',
          reason: 'occupied',
          changedTick: tick,
        });
    }
    expect(battle.observe('reed').ownGroups[0].memberIds).toEqual(initial);
  } finally {
    battle.dispose();
  }
}, 120_000);
