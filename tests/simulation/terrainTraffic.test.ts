import { beforeAll, describe, expect, it } from 'vitest';
import type {
  CommandOrder,
  FactionObservation,
  Scenario,
} from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { TERRAIN_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
} from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import {
  createTerrainTrafficScenario,
  terrainTrafficOrders,
  type TrafficCourse,
} from '../../packages/simulation/src/terrainTrafficScenario.js';

const battleId = 'terrain-traffic-test';
const ids = terrainTrafficOrders().map(({ groupId }) => groupId);

function issue(session: BattleSession, groupId: string, commandId: string, order: CommandOrder) {
  expect(
    session.submit('reed', {
      schemaVersion: 1,
      battleId,
      commandId,
      issuerFactionId: 'reed',
      groupId,
      groupRevision: 1,
      order,
    }).status,
  ).toBe('accepted');
}

function cross(session: BattleSession, course: TrafficCourse, selected = ids) {
  for (const { groupId, destinationMeters } of terrainTrafficOrders(course)) {
    if (selected.includes(groupId))
      issue(session, groupId, `cross-${groupId}`, { kind: 'move', destinationMeters });
  }
}

function arrival(observation: FactionObservation, groupId: string) {
  const movement = observation.ownGroups.find((group) => group.groupId === groupId)?.movement;
  return movement?.status === 'arrived' ? movement.changedTick : undefined;
}

function arrivals(observation: FactionObservation) {
  return ids.map((groupId) => arrival(observation, groupId));
}

