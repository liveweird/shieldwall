import { describe, expect, it } from 'vitest';
import {
  parseScenario,
  type ArenaObstacle,
  type GroundPointMeters,
  type LivingEntity,
  type PositionMeters,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import { lowArcVelocity } from '../../packages/simulation/src/ballistics.js';
import { bodyAimPoint } from '../../packages/simulation/src/meleeGeometry.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import {
  BARRICADE_DESTINATION,
  BARRICADE_LAYOUTS,
  BARRICADE_OBSTACLE_ID,
  createBarricadeScenario,
} from '../../packages/simulation/src/barricadeScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';

interface BarricadeAxis {
  readonly from: GroundPointMeters;
  readonly to: GroundPointMeters;
  readonly outsideLongAxis: (point: GroundPointMeters) => boolean;
}

function barricade(scenario: Scenario): ArenaObstacle {
  const obstacle = scenario.obstacles?.find(
    ({ obstacleId }) => obstacleId === BARRICADE_OBSTACLE_ID,
  );
  if (!obstacle) throw new Error(`Missing ${BARRICADE_OBSTACLE_ID}.`);
  return obstacle;
}

function crossingAxis(obstacle: ArenaObstacle, clearanceMeters = 2): BarricadeAxis {
  const bounds = obstacle.boundsMeters;
  const xWidth = bounds.maxX - bounds.minX;
  const zWidth = bounds.maxZ - bounds.minZ;
  if (xWidth >= zWidth) {
    const x = (bounds.minX + bounds.maxX) / 2;
    return {
      from: { x, z: bounds.minZ - clearanceMeters },
      to: { x, z: bounds.maxZ + clearanceMeters },
      outsideLongAxis: (point) => point.x < bounds.minX || point.x > bounds.maxX,
    };
  }
  const z = (bounds.minZ + bounds.maxZ) / 2;
  return {
    from: { x: bounds.minX - clearanceMeters, z },
    to: { x: bounds.maxX + clearanceMeters, z },
    outsideLongAxis: (point) => point.z < bounds.minZ || point.z > bounds.maxZ,
  };
}

function oppositePoint(obstacle: ArenaObstacle, point: GroundPointMeters): GroundPointMeters {
  const { boundsMeters: bounds } = obstacle;
  return {
    x: bounds.minX + bounds.maxX - point.x,
    z: bounds.minZ + bounds.maxZ - point.z,
  };
}

function withoutBarricadeVariant(scenario: Scenario): Scenario {
  return {
    ...scenario,
    scenarioId: 'matched-barricade-scenario',
    obstacles: (scenario.obstacles ?? []).filter(
      ({ obstacleId }) => obstacleId !== BARRICADE_OBSTACLE_ID,
    ),
  };
}

function groundHeight(terrain: TerrainModel, point: GroundPointMeters): number {
  const sample = terrain.sample(point);
  if (!sample) throw new Error('Barricade probe lies outside the authored terrain.');
  return sample.heightMeters;
}

function projectileTarget(terrain: TerrainModel, point: GroundPointMeters): LivingEntity {
  return {
    entityId: 'barricade-probe-target',
    factionId: 'hill',
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { ...point, y: groundHeight(terrain, point) },
    facingRadians: 0,
    condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
  };
}

function arrowImpact(
  scenario: Scenario,
  obstacle: ArenaObstacle | undefined,
  fromGround: GroundPointMeters,
  target: LivingEntity,
  region: 'left-leg' | 'head',
) {
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const aim = bodyAimPoint(target, region);
  const from: PositionMeters = {
    ...fromGround,
    y: groundHeight(terrain, fromGround) + (region === 'head' ? 1.62 : 0.55),
  };
  const velocity = lowArcVelocity(from, aim, 45);
  if (!velocity) throw new Error('Barricade qualification shot is out of range.');
  const projectiles = new ProjectileSystem();
  projectiles.launch([
    {
      projectileId: `barricade-${region}-arrow`,
      shooterId: 'barricade-probe-archer',
      factionId: 'reed',
      arrowProfileId: 'norse-iron-arrow',
      sequence: 1,
      releasedTick: 0,
      positionMeters: from,
      velocityMetersPerSecond: velocity,
    },
  ]);
  const starts = new Map([[target.entityId, { ...target.positionMeters }]]);
  for (let tick = 1; tick <= 60 && projectiles.observe().length > 0; tick += 1) {
    projectiles.advance(
      tick,
      [target],
      starts,
      obstacle ? [obstacle] : [],
      terrain.bounds,
      terrain,
    );
  }
  return projectiles.recentEvents().find(({ kind }) => kind === 'impact');
}

