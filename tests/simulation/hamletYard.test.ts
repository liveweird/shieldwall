import { beforeAll, describe, expect, it } from 'vitest';
import { parseScenario, type PositionMeters } from '../../packages/contracts/src/index.js';
import { createCliffHamletScenario } from '../../packages/simulation/src/cliffHamletScenario.js';
import { createHamletYardScenario } from '../../packages/simulation/src/hamletYardScenario.js';
import { hamletYardRun } from '../../packages/simulation/src/headless.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';

beforeAll(async () => {
  await initializeRapier();
});

describe('Hamlet Yard', () => {
  it('adds a separate layout with the original terrain and 12v12 roster', () => {
    const seed = 12;
    const original = createCliffHamletScenario(seed);
    const scenario = createHamletYardScenario(seed);
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(scenario.scenarioId).toBe('hamlet-yard');
    expect(scenario.seed).toBe(seed);
    expect(scenario.rulesetId).toBe(original.rulesetId);
    expect(scenario.terrain).toEqual(original.terrain);
    expect(scenario.entities).toEqual(original.entities);
    expect(scenario.groups).toEqual(original.groups);
    expect(scenario.obstacles).toEqual(expect.arrayContaining(original.obstacles!));
    expect(
      scenario.obstacles?.find(({ obstacleId }) => obstacleId === 'hamlet-yard-well'),
    ).toBeDefined();
  });

  it('leaves the gateway clear and blocks movement, sight and arrows at solid panels', () => {
    const scenario = createHamletYardScenario();
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const navigation = new TerrainNavigation(terrain, scenario.obstacles!);
    const visibility = createBattleVisibilityGeometry(scenario.obstacles!, terrain);

    const shot = (origin: PositionMeters) => {
      const projectiles = new ProjectileSystem();
      projectiles.launch([
        {
          projectileId: 'hamlet-yard-cover-arrow',
          shooterId: 'hamlet-yard-cover-shooter',
          factionId: 'reed',
          arrowProfileId: 'norse-iron-arrow',
          sequence: 1,
          releasedTick: 0,
          positionMeters: origin,
          velocityMetersPerSecond: { x: 35, y: 0, z: 0 },
        },
      ]);
      for (let tick = 1; tick <= 4; tick += 1)
        projectiles.advance(tick, [], new Map(), scenario.obstacles!, terrain.bounds, terrain);
      return projectiles;
    };

    const gate = { from: { x: 1, y: 2.15, z: -15.4 }, to: { x: 4, y: 2.15, z: -15.4 } };
    const fence = { from: { ...gate.from, z: -12.5 }, to: { ...gate.to, z: -12.5 } };
    expect(navigation.sweepIsClear(gate)).toBe(true);
    expect(navigation.sweepIsClear(fence)).toBe(false);
    expect(visibility.blocksVision(gate.from, gate.to)).toBe(false);
    expect(visibility.blocksVision(fence.from, fence.to)).toBe(true);
    const throughGate = shot(gate.from);
    expect(throughGate.observe()[0]?.positionMeters.x).toBeGreaterThan(gate.to.x);
    const fenceImpact = shot(fence.from)
      .recentEvents()
      .find(({ kind }) => kind === 'impact');
    expect(fenceImpact).toMatchObject({ result: 'terrain-hit' });
    expect(fenceImpact?.positionMeters.x).toBeCloseTo(2, 6);

    const well = { from: { x: 5.5, y: 1.4, z: -14.7 }, to: { x: 8.5, y: 1.4, z: -14.7 } };
    expect(navigation.sweepIsClear(well)).toBe(false);
    expect(visibility.blocksVision(well.from, well.to)).toBe(true);
    expect(visibility.blocksVision({ ...well.from, y: 2.15 }, { ...well.to, y: 2.15 })).toBe(false);
    const wellImpact = shot(well.from)
      .recentEvents()
      .find(({ kind }) => kind === 'impact');
    expect(wellImpact).toMatchObject({ result: 'terrain-hit' });
    expect(wellImpact?.positionMeters.x).toBeCloseTo(6.45, 6);
  });

  it.each(['open', 'yard'] as const)(
    'brings the full rank to the %s destination and replays the executed move exactly',
    (approach) => {
      const { battleId, scenario, commands, finalTick } = hamletYardRun(approach);
      const opening = commands![0];
      const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      try {
        const wall = scenario.groups.find(({ groupId }) => groupId === 'reed-wall')!;
        const members = new Set(wall.memberIds);
        const prior = new Map(
          scenario.entities
            .filter(({ entityId }) => members.has(entityId))
            .map(({ entityId, positionMeters }) => [entityId, positionMeters]),
        );
        const crossedGate = new Set<string>();
        const phases = new Set<string>();
        const solids = scenario.obstacles!.filter(({ obstacleId }) =>
          obstacleId.startsWith('hamlet-yard-'),
        );
        battle.advanceTicks(opening.receivedTick);
        expect(battle.submit(opening.boundFactionId, opening.command).status).toBe('accepted');

        while (battle.tick < finalTick) {
          battle.advanceTicks(1);
          const observation = battle.observe('reed');
          const group = observation.ownGroups.find(({ groupId }) => groupId === wall.groupId)!;
          if (group.movement?.phase) phases.add(group.movement.phase);
          for (const { entityId, positionMeters } of observation.ownEntities) {
            const previous = prior.get(entityId);
            if (!previous) continue;
            const { x, z } = positionMeters;
            expect(
              solids.some(
                ({ boundsMeters: b }) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ,
              ),
            ).toBe(false);

            const thresholdX = 2.175;
            if (previous.x < thresholdX && x >= thresholdX) {
              const crossingZ =
                previous.z + ((thresholdX - previous.x) / (x - previous.x)) * (z - previous.z);
              expect(crossingZ).toBeGreaterThan(-16.8);
              expect(crossingZ).toBeLessThan(-14);
              crossedGate.add(entityId);
            }
            prior.set(entityId, positionMeters);
          }
          if (group.movement?.status === 'arrived') break;
        }

        const group = battle
          .observe('reed')
          .ownGroups.find(({ groupId }) => groupId === wall.groupId)!;
        expect(group.movement?.status).toBe('arrived');
        expect(crossedGate.size).toBe(approach === 'yard' ? members.size : 0);
        expect([...phases]).toEqual(
          approach === 'yard' ? ['compressing', 'traversing', 'reforming'] : [],
        );
        const trace = battle.exportTrace();
        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(replay.exportTrace()).toEqual(trace);
        } finally {
          replay.dispose();
        }
      } finally {
        battle.dispose();
      }
    },
    30_000,
  );
});
