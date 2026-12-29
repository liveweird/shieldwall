import { describe, expect, it } from 'vitest';
import type { Command, CommandOrder } from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import {
  RAISED_DECK_DESTINATION,
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_GROUND_WALKER_ID,
  RAISED_DECK_HILL_OBSERVER_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIR_WALKER_ID,
  RAISED_DECK_STAIRS_ID,
  createRaisedDeckScenario,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createTacticalScenario } from '../../packages/simulation/src/demoScenario.js';

const BATTLE_ID = 'raised-deck-test';

function command(commandId: string, groupId: string, order: CommandOrder): Command {
  return {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  };
}

function move(commandId: string, groupId: string, destinationSurfaceId?: string): Command {
  return command(commandId, groupId, {
    kind: 'move',
    destinationMeters: RAISED_DECK_DESTINATION,
    ...(destinationSurfaceId === undefined ? {} : { destinationSurfaceId }),
  });
}

describe('L10 raised deck session', () => {
  it('uses the existing wounded pace and stamina budget on the stair', () => {
    const scenario = createRaisedDeckScenario();
    const walker = scenario.entities.find(
      ({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID,
    )!;
    walker.positionMeters.z = -9;
    walker.condition!.stamina = 0.41;
    walker.condition!.wounds = [
      { woundId: 'stair-leg', region: 'left-leg', kind: 'cut', severity: 0.62 },
    ];
    const pace = characterReadiness(
      walker.equipment!,
      walker.condition!,
    ).movementSpeedMetersPerSecond;
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(
        battle.submit(
          'reed',
          move('wounded-climb', RAISED_DECK_STAIR_WALKER_ID, RAISED_DECK_PLATFORM_ID),
        ).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      const moved = battle
        .observe('reed')
        .ownEntities.find(({ entityId }) => entityId === walker.entityId)!;
      const distance = Math.hypot(
        moved.positionMeters.x - walker.positionMeters.x,
        moved.positionMeters.y - walker.positionMeters.y,
        moved.positionMeters.z - walker.positionMeters.z,
      );
      expect(moved.positionMeters.y).toBeGreaterThan(0);
      expect(distance).toBeCloseTo(pace / scenario.tickHz, 10);
      expect(moved.condition!.stamina).toBeLessThan(0.41);
      expect(moved.condition!.wounds).toEqual(walker.condition!.wounds);
    } finally {
      battle.dispose();
    }
  });

  it('validates supports, keeps assignments private, and scopes surface commands', () => {
    const scenario = createRaisedDeckScenario();
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      const reed = battle.observe('reed');
      const hill = battle.observe('hill');
      expect(reed.walkableStructure).toEqual(scenario.walkableStructure);
      expect(reed.obstacles).toEqual([]);
      expect(reed.ownSurfaceAssignments?.map(({ entityId }) => entityId).sort()).toEqual([
        RAISED_DECK_GROUND_WALKER_ID,
        RAISED_DECK_STAIR_WALKER_ID,
      ]);
      expect(hill.ownSurfaceAssignments).toHaveLength(1);
      expect(hill.ownSurfaceAssignments?.[0].entityId).not.toContain('reed');
      expect(
        battle.submit('reed', move('missing-surface', RAISED_DECK_GROUND_WALKER_ID)),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      expect(
        battle.submit(
          'reed',
          move('transit-is-not-destination', RAISED_DECK_GROUND_WALKER_ID, RAISED_DECK_STAIRS_ID),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
    } finally {
      battle.dispose();
    }

    const duplicate = structuredClone(scenario);
    duplicate.surfaceAssignments![1] = structuredClone(duplicate.surfaceAssignments![0]);
    expect(() => new BattleSession(BATTLE_ID, duplicate)).toThrow(/surface assignment/i);
    const unsupported = structuredClone(scenario);
    unsupported.entities[0].positionMeters.y = 3;
    expect(() => new BattleSession(BATTLE_ID, unsupported)).toThrow(/support/i);
    const raisedTerrain = structuredClone(scenario);
    raisedTerrain.terrain!.heightsMeters[0] = 0.1;
    expect(() => new BattleSession(BATTLE_ID, raisedTerrain)).toThrow(/flat, dry, and passable/i);
    const floodedTerrain = structuredClone(scenario);
    floodedTerrain.terrain!.cells[0].waterSurfaceMeters = 1;
    expect(() => new BattleSession(BATTLE_ID, floodedTerrain)).toThrow(/flat, dry, and passable/i);

    const legacyScenario = createTacticalScenario();
    const legacy = new BattleSession(BATTLE_ID, legacyScenario);
    try {
      const groupId = legacyScenario.groups.find(({ factionId }) => factionId === 'reed')!.groupId;
      expect(
        legacy.submit('reed', {
          ...move('legacy-surface', groupId, RAISED_DECK_GROUND_ID),
          groupId,
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    } finally {
      legacy.dispose();
    }
  });

  it('lets the clear side climb when an unrelated warrior blocks the first stair approach', () => {
    const scenario = createRaisedDeckScenario();
    const positions = {
      [RAISED_DECK_GROUND_WALKER_ID]: { x: 0, y: 0, z: -12 },
      [RAISED_DECK_STAIR_WALKER_ID]: { x: 0, y: 3, z: -1.4 },
      [RAISED_DECK_HILL_OBSERVER_ID]: { x: 0, y: 3, z: -2.2 },
    };
    for (const entity of scenario.entities) {
      const position = positions[entity.entityId as keyof typeof positions];
      entity.positionMeters = position;
      scenario.surfaceAssignments!.find(({ entityId }) => entityId === entity.entityId)!.supportId =
        position.y === 0 ? RAISED_DECK_GROUND_ID : RAISED_DECK_PLATFORM_ID;
    }
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(
        battle.submit(
          'reed',
          move('blocked-approach', RAISED_DECK_STAIR_WALKER_ID, RAISED_DECK_GROUND_ID),
        ).status,
      ).toBe('accepted');
      expect(
        battle.submit(
          'reed',
          command('clear-approach', RAISED_DECK_GROUND_WALKER_ID, {
            kind: 'move',
            destinationMeters: { x: -2, z: -2.5 },
            destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
          }),
        ).status,
      ).toBe('accepted');
      battle.advanceTicks(480);
      const observation = battle.observe('reed');
      expect(
        observation.ownGroups.find(({ groupId }) => groupId === RAISED_DECK_GROUND_WALKER_ID)
          ?.movement?.status,
      ).toBe('arrived');
      expect(
        observation.ownGroups.find(({ groupId }) => groupId === RAISED_DECK_STAIR_WALKER_ID)
          ?.movement,
      ).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
      expect(
        observation.ownEntities.find(({ entityId }) => entityId === RAISED_DECK_GROUND_WALKER_ID)
          ?.positionMeters,
      ).toEqual({ x: -2, y: 3, z: -2.5 });
    } finally {
      battle.dispose();
    }
  });

  it('reaches the same XZ on separate levels, applies deck occlusion, and replays exactly', () => {
    const battle = new BattleSession(BATTLE_ID, createRaisedDeckScenario());
    try {
      battle.submit(
        'reed',
        move('ground-to-center', RAISED_DECK_GROUND_WALKER_ID, RAISED_DECK_GROUND_ID),
      );
      battle.submit(
        'reed',
        move('stairs-to-deck', RAISED_DECK_STAIR_WALKER_ID, RAISED_DECK_PLATFORM_ID),
      );
      battle.advanceTicks(360);
      const reed = battle.observe('reed');
      const ground = reed.ownEntities.find(
        ({ entityId }) => entityId === RAISED_DECK_GROUND_WALKER_ID,
      )!;
      const deck = reed.ownEntities.find(
        ({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID,
      )!;
      expect(ground.positionMeters).toEqual({ x: 0, y: 0, z: 0 });
      expect(deck.positionMeters).toEqual({ x: 0, y: 3, z: 0 });
      expect(reed.ownGroups.every(({ movement }) => movement?.status === 'arrived')).toBe(true);
      expect(
        reed.ownGroups.find(({ groupId }) => groupId === RAISED_DECK_GROUND_WALKER_ID)?.movement
          ?.changedTick,
      ).toBe(168);
      expect(
        reed.ownGroups.find(({ groupId }) => groupId === RAISED_DECK_STAIR_WALKER_ID)?.movement
          ?.changedTick,
      ).toBe(230);
      expect(reed.ownSurfaceAssignments).toEqual(
        expect.arrayContaining([
          { entityId: RAISED_DECK_GROUND_WALKER_ID, supportId: RAISED_DECK_GROUND_ID },
          { entityId: RAISED_DECK_STAIR_WALKER_ID, supportId: RAISED_DECK_PLATFORM_ID },
        ]),
      );
      const hill = battle.observe('hill');
      const deckContact = hill.enemyContacts.find(
        ({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID,
      );
      const groundContact = hill.enemyContacts.find(
        ({ entityId }) => entityId === RAISED_DECK_GROUND_WALKER_ID,
      );
      expect(deckContact).toMatchObject({ visibility: 'last-seen' });
      expect(deckContact!.observedTick).toBeLessThan(hill.tick);
      expect(groundContact).toMatchObject({ visibility: 'visible', observedTick: hill.tick });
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

  it('holds an opposing traversal while the stair owner pauses, then recovers', () => {
    const scenario = createRaisedDeckScenario();
    scenario.entities.find(
      ({ entityId }) => entityId === RAISED_DECK_GROUND_WALKER_ID,
    )!.positionMeters = { x: 0, y: 0, z: -12.5 };
    scenario.entities.find(
      ({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID,
    )!.positionMeters = { x: 0, y: 3, z: -2 };
    scenario.surfaceAssignments!.find(
      ({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID,
    )!.supportId = RAISED_DECK_PLATFORM_ID;
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      battle.submit(
        'reed',
        move('ground-up', RAISED_DECK_GROUND_WALKER_ID, RAISED_DECK_PLATFORM_ID),
      );
      battle.submit('reed', move('stair-down', RAISED_DECK_STAIR_WALKER_ID, RAISED_DECK_GROUND_ID));
      let observation = battle.observe('reed');
      for (let tick = 0; tick < 160; tick += 1) {
        battle.advanceTicks(1);
        observation = battle.observe('reed');
        const holder = observation.ownSurfaceAssignments?.find(
          ({ supportId }) => supportId === RAISED_DECK_STAIRS_ID,
        );
        const y = observation.ownEntities.find(({ entityId }) => entityId === holder?.entityId)
          ?.positionMeters.y;
        if (y !== undefined && y > 0.8 && y < 2.2) break;
      }
      const holderId = observation.ownSurfaceAssignments?.find(
        ({ supportId }) => supportId === RAISED_DECK_STAIRS_ID,
      )?.entityId;
      const waiterId =
        holderId === RAISED_DECK_GROUND_WALKER_ID
          ? RAISED_DECK_STAIR_WALKER_ID
          : RAISED_DECK_GROUND_WALKER_ID;
      expect(
        observation.ownGroups.find(({ groupId }) => groupId === waiterId)?.movement,
      ).toMatchObject({ status: 'blocked', reason: 'occupied' });
      const waiterStart = observation.ownSurfaceAssignments?.find(
        ({ entityId }) => entityId === waiterId,
      )?.supportId;
      const heldPosition = observation.ownEntities.find(
        ({ entityId }) => entityId === holderId,
      )?.positionMeters;
      expect(heldPosition?.y).toBeGreaterThan(0.8);
      expect(heldPosition?.y).toBeLessThan(2.2);
      battle.submit('reed', command('holder-hold', holderId!, { kind: 'hold' }));
      battle.advanceTicks(20);
      observation = battle.observe('reed');
      expect(
        observation.ownEntities.find(({ entityId }) => entityId === holderId)?.positionMeters,
      ).toEqual(heldPosition);
      expect(
        observation.ownSurfaceAssignments?.find(({ entityId }) => entityId === waiterId)?.supportId,
      ).toBe(waiterStart);
      battle.submit(
        'reed',
        move(
          'holder-resume',
          holderId!,
          holderId === RAISED_DECK_GROUND_WALKER_ID
            ? RAISED_DECK_PLATFORM_ID
            : RAISED_DECK_GROUND_ID,
        ),
      );
      battle.advanceTicks(480);
      observation = battle.observe('reed');
      const holderFinal =
        holderId === RAISED_DECK_GROUND_WALKER_ID ? RAISED_DECK_PLATFORM_ID : RAISED_DECK_GROUND_ID;
      const waiterFinal =
        waiterId === RAISED_DECK_GROUND_WALKER_ID ? RAISED_DECK_PLATFORM_ID : RAISED_DECK_GROUND_ID;
      expect(
        observation.ownSurfaceAssignments?.find(({ entityId }) => entityId === waiterId)?.supportId,
      ).toBe(waiterFinal);
      expect(
        observation.ownSurfaceAssignments?.find(({ entityId }) => entityId === holderId)?.supportId,
      ).toBe(holderFinal);
      expect(observation.ownGroups.map(({ movement }) => movement?.status)).toEqual([
        'arrived',
        'arrived',
      ]);
    } finally {
      battle.dispose();
    }
  });
});
