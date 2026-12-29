import { describe, expect, it } from 'vitest';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import {
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_GROUND_WALKER_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIR_WALKER_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  createRockShelterScenario,
  ROCK_SHELTER_COVER_DESTINATION,
  ROCK_SHELTER_OPEN_DESTINATION,
} from '../../packages/simulation/src/rockShelterScenario.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';

describe('Split Rock Shelter', () => {
  it.each(['covered', 'open'] as const)(
    'plays the %s lower approach and the overlapping upper rock route',
    (layout) => {
      const scenario = createRockShelterScenario();
      const battle = new BattleSession('shelter-test', scenario);
      const lower =
        layout === 'covered' ? ROCK_SHELTER_COVER_DESTINATION : ROCK_SHELTER_OPEN_DESTINATION;
      try {
        for (const [groupId, destinationSurfaceId, destinationMeters] of [
          [RAISED_DECK_GROUND_WALKER_ID, RAISED_DECK_GROUND_ID, lower],
          [RAISED_DECK_STAIR_WALKER_ID, RAISED_DECK_PLATFORM_ID, ROCK_SHELTER_COVER_DESTINATION],
        ] as const) {
          expect(
            battle.submit('reed', {
              schemaVersion: 1,
              battleId: 'shelter-test',
              commandId: groupId,
              groupId,
              groupRevision: 1,
              issuerFactionId: 'reed',
              order: { kind: 'move', destinationSurfaceId, destinationMeters },
            }).status,
          ).toBe('accepted');
        }
        battle.advanceTicks(650);
        const observation = parseFactionObservation(battle.observe('reed'));
        for (const [entityId, positionMeters] of [
          [RAISED_DECK_GROUND_WALKER_ID, { ...lower, y: 0 }],
          [RAISED_DECK_STAIR_WALKER_ID, { ...ROCK_SHELTER_COVER_DESTINATION, y: 3 }],
        ] as const)
          expect(
            observation.ownEntities.find((entity) => entity.entityId === entityId)?.positionMeters,
          ).toEqual(positionMeters);
        expect(observation.enemyContacts[0]?.visibility).toBe(
          layout === 'covered' ? 'last-seen' : 'visible',
        );
        expect(observation.ownGroups.every(({ movement }) => movement?.status === 'arrived')).toBe(
          true,
        );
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
    },
  );

  it.each([1, -1])(
    'blocks the rock-crossing ray in direction %s and clears its open control',
    (direction) => {
      const scenario = createRockShelterScenario();
      const structure = new WalkableStructureGeometry(
        scenario.walkableStructure!,
        scenario.arenaBoundsMeters,
        true,
        scenario.obstacles,
      );
      const solids = [...scenario.obstacles!, ...structure.solids];
      const sight = createBattleVisibilityGeometry(solids);
      expect(sight.blocksVision({ x: 0, y: 1.6, z: 6 }, { x: 0, y: 1.6, z: 0.6 })).toBe(false);
      expect(sight.blocksVision({ x: -1, y: 4.6, z: 0.6 }, { x: 1, y: 4.6, z: 0.6 })).toBe(false);
      for (const [x, blocked] of [
        [0, true],
        [5.75, false],
      ] as const) {
        const from = { x, y: direction > 0 ? 1.25 : 4.2, z: 0.6 };
        const to = { ...from, y: direction > 0 ? 4.2 : 1.25 };
        expect(sight.blocksVision(from, to)).toBe(blocked);
        const projectiles = new ProjectileSystem();
        projectiles.launch([
          {
            projectileId: 'rock-probe',
            shooterId: 'rock-probe-shooter',
            factionId: 'reed',
            arrowProfileId: 'norse-iron-arrow',
            sequence: 1,
            releasedTick: 0,
            positionMeters: from,
            velocityMetersPerSecond: { x: 0, y: direction * 90, z: 0 },
          },
        ]);
        projectiles.advance(1, [], new Map(), solids, scenario.arenaBoundsMeters);
        const impact = projectiles
          .recentEvents()
          .find((event) => event.kind === 'impact' && event.result === 'terrain-hit');
        expect(Boolean(impact)).toBe(blocked);
        if (impact) expect(impact.positionMeters.y).toBeCloseTo(direction > 0 ? 2.5 : 3, 8);
      }
    },
  );
});