function openCourse(course: TrafficCourse, edit?: (scenario: Scenario) => void) {
  const scenario = createTerrainTrafficScenario(course);
  edit?.(scenario);
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function verifyMotion(scenario: Scenario, session: BattleSession, limit: number) {
  const model = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const navigation = new TerrainNavigation(model, scenario.obstacles ?? []);
  let previous = session.observe('reed');
  for (let steps = 0; steps < limit; steps++) {
    session.advanceTicks(1);
    const observation = session.observe('reed');
    const sweeps = observation.ownEntities.map((entity, index) => {
      const before = previous.ownEntities[index];
      const sweep = { from: before.positionMeters, to: entity.positionMeters };
      if (sweep.from.x !== sweep.to.x || sweep.from.z !== sweep.to.z) {
        const allowance =
          characterReadiness(before.equipment!, before.condition!, before.ammunition)
            .movementSpeedMetersPerSecond / observation.tickHz;
        const cost = model.inspectSweep(sweep, INFANTRY_TRAVERSAL_PROFILE);
        if (
          !navigation.sweepClearsObstacles(sweep) ||
          !cost.traversable ||
          cost.travelCostMeters > allowance + 1e-6
        )
          throw new Error(`Unsafe movement for ${entity.entityId} at tick ${observation.tick}.`);
        if (Math.abs(model.sample(sweep.to)!.heightMeters - sweep.to.y) > 1e-8)
          throw new Error(`Invalid elevation for ${entity.entityId} at tick ${observation.tick}.`);
      }
      return sweep;
    });
    for (const [index, sweep] of sweeps.entries()) {
      if (
        sweeps
          .slice(index + 1)
          .some((other) => segmentsWithinDistance(sweep, other, CHARACTER_RADIUS_METERS * 2))
      )
        throw new Error(`Overlapping friendly sweeps at tick ${observation.tick}.`);
    }
    previous = observation;
    if (arrivals(observation).every((tick) => tick !== undefined)) return observation;
  }
  return previous;
}

beforeAll(async () => initializeRapier());

describe('S18a coordinated terrain gate navigation', () => {
  it('re-arbitrates two opposing waiters as the first pair clears the gate', () => {
    const scenario = createTerrainTrafficScenario('single');
    const legacy = openCourse('single', (value) => {
      value.rulesetId = TERRAIN_RULESET_ID;
    });
    const current = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      cross(legacy, 'single');
      cross(current, 'single');
      current.advanceTicks(1);
      const waiting = current.observe('reed');
      expect(waiting.ownGroups.slice(2).map(({ movement }) => movement?.status)).toEqual([
        'blocked',
        'blocked',
      ]);
      const firstPositions = waiting.ownEntities
        .slice(4)
        .map(({ positionMeters }) => positionMeters);
      current.advanceTicks(400);
      expect(
        current
          .observe('reed')
          .ownEntities.slice(4)
          .map(({ positionMeters }) => positionMeters),
      ).toEqual(firstPositions);
      const latest = verifyMotion(scenario, current, 1_420);
      expect(arrivals(latest).every((tick) => tick !== undefined)).toBe(true);
      expect(
        Math.min(
          ...arrivals(latest)
            .slice(2)
            .map((tick) => tick!),
        ),
      ).toBeGreaterThan(
        Math.max(
          ...arrivals(latest)
            .slice(0, 2)
            .map((tick) => tick!),
        ),
      );
      legacy.advanceTicks(latest.tick);
      expect(arrivals(legacy.observe('reed')).slice(2)).toEqual([undefined, undefined]);
      for (const { groupId, destinationMeters } of terrainTrafficOrders('single')) {
        const group = latest.ownGroups.find((candidate) => candidate.groupId === groupId)!;
        expect(group).toMatchObject({
          activeOrder: { kind: 'move', destinationMeters },
          movement: { status: 'arrived', commandId: `cross-${groupId}` },
        });
        const members = group.memberIds.map((id) =>
          latest.ownEntities.find(({ entityId }) => entityId === id)!,
        );
        expect(members[0].positionMeters.x).toBeCloseTo(destinationMeters.x - 0.425, 10);
        expect(members[1].positionMeters.x).toBeCloseTo(destinationMeters.x + 0.425, 10);
      }
    } finally {
      legacy.dispose();
      current.dispose();
    }
  }, 15_000);

  it('crosses two offset off-lattice gates on mud and slope with swept safety', () => {
    const scenario = createTerrainTrafficScenario();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      cross(session, 'double');
      const observation = verifyMotion(scenario, session, 3_600);
      expect(arrivals(observation).every((tick) => tick !== undefined)).toBe(true);
      expect(observation.tick).toBeLessThan(3_600);
      for (const { groupId, destinationMeters } of terrainTrafficOrders()) {
        const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId)!;
        expect(group.activeOrder).toMatchObject({ kind: 'move', destinationMeters });
      }
      expect(session.terrainDiagnostics()?.expandedNodes).toBeGreaterThan(0);
    } finally {
      session.dispose();
    }
  }, 15_000);

  it('lets an existing single-file transit clear when an opposing order arrives late', () => {
    const session = openCourse('single', (scenario) => {
      scenario.obstacles![0].boundsMeters.maxX = -0.55;
      scenario.obstacles![1].boundsMeters.minX = 0.55;
    });
    try {
      cross(session, 'single', [ids[0]]);
      for (let tick = 0; tick < 450; tick++) {
        session.advanceTicks(1);
        if (
          session
            .observe('reed')
            .ownEntities.slice(0, 2)
            .some(({ positionMeters }) => Math.abs(positionMeters.z) < 0.75)
        )
          break;
      }
      expect(
        session
          .observe('reed')
          .ownEntities.slice(0, 2)
          .some(({ positionMeters }) => Math.abs(positionMeters.z) < 0.75),
      ).toBe(true);
      cross(session, 'single', [ids[1]]);
      session.advanceTicks(1_600);
      const observation = session.observe('reed');
      expect(arrival(observation, ids[0])).toBeDefined();
      expect(arrival(observation, ids[1])).toBeGreaterThan(arrival(observation, ids[0])!);
    } finally {
      session.dispose();
    }
  });

  it('stages an already compressed loser without snapping it into its preferred slots', () => {
    const scenario = createTerrainTrafficScenario('single');
    scenario.obstacles![0].boundsMeters.maxX = -0.55;
    scenario.obstacles![1].boundsMeters.minX = 0.55;
    for (const entity of scenario.entities.slice(0, 2)) entity.positionMeters.z = 2.4;
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      cross(session, 'single', [ids[1]]);
      for (let tick = 0; tick < 250; tick++) {
        session.advanceTicks(1);
        const [left, right] = session.observe('reed').ownEntities.slice(2, 4);
        if (Math.abs(left.positionMeters.z - right.positionMeters.z) > 0.35) break;
      }
      const before = session.observe('reed');
      const [left, right] = before.ownEntities.slice(2, 4);
      expect(Math.abs(left.positionMeters.z - right.positionMeters.z)).toBeGreaterThan(0.35);
      expect(left.positionMeters.z).toBeLessThan(-0.8);
      expect(right.positionMeters.z).toBeLessThan(-0.8);
      cross(session, 'single', [ids[0]]);
      const after = verifyMotion(scenario, session, 1_800);
      expect(arrival(after, ids[0])).toBeDefined();
      expect(arrival(after, ids[1])).toBeGreaterThan(arrival(after, ids[0])!);
      const [first, second] = after.ownEntities.slice(2, 4);
      expect(second.positionMeters.x - first.positionMeters.x).toBeCloseTo(0.85, 10);
      expect(second.positionMeters.z).toBeCloseTo(first.positionMeters.z, 10);
    } finally {
      session.dispose();
    }
  }, 15_000);

  it('recovers automatically when a friendly warrior vacates the gate', () => {
    const session = openCourse('single', (scenario) => {
      scenario.entities[4].positionMeters = { x: 0, y: 0, z: 0 };
      scenario.groups[2].memberIds = ['reed-2-0'];
      scenario.groups[3].memberIds.push('reed-2-1');
    });
    try {
      cross(session, 'single', ids.slice(0, 2));
      session.advanceTicks(180);
      const blocked = session.observe('reed');
      expect(blocked.ownGroups.slice(0, 2).map(({ movement }) => movement?.reason)).toEqual([
        'occupied',
        'occupied',
      ]);
      issue(session, ids[2], 'vacate-throat', { kind: 'move', destinationMeters: { x: -8, z: 4 } });
      session.advanceTicks(1_800);
      const settled = session.observe('reed');
      expect(
        arrivals(settled)
          .slice(0, 3)
          .every((tick) => tick !== undefined),
      ).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('invalidates an occupied reservation when its winning order is replaced', () => {
    const session = openCourse('single');
    try {
      cross(session, 'single', ids.slice(0, 2));
      session.advanceTicks(18);
      const before = session.observe('reed');
      expect(before.ownGroups[0].movement?.reason).toBe('occupied');
      issue(session, ids[0], 'move-out-of-the-approach', {
        kind: 'move',
        destinationMeters: { x: 6, z: 6 },
      });
      session.advanceTicks(1_200);
      const after = session.observe('reed');
      expect(after.ownGroups[0].movement?.commandId).toBe('move-out-of-the-approach');
      expect(
        arrivals(after)
          .slice(0, 2)
          .every((tick) => tick !== undefined),
      ).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('releases the other transits when a staging warrior collapses from a wound', () => {
    const session = openCourse('single', (scenario) => {
      const warrior = scenario.entities.find(({ entityId }) => entityId === 'reed-1-0')!;
      warrior.condition = {
        ...warrior.condition!,
        wounds: [{ woundId: 'ongoing-bleed', region: 'left-leg', kind: 'cut', severity: 0.6 }],
        bloodLossFraction: 0.41994,
      };
    });
    try {
      cross(session, 'single', ids.slice(0, 2));
      session.advanceTicks(2);
      const interrupted = session.observe('reed');
      expect(
        interrupted.ownEntities.find(({ entityId }) => entityId === 'reed-1-0')?.condition
          ?.incapacitated,
      ).toBe(true);
      expect(interrupted.ownGroups[1]).toMatchObject({
        revision: 2,
        memberIds: ['reed-1-1'],
        activeOrder: { kind: 'hold' },
      });
      session.advanceTicks(1_200);
      expect(arrival(session.observe('reed'), ids[0])).toBeDefined();
    } finally {
      session.dispose();
    }
  });

  it('does not plan around an unseen sentry outside physical contact', () => {
    function behindScreen(x: number) {
      return openCourse('single', (scenario) => {
        scenario.entities.at(-1)!.positionMeters.x = x;
        for (const screenX of [-11, 11])
          scenario.obstacles!.push({
            obstacleId: `sentry-screen-${screenX}`,
            boundsMeters: { minX: screenX - 0.4, maxX: screenX + 0.4, minZ: -13.8, maxZ: 13.8 },
            heightMeters: 3,
          });
      });
    }
    const east = behindScreen(14);
    const west = behindScreen(-14);
    try {
      cross(east, 'single');
      cross(west, 'single');
      for (let tick = 0; tick < 1_500; tick += 30) {
        east.advanceTicks(30);
        west.advanceTicks(30);
        const left = east.observe('reed');
        const right = west.observe('reed');
        expect(left.enemyContacts).toEqual([]);
        expect(right.enemyContacts).toEqual([]);
        expect(left.ownGroups).toEqual(right.ownGroups);
        expect(left.ownEntities.map(({ positionMeters }) => positionMeters)).toEqual(
          right.ownEntities.map(({ positionMeters }) => positionMeters),
        );
      }
    } finally {
      east.dispose();
      west.dispose();
    }
  });

  it('preserves the full active trace through replay, pause, and equal ticks at all rates', () => {
    const scenario = createTerrainTrafficScenario('single');
    const direct = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      cross(direct, 'single');
      direct.advanceTicks(1_500);
      const trace = direct.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
      for (const rate of [1, 2, 4] as const) {
        const scheduled = new BattleSession(battleId, scenario, createRapierSpatialQueries);
        try {
          const clock = new FixedTickScheduler(0, 0);
          cross(scheduled, 'single');
          expect(clock.pulse(25).steps).toBe(0);
          expect(scheduled.tick).toBe(0);
          let wall = 25;
          clock.setRate(rate, wall);
          while (scheduled.tick < 1_500) {
            wall += 5;
            scheduled.advanceTicks(clock.pulse(wall).steps);
          }
          expect(scheduled.exportTrace()).toEqual(trace);
        } finally {
          scheduled.dispose();
        }
      }
    } finally {
      direct.dispose();
    }
  }, 15_000);
});
