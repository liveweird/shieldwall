import { describe, expect, it } from 'vitest';

import type { EnemyContact, LivingEntity } from '../../packages/contracts/src/index.js';
import type { ArrowLaunch } from '../../packages/simulation/src/projectiles.js';
import { RangedCombat } from '../../packages/simulation/src/ranged.js';
import { RANGED_PROFILE } from '../../packages/simulation/src/rangedProfiles.js';

function archer(entityId: string, factionId = 'reed', arrowsRemaining = 3): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    equipment: {
      weaponProfileId: 'norse-sword',
      shieldProfileId: 'norse-round-shield',
      ranged: {
        bowProfileId: 'norse-yew-bow',
        arrowProfileId: 'norse-iron-arrow',
        quiverProfileId: 'norse-quiver',
      },
    },
    ammunition: { arrowsRemaining },
    condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
    moraleState: { status: 'steady', changedTick: 0, leaderInfluence: 0, support: 1 },
    meleeState: { phase: 'ready', phaseStartedTick: 0 },
  };
}

function contact(
  entityId: string,
  x = 0,
  z = 20,
  overrides: Partial<EnemyContact> = {},
): EnemyContact {
  return {
    entityId,
    observedTick: 1,
    visibility: 'visible',
    positionMeters: { x, y: 0, z },
    meleeState: { phase: 'ready', phaseStartedTick: 0 },
    ...overrides,
  };
}

const shoot = new Set(['archer']);
const noMelee = new Set<string>();

function readyBow(combat: RangedCombat, entity: LivingEntity): void {
  combat.prepareEquipment(1, [entity], shoot, noMelee);
  combat.prepareEquipment(31, [entity], shoot, noMelee);
}

