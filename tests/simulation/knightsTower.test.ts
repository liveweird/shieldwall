import { describe, expect, it } from 'vitest';
import { parseFactionObservation, parseScenario } from '../../packages/contracts/src/index.js';
import type { GroundPointMeters, PositionMeters } from '../../packages/contracts/src/index.js';
import {
  createKnightsTowerScenario,
  KNIGHTS_TOWER_COMPANY_ID,
  KNIGHTS_TOWER_SCENARIO_ID,
  KNIGHTS_TOWER_STOREHOUSE_ID,
  KNIGHTS_TOWER_WELL_ID,
  KNIGHTS_TOWER_YARD_DESTINATION,
} from '../../packages/simulation/src/knightsTowerScenario.js';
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
  CHARACTER_RADIUS_METERS,
  segmentEntersBounds,
} from '../../packages/simulation/src/spatial.js';
import { createTowerCompaniesScenario } from '../../packages/simulation/src/towerCompaniesScenario.js';
import {
  TOWER_INTERIOR_DESTINATION,
  TOWER_PLATFORM_DESTINATION,
} from '../../packages/simulation/src/towerScenario.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

const BATTLE_ID = 'knights-tower-drill';
const GATE_CENTER_Z = 11.95;
const GATE_HALF_WIDTH = 1.6;
const DOOR_CENTER_Z = 3.2;
const DOOR_HALF_WIDTH = 1.05;

function move(
  battle: BattleSession,
  commandId: string,
  destinationMeters: GroundPointMeters,
  destinationSurfaceId = RAISED_DECK_GROUND_ID,
) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId: 'reed',
    groupId: KNIGHTS_TOWER_COMPANY_ID,
    groupRevision: 1,
    order: { kind: 'move', destinationMeters, destinationSurfaceId },
  });
}

function clearanceCrossingX(from: PositionMeters, to: PositionMeters, atZ: number) {
  if (from.z <= atZ || to.z > atZ) return undefined;
  const fraction = (atZ - from.z) / (to.z - from.z);
  return from.x + fraction * (to.x - from.x);
}

