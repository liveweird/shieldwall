import { describe, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import { obstacleContact } from '../../packages/simulation/src/meleeGeometry.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import {
  createRaisedDeckRampScenario,
  RAISED_DECK_RAMP_ID,
} from '../../packages/simulation/src/raisedDeckRampScenario.js';
import {
  createRaisedDeckScenario,
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIR_WALKER_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';

describe('continuous Raised Deck ramp', () => {
  it('uses the same prism for sight, melee segments and arrow contact', () => {
    const scenario = createRaisedDeckRampScenario();
    const geometry = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
    );
    const sight = createBattleVisibilityGeometry(geometry.solids);
    const control = new WalkableStructureGeometry(
      createRaisedDeckScenario().walkableStructure!,
      scenario.arenaBoundsMeters,
    );
    expect(geometry.solids).toHaveLength(2);
    expect(control.solids).toHaveLength(12);
    for (const [z, y, blocked] of [
      [-5.25, 1.82, true],
      [-5.25, 1.9, false],
      [-7.5, 1.82, false],
    ] as const) {
      const from = { x: -1.5, y, z };
      const to = { x: 1.5, y, z };
      expect(sight.blocksVision(from, to)).toBe(blocked);
      const contact = geometry.solids
        .map((solid) => obstacleContact({ from, to }, solid))
        .find(Boolean);
      expect(contact !== undefined).toBe(blocked);
      if (contact) expect(contact.position.x).toBeCloseTo(-0.7, 9);
      expect(control.solids.some((solid) => obstacleContact({ from, to }, solid))).toBe(false);

      const projectiles = new ProjectileSystem();
      projectiles.launch([
        {
          projectileId: 'ramp-ray',
          shooterId: 'ramp-ray-shooter',
          factionId: 'reed',
          arrowProfileId: 'norse-iron-arrow',
          sequence: 1,
          releasedTick: 0,
          positionMeters: from,
          velocityMetersPerSecond: { x: 90, y: 0, z: 0 },
        },
      ]);
      projectiles.advance(1, [], new Map(), geometry.solids, scenario.arenaBoundsMeters);
      expect(
        projectiles
          .recentEvents()
          .some((event) => event.kind === 'impact' && event.result === 'terrain-hit'),
      ).toBe(blocked);
    }
  });

  it('validates the toe clearance and walks the continuous support in both directions', () => {
    const scenario = createRaisedDeckRampScenario();
    const geometry = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
      true,
    );
    expect(geometry.supportContainsFootprint(RAISED_DECK_GROUND_ID, { x: 0, z: -9.32 }, 0.32)).toBe(
      true,
    );
    expect(geometry.supportContainsFootprint(RAISED_DECK_GROUND_ID, { x: 0, z: -9.1 }, 0.32)).toBe(
      false,
    );
    expect(geometry.supportContainsFootprint(RAISED_DECK_RAMP_ID, { x: 0.5, z: -5 }, 0.32)).toBe(
      false,
    );

    const battle = new BattleSession('ramp-test', scenario);
    try {
      const issue = (commandId: string, destinationSurfaceId: string, z: number) =>
        battle.submit('reed', {
          schemaVersion: 1,
          battleId: 'ramp-test',
          commandId,
          groupId: RAISED_DECK_STAIR_WALKER_ID,
          groupRevision: 1,
          issuerFactionId: 'reed',
          order: { kind: 'move', destinationSurfaceId, destinationMeters: { x: 0, z } },
        });
      const walker = () =>
        battle
          .observe('reed')
          .ownEntities.find(({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID)!;
      expect(issue('bad-ground', RAISED_DECK_GROUND_ID, -9.1)).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(issue('go-up', RAISED_DECK_PLATFORM_ID, 0).status).toBe('accepted');
      let observedRamp = false;
      for (let tick = 0; tick < 280; tick += 1) {
        battle.advanceTicks(1);
        const point = walker().positionMeters;
        if (point.y > 0 && point.y < 3) {
          expect(point.y).toBeCloseTo(geometry.supportPose(RAISED_DECK_RAMP_ID, point)!.y, 10);
          observedRamp = true;
        }
      }
      expect(observedRamp).toBe(true);
      expect(walker().positionMeters).toEqual({ x: 0, y: 3, z: 0 });
      expect(issue('go-down', RAISED_DECK_GROUND_ID, -11.5).status).toBe('accepted');
      battle.advanceTicks(280);
      expect(walker().positionMeters).toEqual({ x: 0, y: 0, z: -11.5 });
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

  it.each(['engage', 'shoot'] as const)('requires resting support for authored %s', (kind) => {
    const scenario = createRaisedDeckRampScenario();
    const walker = scenario.entities.find(
      ({ entityId }) => entityId === RAISED_DECK_STAIR_WALKER_ID,
    )!;
    walker.positionMeters = { x: 0, y: 1.5, z: -6 };
    scenario.surfaceAssignments!.find(({ entityId }) => entityId === walker.entityId)!.supportId =
      RAISED_DECK_RAMP_ID;
    scenario.groups.find(({ groupId }) => groupId === walker.entityId)!.initialOrder = { kind };
    expect(() => new BattleSession('ramp-combat-spawn-test', scenario)).toThrow(
      /initial combat order requires a resting support/,
    );
  });

  it('scopes ramp authoring to the opt-in and disallows step counts on ramps', () => {
    const ramp = createRaisedDeckRampScenario();
    expect(parseScenario(ramp)).toEqual(ramp);
    expect(() => parseScenario({ ...ramp, rulesetId: 'l10-overlap-v1' })).toThrow(/surfaceKind/);
    ramp.walkableStructure!.stairs[0].stepCount = 12;
    expect(() => parseScenario(ramp)).toThrow(/stepCount/);
  });
});
