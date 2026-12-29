import { describe, expect, it } from 'vitest';
import type { CommandOrder } from '../../packages/contracts/src/index.js';
import { obstacleContact } from '../../packages/simulation/src/meleeGeometry.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import {
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createTowerScenario,
  TOWER_ENTRANCE,
  TOWER_INTERIOR_DESTINATION,
  TOWER_PLATFORM_DESTINATION,
  TOWER_VISITOR_ID,
} from '../../packages/simulation/src/towerScenario.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';

const BATTLE_ID = 'tower-test';

function issue(battle: BattleSession, commandId: string, order: CommandOrder) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId: 'reed',
    groupId: TOWER_VISITOR_ID,
    groupRevision: 1,
    order,
  });
}

describe('watchtower entrance and fighting deck', () => {
  it('detours through the ground doorway, then climbs to the fighting deck and replays', () => {
    const scenario = createTowerScenario();
    scenario.entities[0].positionMeters.x = -2.6;
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(
        issue(battle, 'wall', {
          kind: 'move',
          destinationSurfaceId: RAISED_DECK_GROUND_ID,
          destinationMeters: { x: -2, z: TOWER_ENTRANCE.z },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
      expect(
        issue(battle, 'interior', {
          kind: 'move',
          destinationSurfaceId: RAISED_DECK_GROUND_ID,
          destinationMeters: TOWER_INTERIOR_DESTINATION,
        }).status,
      ).toBe('accepted');
      let crossedDoor = false;
      for (let tick = 0; tick < 240; tick += 1) {
        battle.advanceTicks(1);
        const { positionMeters } = battle.observe('reed').ownEntities[0];
        if (Math.abs(positionMeters.z - TOWER_ENTRANCE.z) < 0.06) {
          expect(Math.abs(positionMeters.x)).toBeLessThan(0.75);
          crossedDoor = true;
        }
      }
      expect(crossedDoor).toBe(true);
      expect(battle.observe('reed').ownEntities[0].positionMeters).toEqual({
        ...TOWER_INTERIOR_DESTINATION,
        y: 0,
      });
      expect(
        issue(battle, 'climb', {
          kind: 'move',
          destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
          destinationMeters: TOWER_PLATFORM_DESTINATION,
        }).status,
      ).toBe('accepted');
      let crossedStair = false;
      for (let tick = 0; tick < 850; tick += 1) {
        battle.advanceTicks(1);
        crossedStair ||=
          battle.observe('reed').ownSurfaceAssignments![0].supportId === RAISED_DECK_STAIRS_ID;
      }
      expect(crossedStair).toBe(true);
      expect(battle.observe('reed').ownEntities[0].positionMeters).toEqual({
        ...TOWER_PLATFORM_DESTINATION,
        y: 3,
      });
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

  it('opens the doorway to movement, sight and projectiles while adjacent walls block all three', () => {
    const scenario = createTowerScenario();
    const geometry = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
      true,
      scenario.obstacles,
    );
    const walls = [...scenario.obstacles!, ...geometry.solids];
    const sight = createBattleVisibilityGeometry(walls);
    for (const [x, blocked] of [
      [0, false],
      [-2, true],
    ] as const) {
      const from = { x, y: 1.4, z: 4.5 };
      const to = { x, y: 1.4, z: 2.5 };
      expect(
        geometry.supportContainsFootprint(RAISED_DECK_GROUND_ID, { x, z: TOWER_ENTRANCE.z }, 0.32),
      ).toBe(!blocked);
      expect(sight.blocksVision(from, to)).toBe(blocked);
      expect(walls.some((wall) => obstacleContact({ from, to }, wall))).toBe(blocked);
      const projectiles = new ProjectileSystem();
      projectiles.launch([
        {
          projectileId: 'tower-test-arrow',
          shooterId: TOWER_VISITOR_ID,
          factionId: 'reed',
          arrowProfileId: 'norse-iron-arrow',
          sequence: 1,
          releasedTick: 0,
          positionMeters: from,
          velocityMetersPerSecond: { x: 0, y: 0, z: -60 },
        },
      ]);
      projectiles.advance(1, [], new Map(), walls, scenario.arenaBoundsMeters);
      expect(
        projectiles
          .recentEvents()
          .some((event) => event.kind === 'impact' && event.result === 'terrain-hit'),
      ).toBe(blocked);
    }
  });
});
