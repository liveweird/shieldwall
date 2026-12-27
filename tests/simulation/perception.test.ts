import { describe, expect, it, vi } from 'vitest';

import type {
  ArenaObstacle,
  EnemyContact,
  LivingEntity,
} from '../../packages/contracts/src/index.js';
import {
  canSeeContact,
  createObstacleVisibilityGeometry,
  createVisualFrame,
  PerceptionMemory,
  TerrainSightCache,
} from '../../packages/simulation/src/perception.js';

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
    condition: { stamina: 1, wounds: [], incapacitated: false },
    meleeState: { phase: 'ready', phaseStartedTick: 0 },
    shieldBraced: true,
    moraleState: { status: 'steady', changedTick: 0, leaderInfluence: 0, support: 0 },
    ammunition: { arrowsRemaining: 12 },
    weaponState: { mode: 'melee', changedTick: 0 },
    rangedState: { phase: 'ready', phaseStartedTick: 0 },
  };
}

describe('S17 deterministic visual perception', () => {
  it('applies range, a 180 degree facing field, and deterministic entity ordering', () => {
    const observer = warrior('observer', 'blue', 0, 0);
    const front = warrior('front', 'red', 0, 80);
    const side = warrior('side', 'red', 4, 0);
    const behind = warrior('behind', 'red', 0, -4);
    const distant = warrior('distant', 'red', 0, 80.01);
    const ally = warrior('ally', 'blue', -2, 2);
    const geometry = createObstacleVisibilityGeometry([]);
    const frame = createVisualFrame(7, [side, distant, observer, behind, ally, front], geometry);

    expect(frame.canSeeEntity('observer', 'observer')).toBe(false);
    expect(frame.canSeeEntity('observer', 'ally')).toBe(true);
    expect(frame.canSeeEntity('observer', 'front')).toBe(true);
    expect(frame.canSeeEntity('observer', 'side')).toBe(true);
    expect(frame.canSeeEntity('observer', 'behind')).toBe(false);
    expect(frame.canSeeEntity('observer', 'distant')).toBe(false);
    expect(frame.contactsFor('observer').map(({ entityId }) => entityId)).toEqual([
      'front',
      'side',
    ]);
  });

  it('skips out-of-range faction pairs and caches the exact visible union', () => {
    const observers = Array.from({ length: 100 }, (_, index) =>
      warrior(`blue-${index.toString().padStart(3, '0')}`, 'blue', index / 100, 0),
    );
    const visible = warrior('visible', 'red', 0, 80);
    const behind = warrior('behind', 'red', 0, -5);
    const distant = warrior('distant', 'red', 0, 81);
    const fallen = warrior('fallen', 'blue', 0, 81);
    fallen.condition!.incapacitated = true;
    const cache = new TerrainSightCache();
    const pairCheck = vi.spyOn(cache, 'canSee');
    let rays = 0;
    const frame = createVisualFrame(
      2,
      [...observers, fallen, visible, behind, distant],
      {
        blocksVision: () => {
          rays += 1;
          return false;
        },
      },
      cache,
      80,
    );

    expect(frame.contactsForFaction('blue').map(({ entityId }) => entityId)).toEqual(['visible']);
    expect(pairCheck).toHaveBeenCalledTimes(observers.length + 2);
    expect(rays).toBe(1);
    expect(frame.factionSeesEntity('blue', 'visible')).toBe(true);
    expect(frame.contactFor('blue-000', 'visible')?.entityId).toBe('visible');
    expect(frame.contactFor('blue-000', 'behind')).toBeUndefined();
    expect(frame.contactsForFaction('blue')).toHaveLength(1);
    expect(rays).toBe(1);

    const shared = frame.contactsFor('blue-000');
    expect(Object.isFrozen(shared)).toBe(true);
    expect(Object.isFrozen(shared[0])).toBe(true);
    expect(() => {
      shared[0].positionMeters.z = 999;
    }).toThrow(TypeError);
    expect(frame.contactsFor('blue-000')[0].positionMeters.z).toBe(80);
  });

  it('uses eye-to-body samples against finite obstacle height and a low fallen sample', () => {
    const wall: ArenaObstacle = {
      obstacleId: 'wall',
      boundsMeters: { minX: -1, maxX: 1, minZ: 2, maxZ: 3 },
      heightMeters: 1.4,
    };
    const observer = warrior('observer', 'blue', 0, 0);
    const standing = warrior('standing', 'red', 0, 5);
    const fallen = warrior('fallen', 'red', 0, 5);
    fallen.condition!.incapacitated = true;
    const geometry = createObstacleVisibilityGeometry([wall]);

    expect(
      createVisualFrame(1, [observer, standing], geometry).canSeeEntity('observer', 'standing'),
    ).toBe(true);
    expect(
      createVisualFrame(1, [observer, fallen], geometry).canSeeEntity('observer', 'fallen'),
    ).toBe(false);
  });

  it('reveals an obstacle-surface endpoint while blocking intersections before it', () => {
    const wall: ArenaObstacle = {
      obstacleId: 'wall',
      boundsMeters: { minX: -1, maxX: 1, minZ: 2, maxZ: 3 },
      heightMeters: 2,
    };
    const geometry = createObstacleVisibilityGeometry([wall]);
    const eye = { x: 0, y: 1.62, z: 0 };

    expect(geometry.blocksVision(eye, { x: 0, y: 1, z: 2 })).toBe(false);
    expect(geometry.blocksVision(eye, { x: 0, y: 1, z: 2.01 })).toBe(true);
    expect(geometry.blocksVision(eye, { x: 2, y: 1, z: 4 })).toBe(true);
  });

  it('allows conscious routing observers but not incapacitated observers', () => {
    const routing = warrior('routing', 'blue', 0, 0);
    routing.moraleState!.status = 'routing';
    const fallen = warrior('fallen', 'blue', 2, 0, -Math.PI / 2);
    fallen.condition!.incapacitated = true;
    const target = warrior('target', 'red', 0, 5);
    const frame = createVisualFrame(
      3,
      [routing, fallen, target],
      createObstacleVisibilityGeometry([]),
    );

    expect(frame.canSeeEntity('routing', 'target')).toBe(true);
    expect(frame.canSeeEntity('fallen', 'target')).toBe(false);
    expect(frame.factionSeesEntity('blue', 'target')).toBe(true);
  });

  it('evaluates faction-known contacts without requiring hidden entity state', () => {
    const observer = warrior('observer', 'blue', 0, 0);
    const contact: EnemyContact = {
      entityId: 'remembered',
      observedTick: 1,
      visibility: 'last-seen',
      positionMeters: { x: 0, y: 0, z: 5 },
    };
    const wall: ArenaObstacle = {
      obstacleId: 'wall',
      boundsMeters: { minX: -1, maxX: 1, minZ: 2, maxZ: 3 },
      heightMeters: 2,
    };

    expect(canSeeContact(observer, contact, createObstacleVisibilityGeometry([]))).toBe(true);
    expect(canSeeContact(observer, contact, createObstacleVisibilityGeometry([wall]))).toBe(false);
    observer.condition!.incapacitated = true;
    expect(canSeeContact(observer, contact, createObstacleVisibilityGeometry([]))).toBe(false);
  });

  it('detaches frame poses and memory contacts from mutable simulation and caller values', () => {
    const observer = warrior('observer', 'blue', 0, 0);
    const target = warrior('target', 'red', 0, 5);
    const equipment = {
      weaponProfileId: 'norse-spear',
      shieldProfileId: 'norse-round-shield',
      ranged: {
        bowProfileId: 'norse-hunting-bow',
        arrowProfileId: 'norse-bodkin-arrow',
        quiverProfileId: 'norse-quiver',
      },
    };
    const meleeState = { phase: 'wind-up' as const, phaseStartedTick: 9, phaseEndsTick: 13 };
    const weaponState = {
      mode: 'switching' as const,
      from: 'melee' as const,
      to: 'bow' as const,
      phaseStartedTick: 8,
      phaseEndsTick: 12,
    };
    const rangedState = { phase: 'aiming' as const, phaseStartedTick: 7, phaseEndsTick: 14 };
    target.equipment = equipment;
    target.meleeState = meleeState;
    target.weaponState = weaponState;
    target.rangedState = rangedState;
    const frame = createVisualFrame(11, [observer, target], createObstacleVisibilityGeometry([]));
    const memory = new PerceptionMemory();
    memory.capture(frame, [observer, target]);
    const frameContact = frame.contactFor('observer', 'target')!;

    target.positionMeters.z = 50;
    equipment.weaponProfileId = 'mutated';
    equipment.ranged.bowProfileId = 'mutated';
    meleeState.phaseEndsTick = 99;
    weaponState.phaseEndsTick = 99;
    rangedState.phaseEndsTick = 99;
    expect(frame.canSeeEntity('observer', 'target')).toBe(true);
    expect(frameContact).toMatchObject({
      positionMeters: { x: 0, y: 0, z: 5 },
      equipment: {
        weaponProfileId: 'norse-spear',
        ranged: { bowProfileId: 'norse-hunting-bow' },
      },
      meleeState: { phase: 'wind-up', phaseEndsTick: 13 },
      weaponState: { mode: 'switching', phaseEndsTick: 12 },
      rangedState: { phase: 'aiming', phaseEndsTick: 14 },
    });
    for (const nested of [
      frameContact.positionMeters,
      frameContact.equipment,
      frameContact.equipment?.ranged,
      frameContact.meleeState,
      frameContact.weaponState,
      frameContact.rangedState,
    ]) {
      expect(Object.isFrozen(nested)).toBe(true);
    }
    const first = memory.observe('blue', frame);
    expect(first[0]).toMatchObject({
      entityId: 'target',
      observedTick: 11,
      visibility: 'visible',
      positionMeters: { x: 0, y: 0, z: 5 },
      equipment: {
        weaponProfileId: 'norse-spear',
        ranged: { bowProfileId: 'norse-hunting-bow' },
      },
      meleeState: { phase: 'wind-up', phaseEndsTick: 13 },
      weaponState: { mode: 'switching', phaseEndsTick: 12 },
      rangedState: { phase: 'aiming', phaseEndsTick: 14 },
    });
    expect(first[0]).not.toHaveProperty('condition');
    expect(first[0]).not.toHaveProperty('ammunition');

    first[0].positionMeters.z = 999;
    first[0].equipment!.weaponProfileId = 'caller-mutation';
    expect(memory.observe('blue', frame)[0].positionMeters.z).toBe(5);
    expect(memory.observe('blue', frame)[0].equipment!.weaponProfileId).toBe('norse-spear');

    observer.facingRadians = Math.PI;
    const hidden = createVisualFrame(12, [observer, target], createObstacleVisibilityGeometry([]));
    memory.capture(hidden, [observer, target]);
    expect(memory.observe('blue', hidden)[0]).toMatchObject({
      observedTick: 11,
      visibility: 'last-seen',
    });
  });
});
