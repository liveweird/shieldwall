import { describe, expect, it } from 'vitest';

import type { AnimalReplayState, LivingEntity } from '../../packages/contracts/src/index.js';
import { MeleeCombat } from '../../packages/simulation/src/melee.js';
import type {
  HorseCombatHit,
  MountedCombatContext,
} from '../../packages/simulation/src/mountedCombat.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';

const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };

function warrior(
  entityId: string,
  factionId: string,
  positionMeters: { x: number; y: number; z: number },
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters,
    facingRadians: 0,
    equipment: { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
    condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
  };
}

function horse(
  entityId: string,
  z: number,
  gait: AnimalReplayState['gait'] = 'stand',
  speedMetersPerSecond = 0,
): AnimalReplayState {
  return {
    entityId,
    profileId: 'horse-v1',
    positionMeters: { x: 0, y: 0, z },
    facingRadians: 0,
    activity: 'ridden',
    gait,
    speedMetersPerSecond,
    staminaFraction: 1,
    fearFraction: 0,
    injuryFraction: 0,
    nextWaypointIndex: 0,
    restUntilTick: 0,
  };
}

function dog(entityId: string, z: number): AnimalReplayState {
  return {
    ...horse(entityId, z),
    profileId: 'dog-v1',
    activity: 'attacking',
  };
}

function context(
  hits: HorseCombatHit[],
  horses: MountedCombatContext['horses'],
): MountedCombatContext {
  return { horses, onHorseHit: (hit) => hits.push(hit) };
}

describe('S25 mounted combat contacts', () => {
  it('lets a ground warrior acquire and wound an enemy horse separately', () => {
    const attacker = warrior('reed-spearman', 'reed', { x: 0, y: 0, z: 0 });
    const hits: HorseCombatHit[] = [];
    const mounted = context(hits, [{ state: horse('hill-horse', 1.65), factionId: 'hill' }]);
    const melee = new MeleeCombat(35);
    melee.initialize([attacker]);

    for (let tick = 1; tick <= 20; tick += 1) {
      melee.damage.beginTick(tick, [attacker]);
      melee.prepareTick(tick, [attacker], new Set([attacker.entityId]));
      melee.resolveDueImpacts(tick, [attacker], [], false, undefined, mounted);
      melee.acquireAttacks(
        tick,
        [attacker],
        new Set([attacker.entityId]),
        'all-visible-sandbox',
        undefined,
        mounted,
      );
    }

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      sourceKind: 'melee',
      attackerId: attacker.entityId,
      horseEntityId: 'hill-horse',
    });
    expect(attacker.condition?.wounds).toEqual([]);
    expect(melee.recentEvents()).toContainEqual(
      expect.objectContaining({ result: 'hit', targetId: 'hill-horse' }),
    );
  });

  it('does not lead controlled Attack acquisition while the mount coasts from canter', () => {
    const rider = warrior('reed-rider', 'reed', { x: 0, y: 0.45, z: 0 });
    const target = warrior('hill-foot', 'hill', { x: 0, y: 0, z: 3 });
    const mount = {
      state: horse('reed-horse', 0, 'canter', 4),
      factionId: rider.factionId,
      riderEntityId: rider.entityId,
      controlledAttack: true,
    } as const;
    const melee = new MeleeCombat(47);
    melee.initialize([rider, target]);
    const attackers = new Set([rider.entityId]);
    melee.prepareTick(1, [rider, target], attackers);
    melee.acquireAttacks(
      1,
      [rider, target],
      attackers,
      'all-visible-sandbox',
      undefined,
      context([], [mount]),
    );
    expect(rider.meleeState?.phase).toBe('ready');
  });

  it('leads canter acquisition but still requires physical forward contact', () => {
    const runCharge = (turnAway: boolean) => {
      const rider = warrior('reed-rider', 'reed', { x: 0, y: 0.45, z: 0 });
      const target = warrior('hill-foot', 'hill', { x: 0, y: 0, z: 3 });
      const riderHorse = horse('reed-horse', 0, 'canter', 4);
      const mounted = context(
        [],
        [
          {
            state: riderHorse,
            factionId: 'reed',
            riderEntityId: rider.entityId,
          },
        ],
      );
      const melee = new MeleeCombat(47);
      melee.initialize([rider, target]);

      melee.damage.beginTick(1, [rider, target]);
      melee.prepareTick(1, [rider, target], new Set([rider.entityId]));
      melee.acquireAttacks(
        1,
        [rider, target],
        new Set([rider.entityId]),
        'all-visible-sandbox',
        undefined,
        mounted,
      );
      expect(rider.meleeState?.phase).toBe('wind-up');
      const impactTick = rider.meleeState?.phase === 'wind-up' ? rider.meleeState.phaseEndsTick : 0;

      for (let tick = 2; tick <= impactTick; tick += 1) {
        rider.positionMeters = {
          ...rider.positionMeters,
          z: rider.positionMeters.z + 4 / 30,
        };
        if (turnAway && tick === impactTick) rider.facingRadians = Math.PI;
        melee.damage.beginTick(tick, [rider, target]);
        melee.prepareTick(tick, [rider, target], new Set([rider.entityId]));
        const proposals = melee.resolveDueImpacts(
          tick,
          [rider, target],
          [],
          false,
          undefined,
          mounted,
        );
        melee.damage.applyImpacts(tick, [rider, target], proposals);
      }
      return { melee, target };
    };

    const forward = runCharge(false);
    expect(forward.melee.recentEvents()).toContainEqual(
      expect.objectContaining({ result: 'hit', targetId: 'hill-foot' }),
    );
    expect(forward.target.condition?.wounds).toHaveLength(1);

    const turned = runCharge(true);
    expect(turned.melee.recentEvents()).toContainEqual(
      expect.objectContaining({ result: 'miss', targetId: 'hill-foot' }),
    );
    expect(turned.target.condition?.wounds).toEqual([]);
  });

  it('orders horse and elevated rider arrow contacts using separate hit volumes', () => {
    const rider = warrior('hill-rider', 'hill', { x: 0, y: 0.45, z: 1.6 });
    const mount = horse('hill-horse', 1.6);
    const horseHits: HorseCombatHit[] = [];
    const mounted = context(horseHits, [
      { state: mount, factionId: 'hill', riderEntityId: rider.entityId },
    ]);
    const projectiles = new ProjectileSystem();
    projectiles.launch([
      {
        projectileId: 'high-arrow',
        shooterId: 'reed-archer',
        factionId: 'reed',
        sequence: 1,
        arrowProfileId: 'norse-iron-arrow',
        releasedTick: 0,
        positionMeters: { x: 0, y: 2.07, z: 0 },
        velocityMetersPerSecond: { x: 0, y: 0, z: 45 },
      },
    ]);

    const damage = projectiles.advance(
      1,
      [rider],
      new Map([[rider.entityId, rider.positionMeters]]),
      [],
      bounds,
      undefined,
      mounted,
    );

    expect(damage).toHaveLength(1);
    expect(damage[0].targetId).toBe(rider.entityId);
    expect(horseHits).toEqual([]);
  });

  it('reports arrow damage to horse condition authority', () => {
    const hits: HorseCombatHit[] = [];
    const mounted = context(hits, [{ state: horse('hill-horse', 1.6), factionId: 'hill' }]);
    const projectiles = new ProjectileSystem();
    projectiles.launch([
      {
        projectileId: 'low-arrow',
        shooterId: 'reed-archer',
        factionId: 'reed',
        sequence: 1,
        arrowProfileId: 'norse-iron-arrow',
        releasedTick: 0,
        positionMeters: { x: 0, y: 1.05, z: 0 },
        velocityMetersPerSecond: { x: 0, y: 0, z: 45 },
      },
    ]);

    expect(projectiles.advance(1, [], new Map(), [], bounds, undefined, mounted)).toEqual([]);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      sourceKind: 'arrow',
      sourceId: 'low-arrow',
      horseEntityId: 'hill-horse',
    });
    expect(projectiles.recentEvents().at(-1)).toMatchObject({
      result: 'body-hit',
      targetId: 'hill-horse',
    });
  });
});