describe('Barricade scenario geometry', () => {
  it('keeps the open and barricaded scenarios matched apart from identity and the barrier', () => {
    expect(BARRICADE_LAYOUTS).toEqual(['open', 'barricaded']);
    const open = createBarricadeScenario('open', 47_001);
    const barricaded = createBarricadeScenario('barricaded', 47_001);

    expect(parseScenario(open)).toEqual(open);
    expect(parseScenario(barricaded)).toEqual(barricaded);
    expect(open.scenarioId).not.toBe(barricaded.scenarioId);
    expect(open.obstacles?.some(({ obstacleId }) => obstacleId === BARRICADE_OBSTACLE_ID)).toBe(
      false,
    );
    expect(
      barricaded.obstacles?.filter(({ obstacleId }) => obstacleId === BARRICADE_OBSTACLE_ID),
    ).toHaveLength(1);
    expect(withoutBarricadeVariant(barricaded)).toEqual(withoutBarricadeVariant(open));
  });

  it('blocks an infantry footprint directly while preserving a continuous route around one end', () => {
    const open = createBarricadeScenario('open');
    const barricaded = createBarricadeScenario('barricaded');
    const obstacle = barricade(barricaded);
    const axis = crossingAxis(obstacle);
    const start = oppositePoint(obstacle, BARRICADE_DESTINATION);
    const openTerrain = new TerrainModel(open.arenaBoundsMeters, open.terrain!);
    const blockedTerrain = new TerrainModel(barricaded.arenaBoundsMeters, barricaded.terrain!);
    const clear = new TerrainNavigation(openTerrain, open.obstacles ?? []);
    const blocked = new TerrainNavigation(blockedTerrain, barricaded.obstacles ?? []);
    const direct = { from: start, to: BARRICADE_DESTINATION };

    expect(clear.sweepIsClear(direct)).toBe(true);
    expect(clear.route(start, BARRICADE_DESTINATION, [{ x: 0, z: 0 }])).toEqual([
      BARRICADE_DESTINATION,
    ]);
    expect(blocked.sweepIsClear(direct)).toBe(false);
    const route = blocked.route(start, BARRICADE_DESTINATION, [{ x: 0, z: 0 }]);
    expect(route?.at(-1)).toEqual(BARRICADE_DESTINATION);
    expect(route?.some(axis.outsideLongAxis)).toBe(true);
    for (const [index, to] of (route ?? []).entries()) {
      expect(blocked.sweepIsClear({ from: index === 0 ? start : route![index - 1], to })).toBe(
        true,
      );
    }
  });

  it('leaves the eye-level lane over the barrier open while screening a low target', () => {
    const scenario = createBarricadeScenario('barricaded');
    const obstacle = barricade(scenario);
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const { from, to } = crossingAxis(obstacle);
    const geometry = createBattleVisibilityGeometry([obstacle]);
    const fromGround = groundHeight(terrain, from);
    const toGround = groundHeight(terrain, to);
    const eye = { ...from, y: fromGround + 1.62 };

    expect(obstacle.heightMeters).toBeLessThan(1.62);
    expect(geometry.blocksVision(eye, { ...to, y: toGround + 1.62 })).toBe(false);
    expect(geometry.blocksVision(eye, { ...to, y: toGround + 0.24 })).toBe(true);
  });

  it('makes the same low shot hit the barrier instead of the body while an upper shot clears', () => {
    const open = createBarricadeScenario('open');
    const barricaded = createBarricadeScenario('barricaded');
    const obstacle = barricade(barricaded);
    const { from, to } = crossingAxis(obstacle, 3);
    const terrain = new TerrainModel(barricaded.arenaBoundsMeters, barricaded.terrain!);
    const target = projectileTarget(terrain, to);

    expect(arrowImpact(open, undefined, from, target, 'left-leg')).toMatchObject({
      result: 'body-hit',
      targetId: target.entityId,
    });
    expect(arrowImpact(barricaded, obstacle, from, target, 'left-leg')).toMatchObject({
      result: 'terrain-hit',
    });
    expect(arrowImpact(barricaded, obstacle, from, target, 'head')).toMatchObject({
      result: 'body-hit',
      targetId: target.entityId,
    });
  });
});
