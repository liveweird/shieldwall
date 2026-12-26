import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseScenario,
  type ArenaObstacle,
  type PositionMeters,
} from '../../packages/contracts/src/index.js';
import { lowArcVelocity } from '../../packages/simulation/src/ballistics.js';
import { flankingOrders } from '../../packages/simulation/src/headless.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  createFlankingScenario,
  FLANKING_APPROACHES,
  FLANKING_BUILDING_ID,
  FLANKING_TREE_ID,
  FLANKING_WAYPOINTS,
} from '../../packages/simulation/src/flankingScenario.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { measureFlankingTrial } from '../../scripts/qualification/flanking.js';

beforeAll(async () => {
  await initializeRapier();
});

function probeArrow(
  from: PositionMeters,
  to: PositionMeters,
  terrain: TerrainModel,
  obstacles: readonly ArenaObstacle[],
) {
  const projectiles = new ProjectileSystem();
  const velocity = lowArcVelocity(from, to, 45)!;
  projectiles.launch([
    {
      projectileId: 'flanking-qualification-arrow',
      shooterId: 'qualification-archer',
      factionId: 'hill',
      arrowProfileId: 'norse-iron-arrow',
      sequence: 1,
      releasedTick: 0,
      positionMeters: from,
      velocityMetersPerSecond: velocity,
    },
  ]);
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  let passedEnd = false;
  for (let tick = 1; tick <= 15; tick += 1) {
    projectiles.advance(tick, [], new Map(), obstacles, terrain.bounds, terrain);
    const position = projectiles.observe()[0]?.positionMeters;
    if (position && dx * (position.x - to.x) + dz * (position.z - to.z) >= 0) {
      passedEnd = true;
    }
  }
  const impact = projectiles
    .recentEvents()
    .find((event) => event.kind === 'impact' && event.result === 'terrain-hit');
  return { impact, passedEnd };
}

