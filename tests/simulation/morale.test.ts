import { describe, expect, it } from 'vitest';

import type { LivingEntity } from '../../packages/contracts/src/index.js';
import {
  canEngage,
  canFollowOrders,
  formationCoordinationFactor,
  MoraleSystem,
  projectMorale,
  THREAT_RADIUS_METERS,
  type MoraleGroupInput,
} from '../../packages/simulation/src/morale.js';
import {
  createObstacleVisibilityGeometry,
  createVisualFrame,
} from '../../packages/simulation/src/perception.js';

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  overrides: Partial<LivingEntity> = {},
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians: 0,
    condition: { stamina: 1, wounds: [], incapacitated: false, morale: 0.7 },
    ...overrides,
  };
}

function group(groupId: string, memberIds: readonly string[], rallying = false): MoraleGroupInput {
  return { groupId, memberIds, rallying };
}

const noCasualties = {
  ids: [] as readonly string[],
  previousGroups: [] as readonly MoraleGroupInput[],
  previousLeaders: new Map<string, string>(),
};

describe('S17 personally witnessed allied morale events', () => {
  it('applies casualty shock only to a recipient who sees the companion', () => {
    function moraleAfterLoss(z: number) {
      const recipient = warrior('recipient', 'blue', 0, 0);
      const casualty = warrior('companion', 'blue', 0, z);
      const entities = [recipient, casualty];
      const groups = [group('g', ['recipient', 'companion'])];
      const morale = new MoraleSystem();
      morale.initialize(entities, groups);
      const sight = createVisualFrame(1, entities, createObstacleVisibilityGeometry([]));
      casualty.condition!.incapacitated = true;
      morale.advance(
        1,
        entities,
        [group('g', ['recipient'])],
        'line-of-sight',
        { ids: ['companion'], previousGroups: groups, previousLeaders: new Map() },
        sight,
      );
      return recipient.condition!.morale!;
    }
    expect(moraleAfterLoss(1)).toBeLessThan(0.7);
    expect(moraleAfterLoss(-1)).toBeGreaterThan(0.7);
  });

  it('does not propagate an unwitnessed router’s panic through local sight', () => {
    function moraleAfterPanic(z: number) {
      const recipient = warrior('recipient', 'blue', 0, 0);
      const router = warrior('router', 'blue', 0, z, {
        condition: { stamina: 1, wounds: [], morale: 0.1 },
      });
      const entities = [recipient, router];
      const groups = [group('g', ['recipient', 'router'])];
      const morale = new MoraleSystem();
      morale.initialize(entities, groups);
      const sight = createVisualFrame(1, entities, createObstacleVisibilityGeometry([]));
      morale.advance(1, entities, groups, 'line-of-sight', noCasualties, sight);
      return recipient.condition!.morale!;
    }
    expect(moraleAfterPanic(1)).toBeLessThan(0.7);
    expect(moraleAfterPanic(-1)).toBeGreaterThan(0.7);
  });
});