describe('S16 ranged preparation and timed weapon handling', () => {
  it('switches for shoot and completes the current switch before reversing', () => {
    const entity = archer('archer');
    const combat = new RangedCombat(7);
    combat.initialize([entity]);

    combat.prepareEquipment(1, [entity], shoot, noMelee);
    expect(entity.weaponState).toEqual({
      mode: 'switching',
      from: 'melee',
      to: 'bow',
      phaseStartedTick: 1,
      phaseEndsTick: 31,
    });
    combat.prepareEquipment(2, [entity], noMelee, new Set(['archer']));
    expect(entity.weaponState).toMatchObject({ mode: 'switching', from: 'melee', to: 'bow' });
    combat.prepareEquipment(31, [entity], noMelee, new Set(['archer']));
    expect(entity.weaponState).toEqual({
      mode: 'switching',
      from: 'bow',
      to: 'melee',
      phaseStartedTick: 31,
      phaseEndsTick: 61,
    });
    combat.prepareEquipment(61, [entity], noMelee, new Set(['archer']));
    expect(entity.weaponState).toEqual({ mode: 'melee', changedTick: 61 });
  });

  it('releases after exact draw and aim phases and charges stamina and ammunition once', () => {
    const entity = archer('archer');
    const combat = new RangedCombat(17);
    const contacts = new Map([['reed', [contact('target')]]]);
    combat.initialize([entity]);
    readyBow(combat, entity);

    combat.acquireAttacks(31, [entity], shoot, contacts);
    expect(entity.rangedState).toEqual({
      phase: 'drawing',
      phaseStartedTick: 31,
      phaseEndsTick: 31 + RANGED_PROFILE.drawTicks,
    });
    expect(entity.condition!.stamina).toBe(1 - RANGED_PROFILE.drawStaminaCost);
    expect(entity.ammunition!.arrowsRemaining).toBe(3);

    expect(combat.resolveDueReleases(76, [entity], shoot, contacts)).toEqual([]);
    expect(entity.rangedState).toEqual({
      phase: 'aiming',
      phaseStartedTick: 76,
      phaseEndsTick: 76 + RANGED_PROFILE.aimTicks,
    });
    const launches = combat.resolveDueReleases(91, [entity], shoot, contacts);
    expect(launches).toHaveLength(1);
    expect(launches[0]).toMatchObject({
      projectileId: 'arrow-0-1',
      shooterId: 'archer',
      factionId: 'reed',
      sequence: 1,
      releasedTick: 91,
      arrowProfileId: 'norse-iron-arrow',
      positionMeters: { x: 0, y: 1.25, z: 0.45 },
    });
    expect(Math.hypot(...Object.values(launches[0].velocityMetersPerSecond))).toBeCloseTo(45, 10);
    expect(entity.ammunition!.arrowsRemaining).toBe(2);
    expect(entity.condition!.stamina).toBe(
      1 - RANGED_PROFILE.drawStaminaCost - RANGED_PROFILE.releaseStaminaCost,
    );
    expect(entity.rangedState).toEqual({
      phase: 'recovery',
      phaseStartedTick: 91,
      phaseEndsTick: 121,
    });
    expect(combat.resolveDueReleases(91, [entity], shoot, contacts)).toEqual([]);
    expect(entity.ammunition!.arrowsRemaining).toBe(2);

    entity.condition!.incapacitated = true;
    combat.afterImpacts(91, [entity], shoot);
    expect(launches[0].projectileId).toBe('arrow-0-1');
    expect(entity.ammunition!.arrowsRemaining).toBe(2);
    expect(entity.rangedState).toEqual({ phase: 'incapacitated', phaseStartedTick: 91 });
  });

  it('cancels a draw on target loss or routing without refunding exertion or spending ammo', () => {
    for (const reason of ['lost', 'routing'] as const) {
      const entity = archer('archer');
      const combat = new RangedCombat(3);
      const contacts = new Map([['reed', [contact('target')]]]);
      combat.initialize([entity]);
      readyBow(combat, entity);
      combat.acquireAttacks(31, [entity], shoot, contacts);

      if (reason === 'lost') {
        expect(combat.resolveDueReleases(32, [entity], shoot, new Map([['reed', []]]))).toEqual([]);
      } else {
        entity.moraleState!.status = 'routing';
        combat.afterImpacts(32, [entity], shoot);
      }

      expect(entity.rangedState).toEqual({
        phase: 'recovery',
        phaseStartedTick: 32,
        phaseEndsTick: 62,
      });
      expect(entity.condition!.stamina).toBe(1 - RANGED_PROFILE.drawStaminaCost);
      expect(entity.ammunition!.arrowsRemaining).toBe(3);
    }
  });

  it('does not draw when exhausted and waits for ranged and melee recovery before switching', () => {
    const entity = archer('archer');
    const combat = new RangedCombat(4);
    const contacts = new Map([['reed', [contact('target')]]]);
    combat.initialize([entity]);
    readyBow(combat, entity);
    entity.condition!.stamina = 0.04;
    combat.acquireAttacks(31, [entity], shoot, contacts);
    expect(entity.rangedState).toEqual({ phase: 'ready', phaseStartedTick: 0 });

    entity.condition!.stamina = 1;
    combat.acquireAttacks(32, [entity], shoot, contacts);
    combat.resolveDueReleases(33, [entity], shoot, new Map([['reed', []]]));
    combat.prepareEquipment(34, [entity], noMelee, new Set(['archer']));
    expect(entity.weaponState).toEqual({ mode: 'bow', changedTick: 31 });
    combat.prepareEquipment(63, [entity], noMelee, new Set(['archer']));
    expect(entity.weaponState).toMatchObject({ mode: 'switching', from: 'bow', to: 'melee' });

    const other = archer('other');
    const blocked = new RangedCombat(4);
    blocked.initialize([other]);
    other.meleeState = { phase: 'recovery', phaseStartedTick: 1, phaseEndsTick: 40 };
    blocked.prepareEquipment(1, [other], new Set(['other']), noMelee);
    expect(other.weaponState).toEqual({ mode: 'melee', changedTick: 0 });
  });

  it.each([true, false])(
    'returns to melee after the final shot and recovery (standing Shoot: %s)',
    (keepShooting) => {
      const entity = archer('archer', 'reed', 1);
      const combat = new RangedCombat(17);
      const contacts = new Map([['reed', [contact('target')]]]);
      combat.initialize([entity]);
      readyBow(combat, entity);
      combat.acquireAttacks(31, [entity], shoot, contacts);
      const aimTick = 31 + RANGED_PROFILE.drawTicks;
      combat.resolveDueReleases(aimTick, [entity], shoot, contacts);
      const releaseTick = aimTick + RANGED_PROFILE.aimTicks;
      expect(combat.resolveDueReleases(releaseTick, [entity], shoot, contacts)).toHaveLength(1);
      expect(entity.ammunition!.arrowsRemaining).toBe(0);
      const recoveryEnd = releaseTick + RANGED_PROFILE.recoveryTicks;
      const standingOrder = keepShooting ? shoot : noMelee;
      combat.prepareEquipment(recoveryEnd - 1, [entity], standingOrder, noMelee);
      expect(entity.weaponState?.mode).toBe('bow');
      combat.prepareEquipment(recoveryEnd, [entity], standingOrder, noMelee);
      expect(entity.weaponState).toEqual({
        mode: 'switching',
        from: 'bow',
        to: 'melee',
        phaseStartedTick: recoveryEnd,
        phaseEndsTick: recoveryEnd + RANGED_PROFILE.switchTicks,
      });
      combat.prepareEquipment(
        recoveryEnd + RANGED_PROFILE.switchTicks,
        [entity],
        standingOrder,
        noMelee,
      );
      expect(entity.weaponState?.mode).toBe('melee');
      combat.acquireAttacks(recoveryEnd + RANGED_PROFILE.switchTicks, [entity], shoot, contacts);
      expect(entity.rangedState?.phase).toBe('ready');
    },
  );

  it('is deterministic under shooter and contact ordering with stable shooter ordinals', () => {
    const make = () => [archer('archer-b'), archer('archer-a')];
    const firstEntities = make();
    const secondEntities = make().reverse();
    const first = new RangedCombat(29);
    const second = new RangedCombat(29);
    const shooting = new Set(['archer-a', 'archer-b']);
    const listed = [contact('target-b', 2, 20), contact('target-a', -2, 20)];
    first.initialize(firstEntities);
    second.initialize(secondEntities);
    for (const combat of [first, second]) {
      combat.prepareEquipment(
        1,
        combat === first ? firstEntities : secondEntities,
        shooting,
        noMelee,
      );
      combat.prepareEquipment(
        31,
        combat === first ? firstEntities : secondEntities,
        shooting,
        noMelee,
      );
      combat.acquireAttacks(
        31,
        combat === first ? firstEntities : secondEntities,
        shooting,
        new Map([['reed', combat === first ? listed : [...listed].reverse()]]),
      );
    }
    first.resolveDueReleases(76, firstEntities, shooting, new Map([['reed', listed]]));
    second.resolveDueReleases(
      76,
      secondEntities,
      shooting,
      new Map([['reed', [...listed].reverse()]]),
    );
    const firstLaunches = first.resolveDueReleases(
      91,
      firstEntities,
      shooting,
      new Map([['reed', listed]]),
    );
    const secondLaunches = second.resolveDueReleases(
      91,
      secondEntities,
      shooting,
      new Map([['reed', [...listed].reverse()]]),
    );
    expect(secondLaunches).toEqual(firstLaunches);
    expect(firstLaunches.map(({ projectileId }) => projectileId)).toEqual([
      'arrow-0-1',
      'arrow-1-1',
    ]);
  });

  it('never acquires hidden or last-seen observations', () => {
    const entity = archer('archer');
    const combat = new RangedCombat(6);
    combat.initialize([entity]);
    readyBow(combat, entity);

    combat.acquireAttacks(
      31,
      [entity],
      shoot,
      new Map([
        [
          'reed',
          [
            contact('secret', 0, 20, { visibility: 'last-seen' }),
            contact('fallen', 0, 20, {
              meleeState: { phase: 'incapacitated', phaseStartedTick: 1 },
            }),
          ],
        ],
      ]),
    );
    expect(entity.rangedState).toEqual({ phase: 'ready', phaseStartedTick: 0 });
    expect(JSON.stringify(entity)).not.toContain('secret');
  });

  it('turns toward a visible target by at most pi over twelve per tick', () => {
    const entity = archer('archer');
    const combat = new RangedCombat(8);
    combat.initialize([entity]);
    readyBow(combat, entity);

    combat.acquireAttacks(31, [entity], shoot, new Map([['reed', [contact('flank', 20, 0)]]]));
    expect(entity.facingRadians).toBeCloseTo(Math.PI / 12, 12);
  });

  it('cancels release when an abrupt target reposition remains outside the facing tolerance', () => {
    const entity = archer('archer');
    const combat = new RangedCombat(10);
    const ahead = new Map([['reed', [contact('target', 0, 20)]]]);
    combat.initialize([entity]);
    readyBow(combat, entity);
    combat.acquireAttacks(31, [entity], shoot, ahead);
    combat.resolveDueReleases(76, [entity], shoot, ahead);

    const launches = combat.resolveDueReleases(
      91,
      [entity],
      shoot,
      new Map([['reed', [contact('target', 20, 0)]]]),
    );

    expect(launches).toEqual([]);
    expect(entity.ammunition!.arrowsRemaining).toBe(3);
    expect(entity.rangedState).toEqual({
      phase: 'recovery',
      phaseStartedTick: 91,
      phaseEndsTick: 121,
    });
  });

  it('does not switch with an empty quiver or acquire targets inside minimum range', () => {
    const empty = archer('archer', 'reed', 0);
    const emptyCombat = new RangedCombat(11);
    emptyCombat.initialize([empty]);
    emptyCombat.prepareEquipment(1, [empty], shoot, noMelee);
    expect(empty.weaponState).toEqual({ mode: 'melee', changedTick: 0 });

    const entity = archer('archer');
    const combat = new RangedCombat(11);
    combat.initialize([entity]);
    readyBow(combat, entity);
    combat.acquireAttacks(
      31,
      [entity],
      shoot,
      new Map([['reed', [contact('too-close', 0, RANGED_PROFILE.minimumAimRangeMeters - 0.01)]]]),
    );
    expect(entity.rangedState).toEqual({ phase: 'ready', phaseStartedTick: 0 });
  });

  it('preserves an eligible preparation through every full tick phase until release', () => {
    const entity = archer('archer');
    const combat = new RangedCombat(12);
    const contacts = new Map([['reed', [contact('target')]]]);
    const launches: ArrowLaunch[] = [];
    combat.initialize([entity]);

    for (let tick = 1; tick <= 91; tick += 1) {
      combat.prepareEquipment(tick, [entity], shoot, noMelee);
      launches.push(...combat.resolveDueReleases(tick, [entity], shoot, contacts));
      combat.afterImpacts(tick, [entity], shoot);
      combat.acquireAttacks(tick, [entity], shoot, contacts);
    }

    expect(launches).toHaveLength(1);
    expect(launches[0]).toMatchObject({ projectileId: 'arrow-0-1', releasedTick: 91 });
    expect(entity.ammunition!.arrowsRemaining).toBe(2);
  });
});