describe('Flanking Trial qualification', () => {
  it('changes only the first order across matched 12v12 openings', () => {
    const open = createFlankingScenario('open');
    const sheltered = createFlankingScenario('sheltered');
    expect(parseScenario(open)).toEqual(open);
    expect(parseScenario(sheltered)).toEqual(sheltered);
    expect({ ...sheltered, scenarioId: open.scenarioId }).toEqual(open);
    for (const factionId of ['reed', 'hill']) {
      const roster = open.entities.filter((entity) => entity.factionId === factionId);
      expect(roster).toHaveLength(12);
      expect(roster.filter(({ equipment }) => equipment?.ranged)).toHaveLength(4);
    }
    for (const approach of FLANKING_APPROACHES) {
      expect(flankingOrders(approach)[0].order).toMatchObject({
        kind: 'move',
        destinationMeters: FLANKING_WAYPOINTS[approach],
      });
    }
    expect(flankingOrders('open').slice(1)).toEqual(flankingOrders('sheltered').slice(1));
  });

  it.each([FLANKING_TREE_ID, FLANKING_BUILDING_ID])(
    'uses the same solid %s for sight, arrow flight and a walkable detour',
    (obstacleId) => {
      const scenario = createFlankingScenario();
      const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
      const obstacle = scenario.obstacles!.find(
        (candidate) => candidate.obstacleId === obstacleId,
      )!;
      const bounds = obstacle.boundsMeters;
      const x = (bounds.minX + bounds.maxX) / 2;
      const from = { x, z: bounds.minZ - 1.5 };
      const to = { x, z: bounds.maxZ + 1.5 };
      const height = (obstacle.baseElevationMeters ?? 0) + 1.7;
      const eyeFrom = { ...from, y: height };
      const eyeTo = { ...to, y: height };
      const visibility = createBattleVisibilityGeometry([obstacle]);
      expect(visibility.blocksVision(eyeFrom, eyeTo)).toBe(true);
      expect(
        visibility.blocksVision(
          { ...eyeFrom, x: bounds.minX - 1 },
          {
            ...eyeTo,
            x: bounds.minX - 1,
          },
        ),
      ).toBe(false);

      expect(probeArrow(eyeFrom, eyeTo, terrain, [obstacle]).impact?.positionMeters.z).toBeCloseTo(
        bounds.minZ,
        5,
      );
      expect(probeArrow(eyeFrom, eyeTo, terrain, []).passedEnd).toBe(true);

      const navigation = new TerrainNavigation(terrain, [obstacle]);
      expect(navigation.sweepIsClear({ from, to })).toBe(false);
      const route = navigation.route(from, to, [{ x: 0, z: 0 }]);
      expect(route?.at(-1)).toEqual(to);
      expect(route?.some((point) => point.x < bounds.minX || point.x > bounds.maxX)).toBe(true);
    },
  );

  it('lets the woodland cell hide a line of sight while a released arrow can pass through', () => {
    const scenario = createFlankingScenario();
    const specification = scenario.terrain!;
    const { minX, maxX, minZ, maxZ } = scenario.arenaBoundsMeters;
    const width = (maxX - minX) / specification.cellsX;
    const depth = (maxZ - minZ) / specification.cellsZ;
    const cell = specification.cells.findIndex(({ vegetation }) => vegetation === 'woodland');
    expect(cell).toBeGreaterThanOrEqual(0);
    const x = minX + (cell % specification.cellsX) * width;
    const z = minZ + Math.floor(cell / specification.cellsX) * depth;
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, specification);
    const end = { x: x + width + 0.3, z: z + depth + 0.3 };
    const start = { x: x - 0.3, z: z - 0.3 };
    const height = Math.max(terrain.sample(start)!.heightMeters, terrain.sample(end)!.heightMeters);
    const from = { ...start, y: height + 1.5 };
    const to = { ...end, y: height + 1.5 };
    const cleared = new TerrainModel(scenario.arenaBoundsMeters, {
      ...specification,
      cells: specification.cells.map((candidate, index) =>
        index === cell ? { ...candidate, vegetation: undefined } : candidate,
      ),
    });

    expect(createBattleVisibilityGeometry([], terrain).blocksVision(from, to)).toBe(true);
    expect(createBattleVisibilityGeometry([], cleared).blocksVision(from, to)).toBe(false);
    expect(probeArrow(from, to, terrain, []).passedEnd).toBe(true);
  });

  it('measures how the authored leg wound slows the same opening march', () => {
    function march(wounded: boolean) {
      const scenario = createFlankingScenario();
      scenario.skirmish!.aiFactionIds = [];
      for (const group of scenario.groups) group.initialOrder = { kind: 'hold' };
      const warrior = scenario.entities.find(({ entityId }) => entityId === 'reed-wall-2')!;
      if (!wounded) warrior.condition!.wounds = [];
      const battleId = 'flanking-wound-control';
      const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      try {
        expect(
          battle.submit('reed', {
            schemaVersion: 1,
            battleId,
            commandId: 'march-in-open',
            issuerFactionId: 'reed',
            groupId: 'reed-wall',
            groupRevision: 1,
            order: { kind: 'move', destinationMeters: FLANKING_WAYPOINTS.open },
          }).status,
        ).toBe('accepted');
        battle.advanceTicks(90);
        const { ownEntities } = battle.observe('reed');
        const moved = ownEntities.find(({ entityId }) => entityId === warrior.entityId)!;
        return Math.hypot(
          moved.positionMeters.x - warrior.positionMeters.x,
          moved.positionMeters.z - warrior.positionMeters.z,
        );
      } finally {
        battle.dispose();
      }
    }

    const wounded = march(true);
    expect(wounded).toBeGreaterThan(0);
    expect(wounded).toBeLessThan(march(false));
  });

  it('lets Hill archers choose a shot after seeing an opponent around the building', () => {
    function trial(behindBuilding: boolean) {
      const scenario = createFlankingScenario();
      const building = scenario.obstacles!.find(
        ({ obstacleId }) => obstacleId === FLANKING_BUILDING_ID,
      )!;
      const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
      const bounds = building.boundsMeters;
      const x = behindBuilding ? (bounds.minX + bounds.maxX) / 2 : bounds.minX - 2;
      const attacker = scenario.entities.find(({ entityId }) => entityId === 'hill-reserve-1')!;
      const target = scenario.entities.find(({ entityId }) => entityId === 'reed-wall-1')!;
      const position = (z: number) => ({ x, z, y: terrain.sample({ x, z })!.heightMeters });
      attacker.positionMeters = position(bounds.minZ - 2);
      target.positionMeters = position(bounds.maxZ + 2);
      scenario.entities = [attacker, target];
      scenario.obstacles = [building];
      scenario.groups = scenario.entities.map(({ entityId, factionId }) => ({
        groupId: `${factionId}-test`,
        factionId,
        memberIds: [entityId],
        initialOrder: { kind: 'hold' },
      }));
      const battle = new BattleSession('flank-archer-cover', scenario, createRapierSpatialQueries);
      try {
        const opening = battle.observe('hill');
        battle.advanceTicks(1);
        const firstChoice = battle.exportTrace().aiDecisions?.[0];
        return { opening, firstChoice };
      } finally {
        battle.dispose();
      }
    }

    const hidden = trial(true);
    const visible = trial(false);
    expect(hidden.opening.obstacles?.map(({ obstacleId }) => obstacleId)).toContain(
      FLANKING_BUILDING_ID,
    );
    expect(hidden.opening.enemyContacts).toEqual([]);
    expect(hidden.firstChoice?.candidates.find(({ action }) => action === 'shoot')?.feasible).toBe(
      false,
    );
    expect(visible.opening.enemyContacts).toMatchObject([
      { entityId: 'reed-wall-1', visibility: 'visible' },
    ]);
    expect(visible.firstChoice?.action).toBe('shoot');
  });

  it('reaches both waypoints, conceals the sheltered march longer and replays both battles', () => {
    const battles = FLANKING_APPROACHES.map(measureFlankingTrial);
    for (const { report, trace } of battles) {
      const opening = report.positions.find(({ tick }) => tick === report.openingEndTick);
      expect(opening?.reed?.movement?.status).toBe('arrived');
      expect(report.firstMeleeContactTick).not.toBeNull();
      expect(report.firstReedStrikeTick).not.toBeNull();
      expect(report.outcome?.status).toMatch(/victory|draw/);
      expect(report.commands.map(({ outcome }) => outcome.status)).toEqual([
        'executed',
        'executed',
        'executed',
        'executed',
      ]);
      const engage = report.commands.find(
        ({ command }) => command.commandId === 'engage-on-contact',
      );
      expect(report.restoredBearingTick).toBe(engage?.receivedTick);
      expect(trace.aiDecisions?.some(({ factionId }) => factionId === 'hill')).toBe(true);
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace()) === JSON.stringify(trace)).toBe(true);
      } finally {
        replay.dispose();
      }
    }
    expect(battles[1].report.visibleWarriorTicks).toBeLessThan(
      battles[0].report.visibleWarriorTicks,
    );
  }, 60_000);
});