describe('S14 morale and leadership domain', () => {
  it('selects a conditioned local leader and projects nearby support independent of array order', () => {
    const tiredExpert = warrior('z-expert', 'blue', 0, 0, {
      leadershipExpertise: 0.9,
      condition: { stamina: 0.2, wounds: [], morale: 0.8 },
    });
    const tiedFirst = warrior('a-leader', 'blue', 1, 0, { leadershipExpertise: 0.6 });
    const tiedSecond = warrior('b-leader', 'blue', 1, 1, { leadershipExpertise: 0.6 });
    const follower = warrior('follower', 'blue', 1, 0.5);
    const members = [tiredExpert, tiedSecond, follower, tiedFirst];
    const groups = [
      group(
        'blue-group',
        members.map(({ entityId }) => entityId),
      ),
    ];

    const forward = projectMorale(members, groups);
    const reversed = projectMorale([...members].reverse(), groups);

    expect(forward.leaderByGroup.get('blue-group')).toBe('z-expert');
    expect(forward.supportByEntity.get('follower')).toBe(1);
    expect(forward.influenceByEntity.get('follower')).toBeGreaterThan(0);
    expect([...forward.leaderByGroup]).toEqual([...reversed.leaderByGroup]);
    expect([...forward.influenceByEntity]).toEqual([...reversed.influenceByEntity]);
    expect([...forward.supportByEntity]).toEqual([...reversed.supportByEntity]);
  });

  it('uses ASCII identifier order to break equal leadership expertise ties', () => {
    const entities = [
      warrior('leader-b', 'blue', 0, 0, { leadershipExpertise: 0.8 }),
      warrior('leader-a', 'blue', 0, 0, { leadershipExpertise: 0.8 }),
    ];

    expect(
      projectMorale(entities, [group('g', ['leader-b', 'leader-a'])]).leaderByGroup.get('g'),
    ).toBe('leader-a');
  });

  it('keeps leader influence on inactive members while excluding their support and cohesion', () => {
    const leader = warrior('leader', 'blue', 0, 0, { leadershipExpertise: 0.8 });
    const follower = warrior('follower', 'blue', 1, 0);
    const fallen = warrior('fallen', 'blue', 2, 0, {
      condition: { stamina: 1, wounds: [], incapacitated: true, morale: 0.7 },
    });

    const projected = projectMorale(
      [fallen, follower, leader],
      [group('g', ['fallen', 'follower', 'leader'])],
    );

    expect(projected.supportByEntity.get('leader')).toBe(0.5);
    expect(projected.supportByEntity.get('follower')).toBe(0.5);
    expect(projected.supportByEntity.get('fallen')).toBe(0);
    expect(projected.influenceByEntity.get('fallen')).toBeGreaterThan(0);
    expect(projected.cohesionByGroup.get('g')).toBeCloseTo(0.6);
  });

  it('infers initial phases before leadership and counts routers against active cohesion', () => {
    const routingExpert = warrior('routing-expert', 'blue', 0, 0, {
      leadershipExpertise: 1,
      condition: { stamina: 1, wounds: [], morale: 0.2 },
    });
    const steadyLeader = warrior('steady-leader', 'blue', 0.5, 0, {
      leadershipExpertise: 0.5,
    });
    const steadyFollower = warrior('steady-follower', 'blue', 1, 0);
    const entities = [routingExpert, steadyFollower, steadyLeader];
    const groups = [
      group(
        'g',
        entities.map(({ entityId }) => entityId),
      ),
    ];
    const system = new MoraleSystem();

    system.initialize(entities, groups);
    const projected = projectMorale(entities, groups);
    const withoutRouter = projectMorale(
      [steadyLeader, steadyFollower],
      [group('g', ['steady-leader', 'steady-follower'])],
    );

    expect(projected.leaderByGroup.get('g')).toBe('steady-leader');
    expect(routingExpert.moraleState?.leaderInfluence).toBeGreaterThan(0);
    expect(projected.cohesionByGroup.get('g')).toBeLessThan(
      withoutRouter.cohesionByGroup.get('g')!,
    );
  });

  it('reuses a stable same-tick projection equal to a fresh projection', () => {
    const leader = warrior('leader', 'blue', 0, 0, { leadershipExpertise: 1 });
    const follower = warrior('follower', 'blue', 1, 0);
    const entities = [leader, follower];
    const groups = [group('g', ['leader', 'follower'])];
    const system = new MoraleSystem();
    system.initialize(entities, groups);

    const reused = system.advance(1, entities, groups, 'hidden', noCasualties);

    expect(reused).toEqual(projectMorale(entities, groups));
  });

  it('invalidates the projection when a steady leader becomes shaken', () => {
    const leader = warrior('leader', 'blue', 0, 0, {
      leadershipExpertise: 1,
      condition: { stamina: 1, wounds: [], morale: 0.46 },
    });
    const follower = warrior('follower', 'blue', 1, 0);
    const entities = [leader, follower];
    const groups = [group('g', ['leader', 'follower'])];
    const system = new MoraleSystem();
    system.initialize(entities, groups);
    leader.condition!.wounds.push({
      woundId: 'new-wound',
      region: 'left-arm',
      kind: 'cut',
      severity: 0.1,
    });

    const reused = system.advance(1, entities, groups, 'hidden', noCasualties);

    expect(leader.moraleState?.status).toBe('shaken');
    expect(reused).toBeUndefined();
  });

  it.each([
    { activity: 'active', incapacitated: false },
    { activity: 'inactive', incapacitated: true },
  ])(
    'invalidates inferred routing for an $activity initialized entity with missing state',
    ({ incapacitated }) => {
      const entity = warrior('router', 'blue', 0, 0, {
        condition: { stamina: 1, wounds: [], incapacitated, morale: 0.1 },
      });
      const entities = [entity];
      const groups = [group('g', ['router'])];
      const system = new MoraleSystem();
      system.initialize(entities, groups);
      delete entity.moraleState;

      const reused = system.advance(1, entities, groups, 'hidden', noCasualties);

      expect(entity).toMatchObject({ moraleState: { status: 'routing' } });
      expect(reused).toBeUndefined();
    },
  );

  it('keeps legacy agency while restricting shaken, routing, and recovering entities', () => {
    const legacy = warrior('legacy', 'blue', 0, 0);
    delete legacy.moraleState;
    const shaken = warrior('shaken', 'blue', 0, 0, {
      moraleState: { status: 'shaken', changedTick: 1, leaderInfluence: 0.5, support: 1 },
    });
    const routing = warrior('routing', 'blue', 0, 0, {
      moraleState: { status: 'routing', changedTick: 1, leaderInfluence: 1, support: 1 },
    });
    const recovering = warrior('recovering', 'blue', 0, 0, {
      moraleState: { status: 'recovering', changedTick: 1, leaderInfluence: 1, support: 1 },
    });

    expect([
      canFollowOrders(legacy),
      canEngage(legacy),
      formationCoordinationFactor(legacy),
    ]).toEqual([true, true, 1]);
    expect(canFollowOrders(shaken)).toBe(true);
    expect(canEngage(shaken)).toBe(false);
    expect(formationCoordinationFactor(shaken)).toBeLessThan(
      formationCoordinationFactor({
        ...shaken,
        moraleState: { ...shaken.moraleState!, status: 'steady' },
      }),
    );
    expect(canFollowOrders(routing)).toBe(false);
    expect(canFollowOrders(recovering)).toBe(false);
  });

  it('ignores every enemy fact under hidden contact policy', () => {
    const alone = warrior('blue', 'blue', 0, 0);
    const threatened = warrior('blue', 'blue', 0, 0);
    const enemy = warrior('red', 'red', 0.1, 0, {
      condition: {
        stamina: 1,
        wounds: [{ woundId: 'irrelevant', region: 'head', kind: 'cut', severity: 1 }],
        morale: 0,
      },
      leadershipExpertise: 1,
      moraleState: { status: 'routing', changedTick: 0, leaderInfluence: 1, support: 1 },
    });
    const first = new MoraleSystem();
    const second = new MoraleSystem();
    first.initialize([alone], [group('blue-group', ['blue'])]);
    second.initialize(
      [threatened, enemy],
      [group('blue-group', ['blue']), group('red-group', ['red'])],
    );

    for (let tick = 1; tick <= 60; tick += 1) {
      first.advance(tick, [alone], [group('blue-group', ['blue'])], 'hidden', noCasualties);
      second.advance(
        tick,
        [enemy, threatened],
        [group('red-group', ['red']), group('blue-group', ['blue'])],
        'hidden',
        noCasualties,
      );
    }

    expect(threatened.condition!.morale).toBe(alone.condition!.morale);
    expect(threatened.moraleState).toEqual(alone.moraleState);
  });

  it('caps visible threat and routing pressure after three full-strength sources', () => {
    function moraleAfterThreats(count: number): number {
      const recipient = warrior('recipient', 'blue', 0, 0);
      const enemies = Array.from({ length: count }, (_, index) =>
        warrior(`enemy-${index}`, 'red', 0, 0),
      );
      const entities = [recipient, ...enemies];
      const groups = [group('blue', ['recipient'])];
      const system = new MoraleSystem();
      system.initialize(entities, groups);
      system.advance(1, entities, groups, 'all-visible-sandbox', noCasualties);
      return recipient.condition!.morale!;
    }

    function moraleAfterRouters(count: number): number {
      const recipient = warrior('recipient', 'blue', 0, 0);
      const routers = Array.from({ length: count }, (_, index) =>
        warrior(`router-${index}`, 'blue', 0, 0, {
          condition: { stamina: 1, wounds: [], morale: 0.1 },
        }),
      );
      const entities = [recipient, ...routers];
      const groups = [
        group(
          'blue',
          entities.map(({ entityId }) => entityId),
        ),
      ];
      const system = new MoraleSystem();
      system.initialize(entities, groups);
      system.advance(1, entities, groups, 'hidden', noCasualties);
      return recipient.condition!.morale!;
    }

    expect(moraleAfterThreats(4)).toBe(moraleAfterThreats(3));
    expect(moraleAfterRouters(4)).toBe(moraleAfterRouters(3));
  });

  it('uses the circular threat radius after checking each terrain axis', () => {
    function moraleWithEnemyAt(x: number, z: number): number {
      const recipient = warrior('recipient', 'blue', 0, 0);
      const enemy = warrior('enemy', 'red', x, z);
      const entities = [recipient, enemy];
      const groups = [group('blue-group', ['recipient'])];
      const system = new MoraleSystem();
      system.initialize(entities, groups);
      system.advance(1, entities, groups, 'all-visible-sandbox', noCasualties);
      return recipient.condition!.morale!;
    }

    const radius = THREAT_RADIUS_METERS;
    const outside = moraleWithEnemyAt(-radius - 0.1, 0);
    expect(moraleWithEnemyAt(0, radius)).toBe(outside);
    expect(moraleWithEnemyAt(radius * 0.75, radius * 0.75)).toBe(outside);
    expect(moraleWithEnemyAt(0, -radius + 0.1)).toBeLessThan(outside);
  });

  it('applies new wound and casualty shock once, including stronger pre-casualty leader loss', () => {
    const leader = warrior('leader', 'blue', 0, 0, { leadershipExpertise: 1 });
    const follower = warrior('follower', 'blue', 1, 0);
    const entities = [leader, follower];
    const prior = [group('old-group', ['leader', 'follower'])];
    const system = new MoraleSystem();
    system.initialize(entities, prior);
    follower.condition!.wounds.push({
      woundId: 'new-wound',
      region: 'left-arm',
      kind: 'cut',
      severity: 0.5,
    });
    leader.condition!.incapacitated = true;
    const casualty = {
      ids: ['leader'],
      previousGroups: prior,
      previousLeaders: new Map([['old-group', 'leader']]),
    };

    system.advance(1, entities, [group('new-group', ['follower'])], 'hidden', casualty);
    const afterShock = follower.condition!.morale!;
    system.advance(2, entities, [group('new-group', ['follower'])], 'hidden', casualty);

    expect(afterShock).toBeLessThan(0.5);
    expect(follower.condition!.morale).toBeGreaterThan(afterShock);
    expect(follower.condition!.wounds).toHaveLength(1);
  });

  it('uses hysteresis and uninterrupted safe time for rout recovery without resetting on regroup', () => {
    const leader = warrior('leader', 'blue', 0, 0, { leadershipExpertise: 1 });
    const follower = warrior('follower', 'blue', 1, 0, {
      condition: { stamina: 1, wounds: [], morale: 0.19 },
    });
    const entities = [leader, follower];
    const system = new MoraleSystem();
    system.initialize(entities, [group('first', ['leader', 'follower'])]);
    expect(follower.moraleState?.status).toBe('routing');

    for (let tick = 1; tick <= 45; tick += 1) {
      system.advance(
        tick,
        entities,
        [group('first', ['leader', 'follower'], true)],
        'hidden',
        noCasualties,
      );
    }
    for (let tick = 46; tick <= 89; tick += 1) {
      system.advance(
        tick,
        entities,
        [group('second', ['follower', 'leader'], true)],
        'hidden',
        noCasualties,
      );
    }
    expect(follower.moraleState?.status).toBe('routing');
    let recoveryTick = 90;
    while (follower.moraleState?.status === 'routing' && recoveryTick <= 600) {
      system.advance(
        recoveryTick,
        entities,
        [group('second', ['follower', 'leader'], true)],
        'hidden',
        noCasualties,
      );
      recoveryTick += 1;
    }
    expect(follower.moraleState?.status).toBe('recovering');

    const recoveringStarted = follower.moraleState!.changedTick;
    for (let tick = recoveryTick; tick < recoveringStarted + 150; tick += 1) {
      system.advance(
        tick,
        entities,
        [group('second', ['follower', 'leader'], true)],
        'hidden',
        noCasualties,
      );
    }
    expect(follower.moraleState?.status).toBe('recovering');
    let steadyTick = recoveringStarted + 150;
    while (follower.moraleState?.status === 'recovering' && steadyTick <= 1_200) {
      system.advance(
        steadyTick,
        entities,
        [group('second', ['follower', 'leader'], true)],
        'hidden',
        noCasualties,
      );
      steadyTick += 1;
    }
    expect(follower.moraleState?.status).toBe('steady');
  });

  it('lets previous-tick local routs cause deterministic chain panic', () => {
    const first = warrior('first', 'blue', 0, 0, {
      condition: { stamina: 0, wounds: [], morale: 0.19 },
    });
    const second = warrior('second', 'blue', 1, 0, {
      condition: { stamina: 0, wounds: [], morale: 0.23 },
    });
    const third = warrior('third', 'blue', 2, 0, {
      condition: { stamina: 0, wounds: [], morale: 0.23 },
    });
    const entities = [third, first, second];
    const groups = [group('line', ['third', 'second', 'first'])];
    const system = new MoraleSystem();
    system.initialize(entities, groups);

    for (let tick = 1; tick <= 180; tick += 1) {
      system.advance(tick, [...entities].reverse(), groups, 'hidden', noCasualties);
    }

    expect(entities.map(({ moraleState }) => moraleState?.status)).toEqual([
      'routing',
      'routing',
      'routing',
    ]);
  });

  it('allows nearby routers to recover without mutually sustaining danger', () => {
    const left = warrior('left', 'blue', 0, 0, {
      condition: { stamina: 1, wounds: [], morale: 0.19 },
    });
    const right = warrior('right', 'blue', 1, 0, {
      condition: { stamina: 1, wounds: [], morale: 0.19 },
    });
    const entities = [left, right];
    const groups = [group('routers', ['left', 'right'])];
    const system = new MoraleSystem();
    system.initialize(entities, groups);

    for (let tick = 1; tick <= 2_000; tick += 1) {
      system.advance(tick, entities, groups, 'hidden', noCasualties);
    }

    expect(entities.map(({ moraleState }) => moraleState?.status)).toEqual(['steady', 'steady']);
  });

  it('applies weaker local friendly panic across groups without a distant or enemy effect', () => {
    const casualty = warrior('casualty', 'blue', 0, 0, { leadershipExpertise: 1 });
    const ownGroup = warrior('own-group', 'blue', 1, 0);
    const nearbyGroup = warrior('nearby-group', 'blue', 2, 0);
    const distantGroup = warrior('distant-group', 'blue', 8, 0);
    const nearbyEnemy = warrior('nearby-enemy', 'red', 2, 0);
    const entities = [casualty, ownGroup, nearbyGroup, distantGroup, nearbyEnemy];
    const previousGroups = [
      group('casualty-group', ['casualty', 'own-group']),
      group('nearby', ['nearby-group']),
      group('distant', ['distant-group']),
      group('enemy', ['nearby-enemy']),
    ];
    const system = new MoraleSystem();
    system.initialize(entities, previousGroups);
    casualty.condition!.incapacitated = true;

    system.advance(1, entities, previousGroups, 'hidden', {
      ids: ['casualty'],
      previousGroups,
      previousLeaders: new Map([['casualty-group', 'casualty']]),
    });

    expect(ownGroup.condition!.morale).toBeLessThan(nearbyGroup.condition!.morale!);
    expect(nearbyGroup.condition!.morale).toBeLessThan(distantGroup.condition!.morale!);
    expect(nearbyEnemy.condition!.morale).toBe(distantGroup.condition!.morale);
  });

  it('spreads weaker routing pressure to a nearby friendly group but not at distance', () => {
    const router = warrior('router', 'blue', 0, 0, {
      condition: { stamina: 1, wounds: [], morale: 0.19 },
    });
    const nearby = warrior('nearby', 'blue', 1, 0, {
      condition: { stamina: 1, wounds: [], morale: 0.3 },
    });
    const distant = warrior('distant', 'blue', 8, 0, {
      condition: { stamina: 1, wounds: [], morale: 0.3 },
    });
    const entities = [router, nearby, distant];
    const groups = [group('router-group', ['router']), group('other-group', ['nearby', 'distant'])];
    const system = new MoraleSystem();
    system.initialize(entities, groups);

    system.advance(1, entities, groups, 'hidden', noCasualties);

    expect(nearby.condition!.morale).toBeLessThan(distant.condition!.morale!);
    expect(router.condition!.morale).toBeGreaterThan(0.19);
  });
});
