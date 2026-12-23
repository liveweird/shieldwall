import { describe, expect, it } from 'vitest';

import { parseFactionObservation, type Scenario } from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { createChokepointScenario } from '../../packages/simulation/src/demoScenario.js';
import { GROUP_SPEED_METERS_PER_SECOND } from '../../packages/simulation/src/movement.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  ADAPTIVE_MOVEMENT_RULESET_ID,
  BattleSession,
  RAPIER_SPATIAL_RULESET_ID,
} from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  STATIC_SAFETY_METERS,
  segmentsWithinDistance,
} from '../../packages/simulation/src/spatial.js';

function fixture(gateWidth = 1.8): Scenario {
  const memberIds = Array.from({ length: 8 }, (_, index) => `blue-${index}`);
  return {
    schemaVersion: 1,
    scenarioId: 'narrow-gate',
    rulesetId: ADAPTIVE_MOVEMENT_RULESET_ID,
    seed: 33,
    tickHz: 30,
    arenaBoundsMeters: { minX: -16, maxX: 16, minZ: -14, maxZ: 14 },
    factionIds: ['blue', 'red'],
    entities: [
      ...memberIds.map((entityId, index) => ({
        entityId,
        factionId: 'blue',
        speciesId: 'human',
        capabilities: ['group-movement' as const],
        positionMeters: { x: -7 + index * 2, y: 0, z: 8 },
        facingRadians: Math.PI,
      })),
      {
        entityId: 'red-0',
        factionId: 'red',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: { x: 10, y: 0, z: -11 },
        facingRadians: 0,
      },
    ],
    groups: [
      { groupId: 'line', factionId: 'blue', memberIds },
      { groupId: 'sentry', factionId: 'red', memberIds: ['red-0'] },
    ],
    obstacles: [
      {
        obstacleId: 'west-wall',
        boundsMeters: { minX: -16, maxX: -gateWidth / 2, minZ: -1, maxZ: 1 },
        heightMeters: 1.1,
      },
      {
        obstacleId: 'east-wall',
        boundsMeters: { minX: gateWidth / 2, maxX: 16, minZ: -1, maxZ: 1 },
        heightMeters: 1.1,
      },
    ],
    contactPolicy: 'all-visible-sandbox',
  };
}

function command(commandId: string, x: number, z: number) {
  return {
    schemaVersion: 1 as const,
    battleId: 'adaptive-test',
    issuerFactionId: 'blue',
    groupId: 'line',
    groupRevision: 1,
    commandId,
    order: { kind: 'move' as const, destinationMeters: { x, z } },
  };
}