describe('S27 trained dog combat contacts', () => {
  it('lets a ground warrior acquire and wound a low enemy dog', () => {
    const attacker = warrior('reed-spearman', 'reed', { x: 0, y: 0, z: 0 });
    const hits: HorseCombatHit[] = [];
    const mounted = context(hits, [{ state: dog('hill-dog', 1.5), factionId: 'hill' }]);
    const melee = new MeleeCombat(93);
    melee.initialize([attacker]);

    for (let tick = 1; tick <= 20; tick += 1) {
      melee.damage.beginTick(tick, [attacker]);
      melee.prepareTick(tick, [attacker], new Set([attacker.entityId]));
      melee.resolveDueImpacts(tick, [attacker], [], false, undefined, mounted);
      melee.acquireAttacks(
        tick,
        [attacker],
        new Set([attacker.entityId]),
        'all-visible-sandbox',
        undefined,
        mounted,
      );
    }

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      sourceKind: 'melee',
      attackerId: attacker.entityId,
      horseEntityId: 'hill-dog',
    });
    expect(melee.recentEvents()).toContainEqual(
      expect.objectContaining({ result: 'hit', targetId: 'hill-dog' }),
    );
  });

  it('intercepts a low arrow while a high arrow clears the dog body', () => {
    const hits: HorseCombatHit[] = [];
    const mounted = context(hits, [{ state: dog('hill-dog', 1.2), factionId: 'hill' }]);
    const projectiles = new ProjectileSystem();
    projectiles.launch([
      {
        projectileId: 'low-dog-arrow',
        shooterId: 'reed-archer',
        factionId: 'reed',
        sequence: 1,
        arrowProfileId: 'norse-iron-arrow',
        releasedTick: 0,
        positionMeters: { x: 0, y: 0.48, z: 0 },
        velocityMetersPerSecond: { x: 0, y: 0, z: 45 },
      },
      {
        projectileId: 'high-dog-arrow',
        shooterId: 'reed-archer',
        factionId: 'reed',
        sequence: 2,
        arrowProfileId: 'norse-iron-arrow',
        releasedTick: 0,
        positionMeters: { x: 0, y: 1.05, z: 0 },
        velocityMetersPerSecond: { x: 0, y: 0, z: 45 },
      },
    ]);

    expect(projectiles.advance(1, [], new Map(), [], bounds, undefined, mounted)).toEqual([]);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      sourceKind: 'arrow',
      sourceId: 'low-dog-arrow',
      horseEntityId: 'hill-dog',
    });
    expect(projectiles.recentEvents()).toContainEqual(
      expect.objectContaining({
        kind: 'impact',
        projectileId: 'low-dog-arrow',
        result: 'body-hit',
        targetId: 'hill-dog',
      }),
    );
    expect(projectiles.recentEvents()).not.toContainEqual(
      expect.objectContaining({ projectileId: 'high-dog-arrow', result: 'body-hit' }),
    );
  });
});
