import { describe, expect, it } from 'vitest';
import type { LivingEntity, PositionMeters } from '../../packages/contracts/src/index.js';
import { lowArcVelocity } from '../../packages/simulation/src/ballistics.js';
import { bodyAimPoint, obstacleContact } from '../../packages/simulation/src/meleeGeometry.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { createRaisedDeckScenario } from '../../packages/simulation/src/raisedDeckScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';

const scenario = createRaisedDeckScenario();
const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
const structure = new WalkableStructureGeometry(
  scenario.walkableStructure!,
  scenario.arenaBoundsMeters,
);
const target: LivingEntity = {
  ...scenario.entities[0],
  entityId: 'raised-deck-occlusion-target',
  positionMeters: { x: 1.8, y: 3, z: 0 },
};

function impact(from: PositionMeters, throughStructure: boolean) {
  const projectiles = new ProjectileSystem();
  const velocity = lowArcVelocity(from, bodyAimPoint(target, 'head'), 45);
  if (!velocity) throw Error('Deck qualification shot is out of range.');
  projectiles.launch([
    {
      projectileId: 'raised-deck-qualification-arrow',
      shooterId: 'raised-deck-qualification-shooter',
      factionId: 'hill',
      arrowProfileId: 'norse-iron-arrow',
      sequence: 1,
      releasedTick: 0,
      positionMeters: from,
      velocityMetersPerSecond: velocity,
    },
  ]);
  const startingPositions = new Map([[target.entityId, { ...target.positionMeters }]]);
  for (let tick = 1; tick <= 60 && projectiles.observe().length > 0; tick += 1) {
    projectiles.advance(
      tick,
      [target],
      startingPositions,
      throughStructure ? structure.solids : [],
      terrain.bounds,
      terrain,
    );
  }
  return projectiles.recentEvents().find(({ kind }) => kind === 'impact');
}

describe('Raised Deck floor geometry', () => {
  it('blocks vertical sight through the deck and clears views under, above, and around it', () => {
    const sight = createBattleVisibilityGeometry(structure.solids, terrain);
    const above = { x: 1.8, y: 4.62, z: 0 };
    expect(sight.blocksVision({ x: -1.5, y: 1.62, z: 0 }, above)).toBe(true);
    expect(sight.blocksVision({ x: -1.5, y: 4.62, z: 0 }, above)).toBe(false);
    expect(sight.blocksVision({ x: 8, y: 1.62, z: 0 }, above)).toBe(false);
    expect(sight.blocksVision({ x: -1.5, y: 1.62, z: 0 }, { ...above, y: 1.62 })).toBe(false);
  });

  it('intercepts a rising arrow and clears a matched shot above the floor', () => {
    const below = { x: -1.5, y: 1.62, z: 0 };
    const above = { ...below, y: 4.62 };
    expect(impact(below, false)).toMatchObject({ result: 'body-hit', targetId: target.entityId });
    const intercepted = impact(below, true);
    expect(intercepted).toMatchObject({ result: 'terrain-hit' });
    expect(intercepted?.positionMeters.y).toBeCloseTo(2.75, 4);
    expect(impact(above, true)).toMatchObject({ result: 'body-hit', targetId: target.entityId });
  });

  it('uses the raised treads for weapon segment clearance and arrow impacts', () => {
    const from = { x: -1.5, y: 1.3, z: -5 };
    const to = { x: 1.5, y: 1.3, z: -5 };
    const strike = { from, to };
    const above = { from: { ...from, y: 2.4 }, to: { ...to, y: 2.4 } };
    expect(structure.solids.some((solid) => obstacleContact(strike, solid))).toBe(true);
    expect(structure.solids.some((solid) => obstacleContact(above, solid))).toBe(false);

    const projectiles = new ProjectileSystem();
    projectiles.launch([
      {
        projectileId: 'stair-clearance-arrow',
        shooterId: 'stair-clearance-shooter',
        factionId: 'reed',
        arrowProfileId: 'norse-iron-arrow',
        sequence: 1,
        releasedTick: 0,
        positionMeters: from,
        velocityMetersPerSecond: { x: 45, y: 0, z: 0 },
      },
    ]);
    projectiles.advance(1, [], new Map(), structure.solids, terrain.bounds, terrain);
    expect(projectiles.recentEvents()).toContainEqual(
      expect.objectContaining({ kind: 'impact', result: 'terrain-hit' }),
    );
  });
});
