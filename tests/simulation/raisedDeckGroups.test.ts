import { describe, expect, it } from 'vitest';
import type { CommandOrder } from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import {
  createRaisedDeckGroupsScenario,
  RAISED_DECK_GROUND_GROUP_ID,
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_HILL_OBSERVER_ID,
  RAISED_DECK_PLATFORM_GROUP_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';

const BATTLE_ID = 'raised-deck-groups-test';

function submit(
  battle: BattleSession,
  groupId: string,
  commandId: string,
  order: CommandOrder,
  factionId = 'reed',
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

function move(destinationSurfaceId: string, x = 0, z = 0): CommandOrder {
  return { kind: 'move', destinationSurfaceId, destinationMeters: { x, z } };
}

function groupState(battle: BattleSession, groupId: string) {
  const observation = battle.observe('reed');
  const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId)!;
  const members = group.memberIds.map((id) =>
    observation.ownEntities.find(({ entityId }) => entityId === id)!,
  );
  return {
    movement: group.movement,
    members,
    positions: members.map(({ positionMeters }) => positionMeters),
    assignments: group.memberIds.map(
      (id) => observation.ownSurfaceAssignments!.find(({ entityId }) => entityId === id)!.supportId,
    ),
  };
}

describe('L10 overlap group movement', () => {
  it('holds one group in place while the other moves, then matches every slot and replays exactly', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedDeckGroupsScenario());
    try {
      expect(
        submit(battle, RAISED_DECK_GROUND_GROUP_ID, 'ground-move', move(RAISED_DECK_GROUND_ID))
          .status,
      ).toBe('accepted');
      expect(
        submit(battle, RAISED_DECK_PLATFORM_GROUP_ID, 'deck-move', move(RAISED_DECK_PLATFORM_ID))
          .status,
      ).toBe('accepted');
      battle.advanceTicks(10);
      expect(groupState(battle, RAISED_DECK_GROUND_GROUP_ID).movement?.status).toBe('moving');
      expect(groupState(battle, RAISED_DECK_PLATFORM_GROUP_ID).movement?.status).toBe('moving');
      const held = groupState(battle, RAISED_DECK_PLATFORM_GROUP_ID);
      submit(battle, RAISED_DECK_PLATFORM_GROUP_ID, 'deck-hold', { kind: 'hold' });
      battle.advanceTicks(80);
      const ground = groupState(battle, RAISED_DECK_GROUND_GROUP_ID);
      const deck = groupState(battle, RAISED_DECK_PLATFORM_GROUP_ID);
      expect(ground.movement?.status).toBe('arrived');
      expect(ground.positions).toEqual([
        { x: -0.5, y: 0, z: -0.5 },
        { x: 0.5, y: 0, z: -0.5 },
        { x: -0.5, y: 0, z: 0.5 },
        { x: 0.5, y: 0, z: 0.5 },
      ]);
      expect(deck.movement?.status).toBe('holding');
      expect(deck.positions).toEqual(held.positions);
      expect(deck.assignments).toEqual(held.assignments);
      submit(battle, RAISED_DECK_PLATFORM_GROUP_ID, 'deck-resume', move(RAISED_DECK_PLATFORM_ID));
      battle.advanceTicks(80);
      const arrived = groupState(battle, RAISED_DECK_PLATFORM_GROUP_ID);
      expect(arrived.movement?.status).toBe('arrived');
      expect(arrived.positions).toEqual(ground.positions.map(({ x, z }) => ({ x, y: 3, z })));
      expect(arrived.assignments).toEqual(Array(4).fill(RAISED_DECK_PLATFORM_ID));
      expect(ground.assignments).toEqual(Array(4).fill(RAISED_DECK_GROUND_ID));
      expect(battle.observe('hill').ownSurfaceAssignments).toEqual([
        { entityId: RAISED_DECK_HILL_OBSERVER_ID, supportId: RAISED_DECK_GROUND_ID },
      ]);
      const trace = battle.exportTrace();
      const replayed = replayTrace(trace);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      battle.dispose();
    }
  });

  it('rejects a centroid that fits when a member slot lacks support or stair clearance', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedDeckGroupsScenario());
    try {
      expect(
        submit(
          battle,
          RAISED_DECK_PLATFORM_GROUP_ID,
          'deck-edge',
          move(RAISED_DECK_PLATFORM_ID, 2.5),
        ),
      ).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(
        submit(
          battle,
          RAISED_DECK_GROUND_GROUP_ID,
          'ground-edge',
          move(RAISED_DECK_GROUND_ID, 11.5),
        ),
      ).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(
        submit(
          battle,
          RAISED_DECK_GROUND_GROUP_ID,
          'stair-footprint',
          move(RAISED_DECK_GROUND_ID, 1.5, -5),
        ),
      ).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(
        submit(battle, RAISED_DECK_GROUND_GROUP_ID, 'ground-to-stair', move(RAISED_DECK_STAIRS_ID)),
      ).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
    } finally {
      battle.dispose();
    }
  });

  it('pauses the whole formation for one same-level blocker, then resumes at the slowest pace', () => {
    const scenario = createRaisedDeckGroupsScenario();
    const observer = scenario.entities.find(
      ({ entityId }) => entityId === RAISED_DECK_HILL_OBSERVER_ID,
    )!;
    observer.positionMeters = { x: -0.5, y: 0, z: 0.15 };
    const wounded = scenario.entities.find(
      ({ entityId }) => entityId === `${RAISED_DECK_GROUND_GROUP_ID}-1`,
    )!;
    wounded.condition!.wounds = [
      { woundId: 'wounded-leg', region: 'left-leg', kind: 'cut', severity: 0.62 },
    ];
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      const start = groupState(battle, RAISED_DECK_GROUND_GROUP_ID);
      const outcome = submit(
        battle,
        RAISED_DECK_GROUND_GROUP_ID,
        'blocked-move',
        move(RAISED_DECK_GROUND_ID),
      );
      expect(outcome).toMatchObject({ status: 'accepted' });
      if (outcome.status !== 'accepted') throw Error('Expected the Move to be accepted.');
      battle.advanceTicks(outcome.executeTick);
      const firstStep = groupState(battle, RAISED_DECK_GROUND_GROUP_ID);
      const allowance =
        characterReadiness(wounded.equipment!, wounded.condition!, wounded.ammunition)
          .movementSpeedMetersPerSecond / scenario.tickHz;
      for (const [index, position] of firstStep.positions.entries()) {
        expect(start.positions[index].z - position.z).toBeCloseTo(allowance, 10);
        expect(position.y).toBe(0);
      }

      battle.advanceTicks(100);
      const blocked = groupState(battle, RAISED_DECK_GROUND_GROUP_ID);
      expect(blocked.movement).toMatchObject({ status: 'blocked', reason: 'occupied' });
      expect(blocked.positions[0].z).toBeGreaterThan(0.15 + CHARACTER_RADIUS_METERS * 2 - 1e-8);
      battle.advanceTicks(10);
      expect(groupState(battle, RAISED_DECK_GROUND_GROUP_ID).positions).toEqual(blocked.positions);
      submit(
        battle,
        observer.entityId,
        'clear-path',
        move(RAISED_DECK_GROUND_ID, -2.5, 0.15),
        'hill',
      );
      battle.advanceTicks(120);
      expect(groupState(battle, RAISED_DECK_GROUND_GROUP_ID).movement).toMatchObject({
        status: 'arrived',
        commandId: 'blocked-move',
      });
      expect(groupState(battle, RAISED_DECK_GROUND_GROUP_ID).positions[0]).toEqual({
        x: -0.5,
        y: 0,
        z: -0.5,
      });
    } finally {
      battle.dispose();
    }
  });

  it('keeps every moving footprint on ground while routing around the stair', () => {
    const scenario = createRaisedDeckGroupsScenario();
    for (const entity of scenario.entities) {
      if (entity.entityId.startsWith(RAISED_DECK_GROUND_GROUP_ID)) entity.positionMeters.z -= 12;
    }
    const geometry = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
      true,
    );
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(
        submit(battle, RAISED_DECK_GROUND_GROUP_ID, 'ground-detour', move(RAISED_DECK_GROUND_ID))
          .status,
      ).toBe('accepted');
      let lateralDetour = 0;
      for (let tick = 0; tick < 320; tick++) {
        battle.advanceTicks(1);
        const ground = groupState(battle, RAISED_DECK_GROUND_GROUP_ID);
        for (const position of ground.positions)
          expect(
            geometry.supportContainsFootprint(
              RAISED_DECK_GROUND_ID,
              position,
              CHARACTER_RADIUS_METERS,
            ),
          ).toBe(true);
        lateralDetour = Math.max(lateralDetour, Math.abs(ground.positions[0].x + 0.5));
      }
      expect(lateralDetour).toBeGreaterThan(1.5);
      expect(groupState(battle, RAISED_DECK_GROUND_GROUP_ID).movement?.status).toBe('arrived');
    } finally {
      battle.dispose();
    }
  });
});