describe('adaptive formation movement', () => {
  it('passes a narrow gate without tunnelling, overlaps or speed violations and restores the line', () => {
    const scenario = fixture();
    const session = new BattleSession('adaptive-test', scenario);
    session.submit('blue', command('through-gate', 0, -8));
    let before = session.observe('blue').ownEntities;
    let crossed = false;
    for (let tick = 0; tick < 2400; tick++) {
      session.advanceTicks(1);
      const observation = session.observe('blue');
      const after = observation.ownEntities;
      for (let left = 0; left < after.length; left++) {
        const from = before[left].positionMeters;
        const to = after[left].positionMeters;
        expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeLessThanOrEqual(
          GROUP_SPEED_METERS_PER_SECOND / 30 + 1e-8,
        );
        if (to.z >= -1 && to.z <= 1) {
          crossed = true;
          expect(Math.abs(to.x)).toBeLessThanOrEqual(
            0.9 - CHARACTER_RADIUS_METERS - STATIC_SAFETY_METERS + 1e-8,
          );
        }
        for (const { boundsMeters: bounds } of scenario.obstacles ?? []) {
          const nearestX = Math.max(bounds.minX, Math.min(to.x, bounds.maxX));
          const nearestZ = Math.max(bounds.minZ, Math.min(to.z, bounds.maxZ));
          expect(Math.hypot(to.x - nearestX, to.z - nearestZ)).toBeGreaterThanOrEqual(
            CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS - 1e-8,
          );
        }
        for (let right = left + 1; right < after.length; right++) {
          expect(
            segmentsWithinDistance(
              { from, to },
              { from: before[right].positionMeters, to: after[right].positionMeters },
              CHARACTER_RADIUS_METERS * 2,
            ),
          ).toBe(false);
        }
      }
      before = after;
      if (observation.ownGroups[0].movement?.status === 'arrived') break;
    }
    const final = session.observe('blue');
    expect(crossed).toBe(true);
    expect(final.ownGroups[0].movement?.status).toBe('arrived');
    expect(final.ownEntities.map((entity) => entity.positionMeters)).toEqual(
      scenario.entities.slice(0, 8).map((entity) => ({ ...entity.positionMeters, z: -8 })),
    );
    expect(parseFactionObservation(final)).toEqual(final);
    expect(replayTrace(session.exportTrace()).exportTrace()).toEqual(session.exportTrace());
  });

  it('reports an impassable gate without advancing the group', () => {
    const scenario = fixture(0.5);
    const session = new BattleSession('adaptive-test', scenario);
    session.submit('blue', command('blocked-gate', 0, -8));
    session.advanceTicks(10);
    expect(session.observe('blue').ownGroups[0].movement).toMatchObject({
      status: 'blocked',
      reason: 'no-route',
    });
    expect(session.observe('blue').ownEntities).toEqual(scenario.entities.slice(0, 8));
  });

  it('uses the same passage logic through a perpendicular opening', () => {
    const scenario = fixture();
    scenario.arenaBoundsMeters = { minX: -14, maxX: 14, minZ: -16, maxZ: 16 };
    for (const entity of scenario.entities) {
      const { x, z } = entity.positionMeters;
      entity.positionMeters = { x: z, y: 0, z: x };
    }
    for (const obstacle of scenario.obstacles ?? []) {
      const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
      obstacle.boundsMeters = { minX: minZ, maxX: maxZ, minZ: minX, maxZ: maxX };
    }
    const session = new BattleSession('adaptive-test', scenario);
    session.submit('blue', command('perpendicular-gate', -8, 0));
    session.advanceTicks(2400);
    const final = session.observe('blue');
    expect(final.ownGroups[0].movement?.status).toBe('arrived');
    expect(final.ownEntities.map((entity) => entity.positionMeters)).toEqual(
      scenario.entities.slice(0, 8).map((entity) => ({ ...entity.positionMeters, x: -8 })),
    );
  });

  it('tries the mirrored reformation lane when the preferred lane is obstructed', () => {
    const scenario = createChokepointScenario();
    scenario.obstacles!.push({
      obstacleId: 'staging-rock',
      boundsMeters: { minX: -13.65, maxX: -12.85, minZ: -4.6, maxZ: -3.8 },
      heightMeters: 1,
    });
    const session = new BattleSession('adaptive-test', scenario);
    session.submit('reed', {
      ...command('alternate-lane', -7, -6),
      issuerFactionId: 'reed',
      groupId: 'reed-line',
    });
    session.advanceTicks(3000);
    expect(session.observe('reed').ownGroups[0].movement?.status).toBe('arrived');
    expect(
      session
        .observe('reed')
        .ownEntities.slice(0, 8)
        .map((entity) => entity.positionMeters),
    ).toEqual(scenario.entities.slice(0, 8).map((entity) => ({ ...entity.positionMeters, z: -6 })));
  });

  it('is deterministic at equal ticks across supported battle rates', () => {
    const scenario = fixture();
    const direct = new BattleSession('adaptive-test', scenario);
    direct.submit('blue', command('through-gate', 0, -8));
    direct.advanceTicks(120);
    for (const rate of [1, 2, 4] as const) {
      const scheduled = new BattleSession('adaptive-test', scenario);
      const clock = new FixedTickScheduler(0, rate);
      scheduled.submit('blue', command('through-gate', 0, -8));
      let wallMs = 0;
      while (scheduled.tick < 120) {
        wallMs += 5;
        scheduled.advanceTicks(clock.pulse(wallMs).steps);
      }
      expect(scheduled.exportTrace()).toEqual(direct.exportTrace());
    }
  });

  it('detours around a stationary warrior in open ground without overlapping it', () => {
    const scenario = fixture();
    scenario.obstacles = [];
    scenario.entities = [scenario.entities[0], scenario.entities[8]];
    scenario.entities[0].positionMeters = { x: -3, y: 0, z: 0 };
    scenario.entities[1].positionMeters = { x: 0, y: 0, z: 0 };
    scenario.groups[0].memberIds = ['blue-0'];
    const session = new BattleSession('adaptive-test', scenario);
    session.submit('blue', command('detour', 3, 0));
    let maximumAbsZ = 0;
    for (let tick = 0; tick < 600; tick++) {
      session.advanceTicks(1);
      const { x, z } = session.observe('blue').ownEntities[0].positionMeters;
      maximumAbsZ = Math.max(maximumAbsZ, Math.abs(z));
      expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(2 * CHARACTER_RADIUS_METERS - 1e-8);
      if (session.observe('blue').ownGroups[0].movement?.status === 'arrived') break;
    }
    expect(maximumAbsZ).toBeGreaterThanOrEqual(2 * CHARACTER_RADIUS_METERS - 1e-8);
    expect(session.observe('blue').ownGroups[0].movement?.status).toBe('arrived');
    expect(session.observe('blue').ownEntities[0].positionMeters).toMatchObject({ x: 3, z: 0 });
  });

  it('resumes a single-file advance after an occupied gate clears', () => {
    const scenario = fixture(1.2);
    scenario.entities[8].positionMeters = { x: 0, y: 0, z: 0 };
    const session = new BattleSession('adaptive-test', scenario);
    session.submit('blue', command('through-gate', 0, -8));
    for (let tick = 0; tick < 1200; tick++) {
      const before = session.observe('blue').ownEntities;
      session.advanceTicks(1);
      const observation = session.observe('blue');
      if (observation.ownGroups[0].movement?.status === 'blocked') {
        expect(observation.ownEntities).toEqual(before);
      }
    }
    expect(session.observe('blue').ownGroups[0].movement).toMatchObject({
      status: 'blocked',
      reason: 'occupied',
    });
    const waiting = session.observe('blue').ownEntities;
    session.advanceTicks(60);
    expect(session.observe('blue').ownEntities).toEqual(waiting);
    session.submit('red', {
      ...command('clear-gate', 10, -11),
      issuerFactionId: 'red',
      groupId: 'sentry',
    });
    session.advanceTicks(3000);
    expect(session.observe('blue').ownGroups[0].movement?.status).toBe('arrived');
    expect(session.observe('red').ownGroups[0].movement?.status).toBe('arrived');
  });

  it('holds during compression and can return to the original formation from actual positions', () => {
    const scenario = fixture();
    const session = new BattleSession('adaptive-test', scenario);
    session.submit('blue', command('through-gate', 0, -8));
    session.advanceTicks(90);
    const beforeHold = session.observe('blue').ownEntities;
    expect(beforeHold).not.toEqual(scenario.entities.slice(0, 8));
    session.submit('blue', { ...command('hold', 0, 0), order: { kind: 'hold' } });
    session.advanceTicks(30);
    expect(session.observe('blue').ownEntities).toEqual(beforeHold);
    expect(session.observe('blue').ownGroups[0].movement?.status).toBe('holding');
    session.submit('blue', command('return', 0, 8));
    session.advanceTicks(1);
    for (const [index, entity] of session.observe('blue').ownEntities.entries()) {
      const before = beforeHold[index].positionMeters;
      expect(
        Math.hypot(entity.positionMeters.x - before.x, entity.positionMeters.z - before.z),
      ).toBeLessThanOrEqual(GROUP_SPEED_METERS_PER_SECOND / 30 + 1e-8);
    }
    session.advanceTicks(3000);
    expect(session.observe('blue').ownGroups[0].movement?.status).toBe('arrived');
    expect(session.observe('blue').ownEntities.map((entity) => entity.positionMeters)).toEqual(
      scenario.entities.slice(0, 8).map((entity) => entity.positionMeters),
    );
    expect(replayTrace(session.exportTrace()).exportTrace()).toEqual(session.exportTrace());
  });

  it.each([ADAPTIVE_MOVEMENT_RULESET_ID, RAPIER_SPATIAL_RULESET_ID])(
    'moves a sixteen-warrior formation through a gap in a 100-versus-100 roster (%s)',
    async (rulesetId) => {
      const scenario = fixture();
      scenario.rulesetId = rulesetId;
      if (rulesetId === RAPIER_SPATIAL_RULESET_ID) await initializeRapier();
      scenario.arenaBoundsMeters = { minX: -40, maxX: 40, minZ: -30, maxZ: 30 };
      scenario.obstacles![0].boundsMeters.minX = -40;
      scenario.obstacles![1].boundsMeters.maxX = 40;
      const template = scenario.entities[0];
      const line = Array.from({ length: 16 }, (_, index) => ({
        ...template,
        entityId: `blue-line-${index}`,
        positionMeters: { x: -7 + (index % 8) * 2, y: 0, z: 7 + Math.floor(index / 8) * 2 },
      }));
      const reserve = Array.from({ length: 84 }, (_, index) => ({
        ...template,
        entityId: `blue-reserve-${index}`,
        positionMeters: { x: -30 + (index % 21) * 3, y: 0, z: 16 + Math.floor(index / 21) * 3 },
      }));
      const opponent = Array.from({ length: 100 }, (_, index) => ({
        ...template,
        entityId: `red-line-${index}`,
        factionId: 'red',
        positionMeters: { x: -28.5 + (index % 20) * 3, y: 0, z: -16 - Math.floor(index / 20) * 3 },
      }));
      scenario.entities = [...line, ...reserve, ...opponent];
      scenario.groups = [
        { groupId: 'line', factionId: 'blue', memberIds: line.map((entity) => entity.entityId) },
        {
          groupId: 'reserve',
          factionId: 'blue',
          memberIds: reserve.map((entity) => entity.entityId),
        },
        {
          groupId: 'opponent',
          factionId: 'red',
          memberIds: opponent.map((entity) => entity.entityId),
        },
      ];
      const session = new BattleSession('adaptive-test', scenario, createRapierSpatialQueries);
      try {
        session.submit('blue', command('larger-passage', 0, -8));
        for (let ticks = 0; ticks < 4500; ticks += 30) {
          session.advanceTicks(30);
          if (session.observe('blue').ownGroups[0].movement?.status === 'arrived') break;
        }
        const final = session.observe('blue');
        expect(
          final.ownGroups[0].movement?.status,
          JSON.stringify({
            movement: final.ownGroups[0].movement,
            positions: final.ownEntities
              .slice(0, 16)
              .map(({ entityId, positionMeters }) => ({ entityId, positionMeters })),
          }),
        ).toBe('arrived');
        expect(final.ownEntities.slice(0, 16).map((entity) => entity.positionMeters)).toEqual(
          line.map((entity) => ({ ...entity.positionMeters, z: entity.positionMeters.z - 16 })),
        );
        expect(final.ownEntities.slice(16)).toEqual(reserve);
        expect(session.observe('red').ownEntities).toEqual(opponent);
        if (rulesetId === RAPIER_SPATIAL_RULESET_ID)
          expect(session.spatialDiagnostics()?.shapeCasts).toBeGreaterThan(100);
      } finally {
        session.dispose();
      }
    },
  );
});
