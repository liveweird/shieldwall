import { beforeAll, describe, expect, it } from 'vitest';

import type { ArenaObstacle, Scenario } from '../../packages/contracts/src/index.js';
import { GROUP_SPEED_METERS_PER_SECOND } from '../../packages/simulation/src/movement.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession, CROWD_MOVEMENT_RULESET_ID } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
} from '../../packages/simulation/src/spatial.js';

const BATTLE_ID = 'dense-passage-test';
const MAXIMUM_STEP_METERS = GROUP_SPEED_METERS_PER_SECOND / 30;

function gate(
  obstaclePrefix: string,
  centerX: number,
  centerZ: number,
  width: number,
): ArenaObstacle[] {
  return [
    {
      obstacleId: `${obstaclePrefix}-west`,
      boundsMeters: {
        minX: -8,
        maxX: centerX - width / 2,
        minZ: centerZ - 0.2,
        maxZ: centerZ + 0.2,
      },
      heightMeters: 1.1,
    },
    {
      obstacleId: `${obstaclePrefix}-east`,
      boundsMeters: {
        minX: centerX + width / 2,
        maxX: 8,
        minZ: centerZ - 0.2,
        maxZ: centerZ + 0.2,
      },
      heightMeters: 1.1,
    },
  ];
}

function fixture(memberCount: number, obstacles: ArenaObstacle[]): Scenario {
  const memberIds = Array.from({ length: memberCount }, (_, index) => `blue-${index}`);
  return {
    schemaVersion: 1,
    scenarioId: `dense-${memberCount}`,
    rulesetId: CROWD_MOVEMENT_RULESET_ID,
    seed: 91,
    tickHz: 30,
    arenaBoundsMeters: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 },
    factionIds: ['blue', 'red'],
    entities: [
      ...memberIds.map((entityId, index) => ({
        entityId,
        factionId: 'blue',
        speciesId: 'human',
        capabilities: ['group-movement' as const],
        positionMeters: { x: (index - (memberCount - 1) / 2) * 0.85, y: 0, z: 6 },
        facingRadians: Math.PI,
      })),
      {
        entityId: 'red-0',
        factionId: 'red',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: { x: 7, y: 0, z: -7 },
        facingRadians: 0,
      },
    ],
    groups: [
      { groupId: 'line', factionId: 'blue', memberIds },
      { groupId: 'sentry', factionId: 'red', memberIds: ['red-0'] },
    ],
    obstacles,
    contactPolicy: 'all-visible-sandbox',
  };
}

function runPassage(scenario: Scenario, maximumTicks: number) {
  const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
  try {
    session.submit('blue', {
      schemaVersion: 1,
      battleId: BATTLE_ID,
      issuerFactionId: 'blue',
      groupId: 'line',
      groupRevision: 1,
      commandId: 'move-through-dense-gates',
      order: { kind: 'move', destinationMeters: { x: 0, z: -6 } },
    });
    let before = session.observe('blue').ownEntities;
    let arrivalTick: number | undefined;
    for (let tick = 1; tick <= maximumTicks; tick += 1) {
      session.advanceTicks(1);
      const observation = session.observe('blue');
      const after = observation.ownEntities;
      for (let left = 0; left < after.length; left += 1) {
        const leftSweep = {
          from: before[left].positionMeters,
          to: after[left].positionMeters,
        };
        expect(
          Math.hypot(leftSweep.to.x - leftSweep.from.x, leftSweep.to.z - leftSweep.from.z),
        ).toBeLessThanOrEqual(MAXIMUM_STEP_METERS + 1e-8);
        for (let right = left + 1; right < after.length; right += 1) {
          expect(
            segmentsWithinDistance(
              leftSweep,
              { from: before[right].positionMeters, to: after[right].positionMeters },
              CHARACTER_RADIUS_METERS * 2,
            ),
          ).toBe(false);
        }
      }
      before = after;
      if (observation.ownGroups[0].movement?.status === 'arrived') {
        arrivalTick = tick;
        break;
      }
    }

    expect(
      arrivalTick,
      JSON.stringify({
        movement: session.observe('blue').ownGroups[0].movement,
        positions: session
          .observe('blue')
          .ownEntities.map(({ entityId, positionMeters }) => ({ entityId, positionMeters })),
      }),
    ).toBeDefined();
    expect(arrivalTick).toBeLessThanOrEqual(maximumTicks);
    const final = session.observe('blue').ownEntities;
    const expected = scenario.entities.slice(0, scenario.groups[0].memberIds.length);
    for (const [index, entity] of final.entries()) {
      expect(entity.positionMeters.x).toBeCloseTo(expected[index].positionMeters.x, 12);
      expect(entity.positionMeters.z).toBeCloseTo(-6, 12);
      expect(entity.positionMeters.y).toBe(0);
    }
    return arrivalTick!;
  } finally {
    session.dispose();
  }
}

describe('dense formation passage recovery', () => {
  beforeAll(async () => {
    await initializeRapier();
  });

  it.each([
    [2, 1.1],
    [2, 1.8],
    [4, 1.1],
    [4, 1.8],
    [8, 1.1],
    [8, 1.8],
  ] as const)('moves a dense %i-warrior line through a %f m gate', (memberCount, width) => {
    const scenario = fixture(memberCount, gate('center', 0, 0, width));
    expect(runPassage(scenario, 1800)).toBeLessThanOrEqual(1800);
  });

  it('moves a dense line through two successive offset gates', () => {
    const scenario = fixture(8, [...gate('north', -1, 2, 1.8), ...gate('south', 1, -2, 1.8)]);
    expect(runPassage(scenario, 2400)).toBeLessThanOrEqual(2400);
  });
});
