import { beforeAll, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import { marshBasinRun } from '../../packages/simulation/src/headless.js';
import {
  createMarshBasinRankScenario,
  createMarshBasinScenario,
  MARSH_BASIN_ASSEMBLY,
  MARSH_BASIN_GROUP_ID,
  MARSH_BASIN_RANK_SCENARIO_ID,
} from '../../packages/simulation/src/marshBasinScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { segmentsWithinDistance } from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE as infantry } from '../../packages/simulation/src/terrainProfiles.js';

beforeAll(initializeRapier);

it('retains the original basin and sentry around a six-warrior rank', () => {
  const original = parseScenario(createMarshBasinScenario());
  const rank = parseScenario(createMarshBasinRankScenario());
  expect(rank).toMatchObject({
    rulesetId: original.rulesetId,
    scenarioId: MARSH_BASIN_RANK_SCENARIO_ID,
    seed: original.seed,
    terrain: original.terrain,
    obstacles: original.obstacles,
    skirmish: original.skirmish,
    contactPolicy: original.contactPolicy,
  });
  expect(rank.entities.filter(({ factionId }) => factionId === 'hill')).toEqual(
    original.entities.filter(({ factionId }) => factionId === 'hill'),
  );
  expect(rank.groups[0].memberIds).toHaveLength(6);
  expect(rank.groups[0].initialFormation).toEqual({ filesPerRank: 3, facingRadians: 0 });
});

it('refuses ordinary destinations in the deep pools and keeps the rank on its original hold', () => {
  const battleId = 'marsh-rank-deep-pools';
  const battle = new BattleSession(
    battleId,
    createMarshBasinRankScenario(),
    createRapierSpatialQueries,
  );
  try {
    const before = battle.observe('reed').ownEntities.map(({ positionMeters }) => positionMeters);
    for (const x of [2, -10.5]) {
      expect(
        battle.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: `deep-pool-${x}`,
          issuerFactionId: 'reed',
          groupId: MARSH_BASIN_GROUP_ID,
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x, z: 0 } },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
    }
    battle.advanceTicks(1);
    const after = battle.observe('reed');
    expect(after.ownGroups[0].activeOrder).toEqual({ kind: 'hold' });
    expect(after.ownEntities.map(({ positionMeters }) => positionMeters)).toEqual(before);
  } finally {
    battle.dispose();
  }
});

it.each([
  { route: 'firm', arrival: 540, depth: 0, visibleTicks: 0, middleTicks: 50, laneX: -7 },
  { route: 'mud', arrival: 721, depth: 0.32, visibleTicks: 81, middleTicks: 81, laneX: 5 },
] as const)(
  'sends all six warriors along the $route route without overlapping or leaving supported terrain',
  ({ route, arrival, depth, visibleTicks, middleTicks, laneX }) => {
    const { battleId, scenario, commands, finalTick } = marshBasinRun(route, true);
    const move = commands?.[0]?.command;
    if (move?.order.kind !== 'move') throw new Error('The rank route has no opening Move command.');
    expect(move.order).not.toHaveProperty('destinationFacingRadians');
    for (const stop of move.order.remainingWaypointsMeters ?? [])
      expect(stop).not.toHaveProperty('facingRadians');
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    try {
      expect(battle.submit('reed', move)).toMatchObject({ status: 'accepted', executeTick: 1 });
      let previous = battle.observe('reed').ownEntities;
      const crossed = new Set<string>();
      const maximumDepth = new Map<string, number>();
      let sampledMiddleTicks = 0;
      let sampledVisibleTicks = 0;
      let pairedSweeps = 0;
      while (battle.tick < finalTick) {
        battle.advanceTicks(1);
        const observation = battle.observe('reed');
        const members = observation.ownEntities;
        const group = observation.ownGroups[0];
        expect(group.movement?.commandId).toBe(move.commandId);
        const midstream = new Set<string>();
        for (const [index, { entityId, positionMeters: to }] of members.entries()) {
          const from = previous[index].positionMeters;
          const sweep = { from, to };
          const footing = terrain.sample(to)!;
          expect(to.y).toBeCloseTo(footing.heightMeters, 8);
          expect(terrain.inspectSweep(sweep, infantry).traversable).toBe(true);
          maximumDepth.set(
            entityId,
            Math.max(maximumDepth.get(entityId) ?? 0, footing.waterDepthMeters),
          );
          for (let other = index + 1; other < members.length; other++) {
            expect(
              segmentsWithinDistance(
                sweep,
                {
                  from: previous[other].positionMeters,
                  to: members[other].positionMeters,
                },
                2 * infantry.radiusMeters,
              ),
            ).toBe(false);
            pairedSweeps++;
          }
          if (from.z < 0 && to.z >= 0) {
            const crossingX = from.x - ((to.x - from.x) * from.z) / (to.z - from.z);
            expect(Math.abs(crossingX - laneX)).toBeLessThan(1.2);
            crossed.add(entityId);
          }
          if (Math.abs(to.z) <= 0.8) midstream.add(entityId);
        }
        if (midstream.size > 0) {
          sampledMiddleTicks++;
          const contacts = battle.observe('hill').enemyContacts;
          if (
            contacts.some(
              ({ entityId, visibility }) => visibility === 'visible' && midstream.has(entityId),
            )
          )
            sampledVisibleTicks++;
        }
        if (group.movement?.status === 'arrived') break;
        previous = members;
      }
      const end = battle.observe('reed');
      expect(battle.tick).toBe(arrival);
      expect(pairedSweeps).toBe(arrival * 15);
      expect(crossed.size).toBe(6);
      expect(maximumDepth.size).toBe(6);
      for (const actual of maximumDepth.values()) expect(actual).toBeCloseTo(depth, 8);
      expect([sampledVisibleTicks, sampledMiddleTicks]).toEqual([visibleTicks, middleTicks]);
      expect(end.ownGroups[0]).toMatchObject({
        activeOrder: { kind: 'move', destinationMeters: { x: 0, z: MARSH_BASIN_ASSEMBLY.z } },
        formation: { filesPerRank: 3, facingRadians: 0 },
        movement: { status: 'arrived' },
      });
      expect(end.ownEntities.map(({ positionMeters }) => positionMeters)).toMatchObject(
        [11.425, 10.575].flatMap((z) =>
          [-0.85, 0, 0.85].map((x) => ({
            x: expect.closeTo(x, 8),
            y: 0.26,
            z,
          })),
        ),
      );
      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  },
  25_000,
);
