import { describe, expect, it } from 'vitest';
import type {
  ArenaObstacle,
  LivingEntity,
  PositionMeters,
} from '../../packages/contracts/src/index.js';
import { ProjectileSystem, type ArrowLaunch } from '../../packages/simulation/src/projectiles.js';

const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians = 0,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
    condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
  };
}
function launch(overrides: Partial<ArrowLaunch> = {}): ArrowLaunch {
  return {
    projectileId: 'arrow-0-1',
    shooterId: 'archer',
    factionId: 'reed',
    sequence: 1,
    arrowProfileId: 'norse-iron-arrow',
    releasedTick: 0,
    positionMeters: { x: 0, y: 1.18, z: 0.6 },
    velocityMetersPerSecond: { x: 0, y: 0, z: 45 },
    ...overrides,
  };
}
function flight(overrides: Partial<ArrowLaunch> = {}) {
  const system = new ProjectileSystem();
  system.launch([launch(overrides)]);
  return system;
}
function startPositions(entities: readonly LivingEntity[]) {
  return new Map(entities.map(({ entityId, positionMeters }) => [entityId, { ...positionMeters }]));
}
function advance(
  system: ProjectileSystem,
  entities: LivingEntity[],
  starts = startPositions(entities),
  obstacles: ArenaObstacle[] = [],
) {
  return system.advance(1, entities, starts, obstacles, bounds);
}

describe('S16 physical arrow flights', () => {
  it('sweeps through a thin wall without tunnelling', () => {
    const arrows = flight();
    const wall: ArenaObstacle = {
      obstacleId: 'wall',
      boundsMeters: { minX: -1, maxX: 1, minZ: 1.16, maxZ: 1.2 },
      heightMeters: 1.8,
    };
    expect(advance(arrows, [], new Map(), [wall])).toEqual([]);
    expect(arrows.observe()).toEqual([]);
    expect(arrows.recentEvents().at(-1)).toMatchObject({
      kind: 'impact',
      result: 'terrain-hit',
      positionMeters: { z: 1.16 },
    });
  });

  it('hits an intervening friendly and proposes the same physical penetrating wound', () => {
    const arrows = flight();
    const friend = warrior('friend', 'reed', 0, 1.5);
    const enemy = warrior('enemy', 'hill', 0, 3);
    const damage = advance(arrows, [enemy, friend]);
    expect(damage).toHaveLength(1);
    expect(damage[0]).toMatchObject({ sourceKind: 'arrow', targetId: 'friend', kind: 'puncture' });
    expect(friend.condition!.wounds).toEqual([]);
    expect(arrows.recentEvents().at(-1)).toMatchObject({
      result: 'body-hit',
      targetId: 'friend',
      friendlyFire: true,
    });
  });

  it('blocks on the nearest finite braced shield before reaching the body', () => {
    const arrows = flight();
    const shield = warrior('shield', 'hill', 0, 1.5, Math.PI);
    shield.shieldBraced = true;
    expect(advance(arrows, [shield])).toEqual([]);
    expect(arrows.recentEvents().at(-1)).toMatchObject({
      result: 'shield-block',
      targetId: 'shield',
    });
  });

  it('intercepts a rear arrow at a stowed shield but leaves the front unguarded', () => {
    const target = warrior('bowman', 'hill', 0, 1.5);
    target.weaponState = { mode: 'bow', changedTick: 0 };
    const rear = flight();
    expect(advance(rear, [target])).toEqual([]);
    expect(rear.recentEvents().at(-1)).toMatchObject({ result: 'shield-block' });
    const front = flight({
      positionMeters: { x: 0, y: 1.18, z: 2.4 },
      velocityMetersPerSecond: { x: 0, y: 0, z: -45 },
    });
    expect(advance(front, [target])).toHaveLength(1);
    expect(front.recentEvents().at(-1)).toMatchObject({
      result: 'body-hit',
      targetId: target.entityId,
    });
  });

  it('resolves a translating body with a relative sweep', () => {
    const arrows = flight();
    const crossing = warrior('crossing', 'reed', 1, 1.3);
    const starts = new Map<string, PositionMeters>([[crossing.entityId, { x: -1, y: 0, z: 1.3 }]]);
    expect(advance(arrows, [crossing], starts)).toHaveLength(1);
    expect(arrows.recentEvents().at(-1)).toMatchObject({
      result: 'body-hit',
      targetId: crossing.entityId,
      friendlyFire: true,
    });
  });

  it('clears only initial shooter overlap and independently continues after the shooter falls', () => {
    const arrows = flight({ positionMeters: { x: 0, y: 1.18, z: 0 } });
    const archer = warrior('archer', 'reed', 0, 0);
    archer.weaponState = { mode: 'bow', changedTick: 0 };
    const target = warrior('target', 'hill', 0, 2.5);
    const entities = [archer, target];
    expect(advance(arrows, entities)).toEqual([]);
    expect(arrows.observe()).toHaveLength(1);
    archer.condition!.incapacitated = true;
    const damage = arrows.advance(2, entities, startPositions(entities), [], bounds);
    expect(damage[0]).toMatchObject({ targetId: target.entityId, attackerId: archer.entityId });
  });

  it('hits the ground or exits the arena and resolves equal contacts deterministically', () => {
    const ground = flight({
      positionMeters: { x: 0, y: 0.1, z: 0 },
      velocityMetersPerSecond: { x: 0, y: -45, z: 0 },
    });
    expect(advance(ground, [])).toEqual([]);
    expect(ground.recentEvents().at(-1)).toMatchObject({
      result: 'ground-hit',
      positionMeters: { y: 0 },
    });
    const exit = flight({ positionMeters: { x: 0, y: 1.18, z: 19.9 } });
    expect(advance(exit, [])).toEqual([]);
    expect(exit.recentEvents().at(-1)).toMatchObject({
      result: 'out-of-bounds',
      positionMeters: { z: 20 },
    });
    const a = warrior('a', 'hill', 0, 1.5);
    const b = warrior('b', 'hill', 0, 1.5);
    expect(advance(flight(), [a, b])).toEqual(advance(flight(), [b, a]));
  });

  it('returns detached observations and rejects duplicate launches before mutating a batch', () => {
    const arrows = flight();
    const observed = arrows.observe();
    observed[0].positionMeters.x = 999;
    expect(arrows.observe()[0].positionMeters.x).toBe(0);
    expect(() => arrows.launch([launch({ projectileId: 'valid-next' }), launch()])).toThrow(
      /Duplicate projectile/,
    );
    expect(arrows.observe()).toHaveLength(1);
    advance(arrows, []);
    const after = arrows.observe();
    expect(advance(arrows, [])).toEqual([]);
    expect(arrows.observe()).toEqual(after);
  });
});