describe("Knight's Tower courtyard", () => {
  it('reuses the Watchtower companies supports and leaves the measured gateway open', () => {
    const scenario = parseScenario(createKnightsTowerScenario());
    const base = createTowerCompaniesScenario();
    expect(scenario.scenarioId).toBe(KNIGHTS_TOWER_SCENARIO_ID);
    expect(scenario.rulesetId).toBe(base.rulesetId);
    expect(scenario.walkableStructure).toEqual(base.walkableStructure);
    expect(scenario.surfaceAssignments).toEqual(base.surfaceAssignments);
    expect(scenario.obstacles!.slice(0, base.obstacles!.length)).toEqual(base.obstacles);
    const geometry = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
      true,
      scenario.obstacles,
    );
    const walls = [...scenario.obstacles!, ...geometry.solids];
    const sight = createBattleVisibilityGeometry(walls);
    for (const id of [KNIGHTS_TOWER_STOREHOUSE_ID, KNIGHTS_TOWER_WELL_ID]) {
      const { boundsMeters, heightMeters } = scenario.obstacles!.find(
        ({ obstacleId }) => obstacleId === id,
      )!;
      const x = (boundsMeters.minX + boundsMeters.maxX) / 2;
      const z = (boundsMeters.minZ + boundsMeters.maxZ) / 2;
      expect(geometry.supportContainsFootprint(RAISED_DECK_GROUND_ID, { x, z }, 0)).toBe(false);
      const ray = (y: number) =>
        [
          { x, y, z: boundsMeters.maxZ + 0.3 },
          { x, y, z: boundsMeters.minZ - 0.3 },
        ] as const;
      expect(sight.blocksVision(...ray(heightMeters - 0.1))).toBe(true);
      expect(sight.blocksVision(...ray(heightMeters + 0.1))).toBe(false);
    }

    for (const [x, blocked] of [
      [0, false],
      [-1.4, true],
      [2, true],
      [5, true],
    ] as const) {
      expect(
        geometry.supportContainsFootprint(
          RAISED_DECK_GROUND_ID,
          { x, z: GATE_CENTER_Z },
          CHARACTER_RADIUS_METERS,
        ),
      ).toBe(!blocked);
    }

    for (const [x, y, blocked] of [
      [0, 1.4, false],
      [2, 1.4, true],
      [2, 2.4, false],
      [-5, 1.4, true],
    ] as const) {
      const from = { x, y, z: 13.3 };
      const to = { x, y, z: 11.3 };
      expect(sight.blocksVision(from, to)).toBe(blocked);
      const arrows = new ProjectileSystem();
      arrows.launch([
        {
          projectileId: 'courtyard-cover-arrow',
          arrowProfileId: 'norse-iron-arrow',
          shooterId: KNIGHTS_TOWER_COMPANY_ID,
          factionId: 'reed',
          sequence: 1,
          releasedTick: 0,
          positionMeters: from,
          velocityMetersPerSecond: { x: 0, y: 0, z: -60 },
        },
      ]);
      arrows.advance(1, [], new Map(), walls, scenario.arenaBoundsMeters);
      expect(arrows.recentEvents().some(({ kind }) => kind === 'impact')).toBe(blocked);
      if (blocked)
        expect(arrows.recentEvents().at(-1)).toMatchObject({
          kind: 'impact',
          result: 'terrain-hit',
          positionMeters: { x, z: expect.closeTo(12.4, 8) },
        });
    }
  });

  it('brings the company through the courtyard and onto the fighting deck, then replays exactly', () => {
    const scenario = createKnightsTowerScenario();
    const battle = new BattleSession(BATTLE_ID, scenario);
    const before = new Map(
      battle
        .observe('reed')
        .ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const crossedGate = new Set<string>();
    const crossedDoor = new Set<string>();
    const climbed = new Set<string>();
    const sameLevelClearance = 2 * CHARACTER_RADIUS_METERS;
    const destinationStages = [
      ['enter-courtyard', KNIGHTS_TOWER_YARD_DESTINATION, RAISED_DECK_GROUND_ID, 450],
      ['enter-tower', TOWER_INTERIOR_DESTINATION, RAISED_DECK_GROUND_ID, 450],
      ['climb-to-deck', TOWER_PLATFORM_DESTINATION, RAISED_DECK_PLATFORM_ID, 1_600],
    ] as const;
    const stair = scenario.walkableStructure!.stairs[0];
    const stairHalfWidth = stair.widthMeters / 2;
    const firstRaisedZ =
      stair.lowerLandingMeters.z +
      (stair.upperLandingMeters.z - stair.lowerLandingMeters.z) / stair.stepCount!;
    const stairBounds = {
      minX: stair.lowerLandingMeters.x - stairHalfWidth,
      maxX: stair.lowerLandingMeters.x + stairHalfWidth,
      minZ: Math.min(firstRaisedZ, stair.upperLandingMeters.z),
      maxZ: Math.max(firstRaisedZ, stair.upperLandingMeters.z),
    };
    const expectGroundPreviewClear = (destination: GroundPointMeters, support: string) => {
      const preview = calculateRoutePreview(
        battle.observe('reed'),
        KNIGHTS_TOWER_COMPANY_ID,
        destination,
        support,
      );
      expect(preview?.kind).toBe('single-file');
      const groundLeg = preview!.points.filter(
        ({ supportId }) => supportId === RAISED_DECK_GROUND_ID,
      );
      expect(groundLeg.length).toBeGreaterThan(2);
      for (let index = 1; index < groundLeg.length; index += 1) {
        expect(
          segmentEntersBounds({ from: groundLeg[index - 1], to: groundLeg[index] }, stairBounds),
        ).toBe(false);
      }
    };
    try {
      expect(move(battle, 'blocked-by-wall', { x: 2, z: GATE_CENTER_Z })).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      for (const [command, destination, support, tickBudget] of destinationStages) {
        if (command === 'climb-to-deck') expectGroundPreviewClear(destination, support);
        expect(move(battle, command, destination, support)).toMatchObject({
          status: 'accepted',
          executeTick: battle.tick + 1,
        });
        const deadline = battle.tick + tickBudget;
        while (battle.tick < deadline) {
          battle.advanceTicks(1);
          const observation = battle.observe('reed');
          const [left, right] = observation.ownEntities.map(({ positionMeters }) => positionMeters);
          expect(
            Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z),
          ).toBeGreaterThanOrEqual(sameLevelClearance - 1e-8);
          for (const { entityId, positionMeters: to } of observation.ownEntities) {
            const from = before.get(entityId)!;
            const cross = clearanceCrossingX(from, to, GATE_CENTER_Z);
            if (cross !== undefined) {
              expect(Math.abs(cross)).toBeLessThanOrEqual(
                GATE_HALF_WIDTH - CHARACTER_RADIUS_METERS,
              );
              crossedGate.add(entityId);
            }
            const door = clearanceCrossingX(from, to, DOOR_CENTER_Z);
            if (command === 'enter-tower' && door !== undefined) {
              expect(Math.abs(door)).toBeLessThanOrEqual(DOOR_HALF_WIDTH - CHARACTER_RADIUS_METERS);
              crossedDoor.add(entityId);
            }
            const step = { from: { ...from, y: from.y + 0.8 }, to: { ...to, y: to.y + 0.8 } };
            expect(scenario.obstacles!.some((wall) => obstacleContact(step, wall))).toBe(false);
            before.set(entityId, to);
          }
          for (const { entityId, supportId } of observation.ownSurfaceAssignments!) {
            if (supportId === RAISED_DECK_STAIRS_ID) climbed.add(entityId);
          }
          if (observation.ownGroups[0].movement?.status === 'arrived') break;
        }
        const state = parseFactionObservation(battle.observe('reed'));
        expect(state.ownGroups[0].movement).toMatchObject({
          status: 'arrived',
          commandId: command,
        });
        expect(state.ownSurfaceAssignments!.map(({ supportId }) => supportId)).toEqual([
          support,
          support,
        ]);
        if (command === 'enter-courtyard') {
          const [a, b] = state.ownEntities.map(({ positionMeters }) => positionMeters);
          expect(a.z).toBeCloseTo(destination.z, 7);
          expect(b.z).toBeCloseTo(destination.z, 7);
          expect(Math.abs(a.x - b.x)).toBeCloseTo(0.9, 7);
        }
      }

      expect(crossedGate.size).toBe(2);
      expect(crossedDoor.size).toBe(2);
      expect(climbed.size).toBe(2);
      expectGroundPreviewClear(KNIGHTS_TOWER_YARD_DESTINATION, RAISED_DECK_GROUND_ID);
      const trace = battle.exportTrace();
      const replay = replayTrace(trace);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  }, 30_000);
});
