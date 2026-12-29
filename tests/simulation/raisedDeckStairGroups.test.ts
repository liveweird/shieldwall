import { describe, expect, it } from 'vitest';
import type {
  CommandOrder,
  FactionObservation,
  PositionMeters,
} from '../../packages/contracts/src/index.js';
import {
  createRaisedDeckStairGroupsScenario,
  RAISED_DECK_GROUND_GROUP_ID,
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_HILL_OBSERVER_ID,
  RAISED_DECK_PLATFORM_GROUP_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
  STAIR_GROUP_DECK_DESTINATION,
  STAIR_GROUP_GROUND_DESTINATION,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { supportedSweepsConflict } from '../../packages/simulation/src/surfaceMovement.js';
import { SUPPORTED_BODY_HEIGHT_METERS } from '../../packages/simulation/src/walkableStructure.js';

const BATTLE_ID = 'raised-deck-stair-groups-test';
const climb = {
  kind: 'move',
  destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
  destinationMeters: STAIR_GROUP_DECK_DESTINATION,
} as const;
const descend = {
  kind: 'move',
  destinationSurfaceId: RAISED_DECK_GROUND_ID,
  destinationMeters: STAIR_GROUP_GROUND_DESTINATION,
} as const;

function issue(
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

function advanceWithoutOverlap(
  battle: BattleSession,
  done: (value: FactionObservation) => boolean,
  maxTicks = 3400,
) {
  let observation = battle.observe('reed');
  const climbed = new Set<string>();
  for (let tick = 0; tick < maxTicks && !done(observation); tick += 1) {
    const before = observation.ownEntities.map(({ positionMeters }) => positionMeters);
    battle.advanceTicks(1);
    observation = battle.observe('reed');
    const onStair = observation.ownSurfaceAssignments!.filter(
      ({ supportId }) => supportId === RAISED_DECK_STAIRS_ID,
    );
    expect(onStair.length).toBeLessThanOrEqual(1);
    for (const { entityId } of onStair) climbed.add(entityId);
    const sweeps = observation.ownEntities.map(({ positionMeters }, index) => {
      const from = before[index];
      expect(
        Math.hypot(positionMeters.x - from.x, positionMeters.y - from.y, positionMeters.z - from.z),
      ).toBeLessThan(0.1);
      return { from, to: positionMeters };
    });
    for (let a = 0; a < sweeps.length; a += 1)
      for (let b = a + 1; b < sweeps.length; b += 1)
        expect(
          supportedSweepsConflict(
            sweeps[a],
            sweeps[b],
            CHARACTER_RADIUS_METERS * 2,
            SUPPORTED_BODY_HEIGHT_METERS,
          ),
        ).toBe(false);
  }
  if (!done(observation))
    throw new Error(
      JSON.stringify({
        tick: observation.tick,
        movements: observation.ownGroups.map(({ groupId, movement }) => ({ groupId, movement })),
        positions: observation.ownEntities.map(({ entityId, positionMeters }) => ({
          entityId,
          positionMeters,
        })),
        supports: observation.ownSurfaceAssignments,
      }),
    );
  return { observation, climbed };
}

function positions(observation: FactionObservation, groupId: string): PositionMeters[] {
  return observation.ownGroups
    .find((group) => group.groupId === groupId)!
    .memberIds.map(
      (id) => observation.ownEntities.find(({ entityId }) => entityId === id)!.positionMeters,
    );
}

function arrival(groupId: string, observation: FactionObservation): boolean {
  return (
    observation.ownGroups.find((group) => group.groupId === groupId)?.movement?.status === 'arrived'
  );
}

describe('L10 stair group transfers', () => {
  it('crosses one at a time, holds a mid-stair file in place, and restores every offset', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedDeckStairGroupsScenario());
    try {
      expect(issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'climb', climb).status).toBe('accepted');
      const halfway = advanceWithoutOverlap(battle, (observation) =>
        observation.ownEntities.some(
          ({ positionMeters }) => positionMeters.y > 1 && positionMeters.y < 2,
        ),
      );
      expect(halfway.climbed.size).toBe(1);
      expect(issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'hold', { kind: 'hold' }).status).toBe(
        'accepted',
      );
      battle.advanceTicks(35);
      const held = battle.observe('reed');
      expect(held.ownGroups[0].movement?.status).toBe('holding');
      expect(positions(held, RAISED_DECK_GROUND_GROUP_ID)).toEqual(
        positions(halfway.observation, RAISED_DECK_GROUND_GROUP_ID),
      );
      expect(held.ownSurfaceAssignments).toEqual(halfway.observation.ownSurfaceAssignments);
      expect(issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'reverse', descend)).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      const retarget = { x: 0.2, z: 0.8 };
      expect(
        issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'resume', {
          ...climb,
          destinationMeters: retarget,
        }).status,
      ).toBe('accepted');
      const { observation, climbed } = advanceWithoutOverlap(battle, (value) =>
        arrival(RAISED_DECK_GROUND_GROUP_ID, value),
      );
      expect(climbed.size).toBe(4);
      expect(positions(observation, RAISED_DECK_GROUND_GROUP_ID)).toEqual([
        { x: retarget.x - 0.5, y: 3, z: retarget.z - 0.5 },
        { x: retarget.x + 0.5, y: 3, z: retarget.z - 0.5 },
        { x: retarget.x - 0.5, y: 3, z: retarget.z + 0.5 },
        { x: retarget.x + 0.5, y: 3, z: retarget.z + 0.5 },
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

  it('keeps the approach usable for a diagonally spaced pair at legal circular clearance', () => {
    const scenario = createRaisedDeckStairGroupsScenario();
    const group = scenario.groups.find(({ groupId }) => groupId === RAISED_DECK_GROUND_GROUP_ID)!;
    const removed = new Set(group.memberIds.splice(2));
    delete group.initialFormation;
    scenario.entities = scenario.entities.filter(({ entityId }) => !removed.has(entityId));
    scenario.surfaceAssignments = scenario.surfaceAssignments!.filter(
      ({ entityId }) => !removed.has(entityId),
    );
    scenario.entities.find(({ entityId }) => entityId === group.memberIds[0])!.positionMeters = {
      x: 0,
      y: 0,
      z: -12,
    };
    scenario.entities.find(({ entityId }) => entityId === group.memberIds[1])!.positionMeters = {
      x: 0.5,
      y: 0,
      z: -11.5,
    };
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(issue(battle, group.groupId, 'diagonal-file', climb).status).toBe('accepted');
      const { observation, climbed } = advanceWithoutOverlap(battle, (value) =>
        arrival(group.groupId, value),
      );
      expect(climbed.size).toBe(2);
      expect(positions(observation, group.groupId)).toEqual([
        { x: -0.25, y: 3, z: STAIR_GROUP_DECK_DESTINATION.z - 0.25 },
        { x: 0.25, y: 3, z: STAIR_GROUP_DECK_DESTINATION.z + 0.25 },
      ]);
    } finally {
      battle.dispose();
    }
  });

  it('retains the stair lease when held at the support transition before clearing the exit', () => {
    const scenario = createRaisedDeckStairGroupsScenario(true);
    const secondFile = scenario.groups.find(
      ({ groupId }) => groupId === RAISED_DECK_PLATFORM_GROUP_ID,
    )!;
    for (const id of secondFile.memberIds) {
      const entity = scenario.entities.find(({ entityId }) => entityId === id)!;
      entity.positionMeters = {
        x: entity.positionMeters.x - 3.75,
        y: 0,
        z: entity.positionMeters.z - 13,
      };
      scenario.surfaceAssignments!.find(({ entityId }) => entityId === id)!.supportId =
        RAISED_DECK_GROUND_ID;
    }
    const firstDestination = { ...climb, destinationMeters: { x: -1.5, z: 1.6 } };
    const secondDestination = { ...climb, destinationMeters: { x: 1.5, z: 1.6 } };
    const upperLip = scenario.walkableStructure!.stairs[0].upperLandingMeters;
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(
        issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'first-file', firstDestination).status,
      ).toBe('accepted');
      const { observation: atLip } = advanceWithoutOverlap(battle, (value) => {
        const firstFile = positions(value, RAISED_DECK_GROUND_GROUP_ID);
        return (
          firstFile.every(({ y }) => y === 3) &&
          firstFile.some(({ x, z }) => x === upperLip.x && z === upperLip.z)
        );
      });
      expect(
        issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'hold-at-lip', { kind: 'hold' }).status,
      ).toBe('accepted');
      expect(issue(battle, secondFile.groupId, 'second-file', secondDestination).status).toBe(
        'accepted',
      );
      battle.advanceTicks(1050);
      const held = battle.observe('reed');
      expect(positions(held, RAISED_DECK_GROUND_GROUP_ID)).toEqual(
        positions(atLip, RAISED_DECK_GROUND_GROUP_ID),
      );
      expect(
        held.ownGroups.find(({ groupId }) => groupId === secondFile.groupId)?.movement,
      ).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
      expect(
        held
          .ownSurfaceAssignments!.filter(({ entityId }) => secondFile.memberIds.includes(entityId))
          .map(({ supportId }) => supportId),
      ).toEqual(Array(4).fill(RAISED_DECK_GROUND_ID));
      expect(
        issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'resume-at-lip', firstDestination).status,
      ).toBe('accepted');
      const { observation } = advanceWithoutOverlap(
        battle,
        (value) =>
          arrival(RAISED_DECK_GROUND_GROUP_ID, value) && arrival(secondFile.groupId, value),
      );
      expect(
        observation.ownSurfaceAssignments!.every(
          ({ supportId }) => supportId === RAISED_DECK_PLATFORM_ID,
        ),
      ).toBe(true);
    } finally {
      battle.dispose();
    }
  });

  it('admits a ready file while an opposing friendly file cannot finish staging', () => {
    const scenario = createRaisedDeckStairGroupsScenario(true);
    const template = scenario.entities.find(
      ({ entityId }) => entityId === RAISED_DECK_HILL_OBSERVER_ID,
    )!;
    const entityId = 'reed-departure-blocker';
    const blockedSlot = { x: 2.65, y: 3, z: -2.25 };
    scenario.entities.push({
      ...structuredClone(template),
      entityId,
      factionId: 'reed',
      positionMeters: blockedSlot,
    });
    scenario.groups.push({ groupId: entityId, factionId: 'reed', memberIds: [entityId] });
    scenario.surfaceAssignments!.push({ entityId, supportId: RAISED_DECK_PLATFORM_ID });
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(issue(battle, RAISED_DECK_PLATFORM_GROUP_ID, 'blocked-descend', descend).status).toBe(
        'accepted',
      );
      expect(
        issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'ready-climb', {
          ...climb,
          destinationMeters: { x: -0.7, z: -0.15 },
        }).status,
      ).toBe('accepted');
      const { observation, climbed } = advanceWithoutOverlap(battle, (value) =>
        arrival(RAISED_DECK_GROUND_GROUP_ID, value),
      );
      expect(climbed.size).toBe(4);
      expect(positions(observation, entityId)).toEqual([blockedSlot]);
      expect(
        observation.ownGroups.find(({ groupId }) => groupId === RAISED_DECK_PLATFORM_GROUP_ID)
          ?.movement,
      ).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
    } finally {
      battle.dispose();
    }
  });

  it('lets a hostile approach from the other end without granting knowledge before body contact', () => {
    const scenario = createRaisedDeckStairGroupsScenario();
    scenario.entities.find(
      ({ entityId }) => entityId === RAISED_DECK_HILL_OBSERVER_ID,
    )!.positionMeters = { x: 0, y: 3, z: -2.6 };
    scenario.surfaceAssignments!.find(
      ({ entityId }) => entityId === RAISED_DECK_HILL_OBSERVER_ID,
    )!.supportId = RAISED_DECK_PLATFORM_ID;
    const trial = new BattleSession(BATTLE_ID, scenario);
    const matched = new BattleSession(BATTLE_ID, scenario);
    try {
      for (const battle of [trial, matched])
        expect(issue(battle, RAISED_DECK_GROUND_GROUP_ID, 'climb', climb).status).toBe('accepted');
      const { observation } = advanceWithoutOverlap(trial, (value) =>
        value.ownSurfaceAssignments!.some(({ supportId }) => supportId === RAISED_DECK_STAIRS_ID),
      );
      matched.advanceTicks(observation.tick);
      expect(
        issue(trial, RAISED_DECK_HILL_OBSERVER_ID, 'hostile-descent', descend, 'hill').status,
      ).toBe('accepted');
      trial.advanceTicks(30);
      matched.advanceTicks(30);
      expect(trial.observe('hill').ownSurfaceAssignments![0].supportId).toBe(RAISED_DECK_STAIRS_ID);
      expect(positions(trial.observe('reed'), RAISED_DECK_GROUND_GROUP_ID)).toEqual(
        positions(matched.observe('reed'), RAISED_DECK_GROUND_GROUP_ID),
      );
      trial.advanceTicks(100);
      expect(trial.observe('reed').ownGroups[0].movement).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
      const reed = trial.observe('reed');
      const climber = reed.ownEntities.find(({ entityId }) =>
        reed.ownSurfaceAssignments!.some(
          ({ entityId: supported, supportId }) =>
            supported === entityId && supportId === RAISED_DECK_STAIRS_ID,
        ),
      )!;
      const hostile = trial.observe('hill').ownEntities[0];
      expect(Math.abs(climber.positionMeters.y - hostile.positionMeters.y)).toBeLessThan(0.5);
      expect(Math.abs(climber.positionMeters.z - hostile.positionMeters.z)).toBeCloseTo(
        CHARACTER_RADIUS_METERS * 2,
        1,
      );
    } finally {
      trial.dispose();
      matched.dispose();
    }
  });

  it.each([false, true])(
    'completes both opposing friendly groups with reversed submission = %s',
    (reversed) => {
      const battle = new BattleSession(BATTLE_ID, createRaisedDeckStairGroupsScenario(true));
      try {
        const orders = [
          [RAISED_DECK_GROUND_GROUP_ID, 'climb-group', climb],
          [RAISED_DECK_PLATFORM_GROUP_ID, 'descend-group', descend],
        ] as const;
        for (const [groupId, commandId, order] of reversed ? [...orders].reverse() : orders)
          expect(issue(battle, groupId, commandId, order).status).toBe('accepted');
        const { observation, climbed } = advanceWithoutOverlap(
          battle,
          (value) =>
            arrival(RAISED_DECK_GROUND_GROUP_ID, value) &&
            arrival(RAISED_DECK_PLATFORM_GROUP_ID, value),
        );
        expect(climbed.size).toBe(8);
        expect(positions(observation, RAISED_DECK_GROUND_GROUP_ID).map(({ y }) => y)).toEqual([
          3, 3, 3, 3,
        ]);
        expect(positions(observation, RAISED_DECK_PLATFORM_GROUP_ID).map(({ y }) => y)).toEqual([
          0, 0, 0, 0,
        ]);
      } finally {
        battle.dispose();
      }
    },
  );
});
