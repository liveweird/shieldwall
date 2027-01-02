import { beforeAll, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseScenario,
  type Command,
  type GroundPointMeters,
  type PositionMeters,
} from '../../packages/contracts/src/index.js';
import { knightsTowerRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import {
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  TOWER_COMPANIES_RECOVERY_RULESET_ID,
  TOWER_COMPANIES_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { supportedSweepsConflict } from '../../packages/simulation/src/surfaceMovement.js';
import { SUPPORTED_BODY_HEIGHT_METERS } from '../../packages/simulation/src/walkableStructure.js';
import { calculateRoutePreview, stairRecoveryUnavailable } from '../../src/command/routePreview.js';

beforeAll(initializeRapier);

const occupiedTick = 4_792;
const reformedTick = 5_233;
const returnTick = 9_394;
const recoveryPoint = { x: -1.75, z: -1.5 };
const courtyard = { x: 0, z: 7 };

function guardedRank(rulesetId: string) {
  const run = knightsTowerRun('guarded-direct');
  const scenario = parseScenario({ ...run.scenario, rulesetId });
  const guards = scenario.entities.filter(({ factionId }) => factionId === 'hill');
  const commands = run.commands!;
  const battle = new BattleSession(run.battleId, scenario, createRapierSpatialQueries);
  function move(
    commandId: string,
    destinationMeters: GroundPointMeters,
    destinationSurfaceId: string,
  ) {
    const command: Command = {
      ...commands[0].command,
      commandId,
      order: { kind: 'move', destinationMeters, destinationSurfaceId },
    };
    return battle.submit('reed', command);
  }
  return { battle, commands, guards, move };
}

function expectExactReplay(battle: BattleSession) {
  const trace = battle.exportTrace();
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

it('reforms the six staged warriors before retrying the stair without displacing either sentry', () => {
  const { battle, commands, guards, move } = guardedRank(TOWER_COMPANIES_RECOVERY_RULESET_ID);
  let friendlySweeps = 0;
  let guardSweeps = 0;
  let maximumStairOccupancy = 0;
  const descended = new Set<string>();
  const conflicts = (
    from: PositionMeters,
    to: PositionMeters,
    otherFrom: PositionMeters,
    otherTo: PositionMeters,
  ) =>
    supportedSweepsConflict(
      { from, to },
      { from: otherFrom, to: otherTo },
      2 * CHARACTER_RADIUS_METERS,
      SUPPORTED_BODY_HEIGHT_METERS,
    );
  let previous = battle.observe('reed').ownEntities;
  let entered = false;

  function advance(toTick: number) {
    while (battle.tick < toTick) {
      battle.advanceTicks(1);
      const view = battle.observe('reed');
      const onStair = view.ownSurfaceAssignments!.filter(
        ({ supportId }) => supportId === RAISED_DECK_STAIRS_ID,
      );
      maximumStairOccupancy = Math.max(maximumStairOccupancy, onStair.length);
      if (battle.tick > reformedTick) {
        for (const { entityId } of onStair) descended.add(entityId);
        if (onStair.length && !entered) {
          entered = true;
          expect(battle.tick).toBe(5_754);
          expect(
            move('cannot-abort-on-stair', recoveryPoint, RAISED_DECK_PLATFORM_ID),
          ).toMatchObject({
            status: 'rejected',
            reason: 'unsupported-order',
          });
        }
      }
      for (const [index, member] of view.ownEntities.entries()) {
        const from = previous[index].positionMeters;
        const to = member.positionMeters;
        for (const { entityId, positionMeters } of guards) {
          guardSweeps++;
          if (conflicts(from, to, positionMeters, positionMeters))
            throw new Error(`${member.entityId} crossed ${entityId} at tick ${battle.tick}.`);
        }
        for (let other = index + 1; other < previous.length; other++) {
          friendlySweeps++;
          if (
            conflicts(
              from,
              to,
              previous[other].positionMeters,
              view.ownEntities[other].positionMeters,
            )
          )
            throw new Error(`${member.entityId} overlapped a friendly at tick ${battle.tick}.`);
        }
      }
      previous = view.ownEntities;
    }
  }

  const ids = battle.observe('reed').ownGroups[0].memberIds;
  function expectSlots(destination: GroundPointMeters, supportId: string) {
    const view = battle.observe('reed');
    const [group] = view.ownGroups;
    expect(group.memberIds).toEqual(ids);
    expect(group.revision).toBe(1);
    expect(group.movement).toMatchObject({ status: 'arrived', changedTick: battle.tick });
    for (const [index, entityId] of ids.entries()) {
      const position = view.ownEntities.find(
        (entity) => entity.entityId === entityId,
      )!.positionMeters;
      expect(position.x).toBeCloseTo(destination.x + (0.5 - (index % 2)) * 0.9, 8);
      expect(position.z).toBeCloseTo(destination.z + (Math.floor(index / 2) - 1) * 0.9, 8);
      expect(view.ownSurfaceAssignments).toContainEqual({ entityId, supportId });
    }
  }

  try {
    for (const { receivedTick, command } of commands) {
      advance(receivedTick);
      expect(battle.submit('reed', command).status).toBe('accepted');
    }
    advance(occupiedTick);
    const blocked = parseFactionObservation(battle.observe('reed'));
    expect(blocked.ownGroups[0].stairRecovery).toEqual({
      sourceSupportId: RAISED_DECK_PLATFORM_ID,
      available: true,
    });
    expect(battle.observe('hill').ownGroups.every(({ stairRecovery }) => !stairRecovery)).toBe(
      true,
    );
    expect(blocked.ownGroups[0].movement).toMatchObject({
      status: 'blocked',
      reason: 'occupied',
      changedTick: occupiedTick,
    });
    expect(
      blocked.ownSurfaceAssignments!.every(
        ({ supportId }) => supportId === RAISED_DECK_PLATFORM_ID,
      ),
    ).toBe(true);
    expect(move('invalid-recovery', { x: -2.5, z: -1.5 }, RAISED_DECK_PLATFORM_ID)).toMatchObject({
      status: 'rejected',
      reason: 'impassable-terrain',
    });
    expect(battle.observe('reed')).toEqual(blocked);

    const reversedView = { ...blocked, ownEntities: [...blocked.ownEntities].reverse() };
    const preview = calculateRoutePreview(
      reversedView,
      blocked.ownGroups[0].groupId,
      recoveryPoint,
      RAISED_DECK_PLATFORM_ID,
    )!;
    expect(preview.kind).toBe('formation');
    expect(preview.destination).toMatchObject({
      ...recoveryPoint,
      supportId: RAISED_DECK_PLATFORM_ID,
    });
    const start = preview.points[0];
    const member = blocked.ownEntities.find(
      ({ positionMeters }) => positionMeters.x === start.x && positionMeters.z === start.z,
    )!;
    const offset = blocked.ownGroups[0].moveDestinationOffsetsMeters![ids.indexOf(member.entityId)];
    expect(preview.points.at(-1)?.x).toBeCloseTo(recoveryPoint.x + offset.x, 8);
    expect(preview.points.at(-1)?.z).toBeCloseTo(recoveryPoint.z + offset.z, 8);

    expect(move('recover-deck-formation', recoveryPoint, RAISED_DECK_PLATFORM_ID)).toMatchObject({
      status: 'accepted',
      executeTick: occupiedTick + 1,
    });
    advance(reformedTick);
    expectSlots(recoveryPoint, RAISED_DECK_PLATFORM_ID);
    expect(move('retry-return', courtyard, RAISED_DECK_GROUND_ID)).toMatchObject({
      status: 'accepted',
    });
    advance(5_753);
    const approaching = parseFactionObservation(battle.observe('reed'));
    const [approachingGroup] = approaching.ownGroups;
    expect(approachingGroup.stairRecovery).toEqual({
      sourceSupportId: RAISED_DECK_PLATFORM_ID,
      available: false,
    });
    expect(stairRecoveryUnavailable(approachingGroup, RAISED_DECK_PLATFORM_ID)).toBeDefined();
    expect(stairRecoveryUnavailable(approachingGroup, RAISED_DECK_GROUND_ID)).toBeUndefined();
    expect(
      calculateRoutePreview(
        approaching,
        approachingGroup.groupId,
        recoveryPoint,
        RAISED_DECK_PLATFORM_ID,
      )?.kind,
    ).toBe('unreachable');
    expect(
      battle
        .observe('reed')
        .ownSurfaceAssignments!.every(({ supportId }) => supportId === RAISED_DECK_PLATFORM_ID),
    ).toBe(true);
    expect(
      move('cannot-abort-at-stair-entry', recoveryPoint, RAISED_DECK_PLATFORM_ID),
    ).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    advance(returnTick);
    expectSlots(courtyard, RAISED_DECK_GROUND_ID);
    expect(descended).toEqual(new Set(ids));
    expect(maximumStairOccupancy).toBe(1);
    expect(friendlySweeps).toBe(returnTick * 15);
    expect(guardSweeps).toBe(returnTick * 12);
    expect(battle.observe('hill').ownEntities.map(({ positionMeters }) => positionMeters)).toEqual(
      guards.map(({ positionMeters }) => positionMeters),
    );
    expect(battle.exportTrace().build).toBe(TOWER_COMPANIES_RECOVERY_RULESET_ID);
    expectExactReplay(battle);
  } finally {
    battle.dispose();
  }
}, 145_000);

it('holds the original staging geometry and accepts recovery from that held stage', () => {
  const { battle, commands, move } = guardedRank(TOWER_COMPANIES_RECOVERY_RULESET_ID);
  try {
    for (const { receivedTick, command } of commands) {
      battle.advanceTicks(receivedTick - battle.tick);
      expect(battle.submit('reed', command).status).toBe('accepted');
    }
    battle.advanceTicks(occupiedTick - battle.tick);
    const staged = battle.observe('reed').ownEntities.map(({ positionMeters }) => positionMeters);
    const hold: Command = {
      ...commands[0].command,
      commandId: 'hold-stage',
      order: { kind: 'hold' },
    };
    expect(battle.submit('reed', hold).status).toBe('accepted');
    battle.advanceTicks(15);
    const held = battle.observe('reed');
    expect(held.ownGroups[0].movement).toMatchObject({
      status: 'holding',
      commandId: 'hold-stage',
    });
    expect(held.ownEntities.map(({ positionMeters }) => positionMeters)).toEqual(staged);
    expect(move('recover-held-stage', recoveryPoint, RAISED_DECK_PLATFORM_ID)).toMatchObject({
      status: 'accepted',
    });
    battle.advanceTicks(800);
    const reformed = battle.observe('reed');
    expect(reformed.ownGroups[0].movement).toMatchObject({
      status: 'arrived',
      commandId: 'recover-held-stage',
    });
    expect(
      reformed.ownSurfaceAssignments!.every(
        ({ supportId }) => supportId === RAISED_DECK_PLATFORM_ID,
      ),
    ).toBe(true);
    expect(reformed.ownGroups[0].memberIds).toEqual(held.ownGroups[0].memberIds);
  } finally {
    battle.dispose();
  }
}, 95_000);

it('keeps the original ruleset rejection and exact replay for the blocked descent', () => {
  const { battle, commands, move } = guardedRank(TOWER_COMPANIES_RULESET_ID);
  try {
    for (const { receivedTick, command } of commands) {
      battle.advanceTicks(receivedTick - battle.tick);
      expect(battle.submit('reed', command).status).toBe('accepted');
    }
    battle.advanceTicks(occupiedTick - battle.tick);
    const blocked = battle.observe('reed');
    expect(blocked.ownGroups[0].movement).toMatchObject({ status: 'blocked', reason: 'occupied' });
    expect(blocked.ownGroups[0].moveDestinationOffsetsMeters).toBeUndefined();
    expect(blocked.ownGroups[0].stairRecovery).toBeUndefined();
    expect(move('recover-deck-formation', recoveryPoint, RAISED_DECK_PLATFORM_ID)).toMatchObject({
      status: 'rejected',
      reason: 'unsupported-order',
    });
    expect(battle.observe('reed')).toEqual(blocked);
    expect(battle.exportTrace().build).toBe(TOWER_COMPANIES_RULESET_ID);
    expectExactReplay(battle);
  } finally {
    battle.dispose();
  }
}, 95_000);
