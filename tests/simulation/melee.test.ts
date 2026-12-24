import { describe, expect, it } from 'vitest';

import type {
  ArenaObstacle,
  LivingEntity,
  MeleeEvent,
} from '../../packages/contracts/src/index.js';
import { createMeleeScenario } from '../../packages/simulation/src/demoScenario.js';
import { isIncapacitated, MeleeCombat } from '../../packages/simulation/src/melee.js';
import { firstBodyContact } from '../../packages/simulation/src/meleeGeometry.js';

const EMPTY_OBSTACLES: readonly ArenaObstacle[] = [];

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
  weaponProfileId = 'norse-spear',
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: { weaponProfileId, shieldProfileId: 'norse-round-shield' },
    condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
  };
}

function run(
  combat: MeleeCombat,
  entities: LivingEntity[],
  throughTick = 90,
  engagingIds: ReadonlySet<string> = new Set(entities.map(({ entityId }) => entityId)),
  contactPolicy: 'hidden' | 'all-visible-sandbox' = 'all-visible-sandbox',
  obstacles: readonly ArenaObstacle[] = EMPTY_OBSTACLES,
): readonly MeleeEvent[] {
  combat.initialize(entities);
  for (let tick = 1; tick <= throughTick; tick += 1) {
    combat.advance(tick, entities, engagingIds, contactPolicy, obstacles);
  }
  return combat.recentEvents();
}

describe('S12 authoritative melee', () => {
  it('treats a strike starting inside a body zone as immediate contact', () => {
    const target = warrior('target', 'red', 0, 0, 0);
    const from = { x: 0, y: 1.18, z: 0 };
    expect(firstBodyContact({ from, to: { x: 0, y: 1.18, z: 0.1 } }, target)).toEqual({
      position: from,
      distanceFraction: 0,
      region: 'torso',
    });
  });
  it('is deterministic under entity reordering and plans simultaneous impacts from one snapshot', () => {
    const make = () => [
      warrior('blue-a', 'blue', 0, 1.35, Math.PI),
      warrior('red', 'red', 0, 0, 0),
      warrior('blue-b', 'blue', 0, -1.35, 0),
    ];
    const first = make();
    const second = make().reverse();
    const firstCombat = new MeleeCombat(417);
    const secondCombat = new MeleeCombat(417);

    run(firstCombat, first, 20);
    run(secondCombat, second, 20);

    const normalize = (entities: LivingEntity[]) =>
      entities
        .map(({ entityId, condition, meleeState }) => ({ entityId, condition, meleeState }))
        .sort((a, b) => (a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0));
    expect(secondCombat.recentEvents()).toEqual(firstCombat.recentEvents());
    expect(normalize(second)).toEqual(normalize(first));
    const simultaneousTick = firstCombat.recentEvents()[0].tick;
    expect(
      firstCombat.recentEvents().filter(({ tick }) => tick === simultaneousTick).length,
    ).toBeGreaterThan(1);
  });

  it('preserves legacy behavior when the public phases are driven separately', () => {
    const make = () => [
      warrior('a', 'blue', 0, 0.55, Math.PI),
      warrior('b', 'red', 0, -0.55, Math.PI),
    ];
    const legacyEntities = make();
    const phasedEntities = make();
    const legacy = new MeleeCombat(12);
    const phased = new MeleeCombat(12);
    const engaging = new Set(['a']);
    legacy.initialize(legacyEntities);
    phased.initialize(phasedEntities);

    let sawProposal = false;
    for (let tick = 1; tick <= 20; tick += 1) {
      legacy.advance(tick, legacyEntities, engaging, 'all-visible-sandbox', EMPTY_OBSTACLES);
      phased.damage.beginTick(tick, phasedEntities);
      phased.prepareTick(tick, phasedEntities, engaging);
      const woundsBeforeResolution = phasedEntities[1].condition!.wounds.length;
      const proposals = phased.resolveDueImpacts(tick, phasedEntities, EMPTY_OBSTACLES);
      if (proposals.length) {
        sawProposal = true;
        expect(phasedEntities[1].condition!.wounds).toHaveLength(woundsBeforeResolution);
        expect(phased.resolveDueImpacts(tick, phasedEntities, EMPTY_OBSTACLES)).toEqual([]);
      }
      phased.damage.applyImpacts(tick, phasedEntities, proposals);
      phased.acquireAttacks(tick, phasedEntities, engaging, 'all-visible-sandbox');
    }

    expect(sawProposal).toBe(true);
    expect(phasedEntities).toEqual(legacyEntities);
    expect(phased.recentEvents()).toEqual(legacy.recentEvents());
  });

  it('requires reach and a forward acquisition angle and never pursues', () => {
    const outOfReach = [warrior('a', 'blue', 0, 0, 0), warrior('b', 'red', 0, 2.6, Math.PI)];
    expect(run(new MeleeCombat(1), outOfReach, 60)).toEqual([]);
    expect(outOfReach[0].positionMeters).toEqual({ x: 0, y: 0, z: 0 });

    const behind = [warrior('a', 'blue', 0, 0, 0), warrior('b', 'red', 0, -1, 0)];
    expect(run(new MeleeCombat(1), behind, 60, new Set(['a']))).toEqual([]);
  });

  it.each([
    ['norse-spear', 2, 2.6],
    ['norse-sword', 1.2, 1.6],
    ['norse-axe', 1.14, 1.5],
  ] as const)('acquires %s at the anatomical reach boundary', (weapon, reachable, distant) => {
    for (const [distance, expectedPhase] of [
      [reachable, 'wind-up'],
      [distant, 'ready'],
    ] as const) {
      const entities = [
        warrior('attacker', 'blue', 0, 0, 0, weapon),
        warrior('target', 'red', 0, distance, Math.PI),
      ];
      run(new MeleeCombat(12), entities, 1, new Set(['attacker']));
      expect(entities[0].meleeState?.phase).toBe(expectedPhase);
    }
  });

  it('resolves a shield before the body, while a rear strike wounds', () => {
    const scenario = createMeleeScenario();
    const front = scenario.entities;
    expect(front.map(({ equipment }) => equipment?.weaponProfileId)).toEqual([
      'norse-spear',
      'norse-sword',
    ]);
    expect(
      run(new MeleeCombat(scenario.seed), front, 16, new Set(['hill-duelist-1']))[0],
    ).toMatchObject({ result: 'shield-block' });
    expect(front[0].condition?.wounds).toEqual([]);

    const rear = [warrior('a', 'blue', 0, 0.55, Math.PI), warrior('b', 'red', 0, -0.55, Math.PI)];
    const events = run(new MeleeCombat(12), rear, 12, new Set(['a']));
    expect(events[0]).toMatchObject({ result: 'hit', attackerId: 'a', targetId: 'b' });
    expect(rear[1].condition?.wounds).toHaveLength(1);
    expect(rear[1].condition?.wounds[0].woundId).toBe('melee-1f2rmg4');
    expect(rear[1].condition?.wounds[0].severity).toBeGreaterThanOrEqual(0.1);
  });

  it('stops at raised static geometry and at an intervening ally without friendly wounds', () => {
    const wall: ArenaObstacle = {
      obstacleId: 'wall',
      boundsMeters: { minX: -0.5, maxX: 0.5, minZ: -0.05, maxZ: 0.05 },
      heightMeters: 2,
    };
    const blocked = [
      warrior('a', 'blue', 0, 0.55, Math.PI),
      warrior('b', 'red', 0, -0.55, Math.PI),
    ];
    expect(
      run(new MeleeCombat(8), blocked, 12, new Set(['a']), 'all-visible-sandbox', [wall])[0],
    ).toMatchObject({ result: 'obstructed' });

    const ally = [
      warrior('a', 'blue', 0, 0.7, Math.PI),
      warrior('friend', 'blue', 0, 0, Math.PI),
      warrior('b', 'red', 0, -0.7, Math.PI),
    ];
    expect(run(new MeleeCombat(8), ally, 12, new Set(['a']))[0]).toMatchObject({
      result: 'obstructed',
    });
    expect(ally[1].condition?.wounds).toEqual([]);
  });

  it('charges stamina at wind-up and cancellation preserves the recovery deadline', () => {
    const entities = [
      warrior('a', 'blue', 0, 0.55, Math.PI),
      warrior('b', 'red', 0, -0.55, Math.PI),
    ];
    const combat = new MeleeCombat(3);
    combat.initialize(entities);
    combat.advance(1, entities, new Set(['a']), 'all-visible-sandbox', EMPTY_OBSTACLES);
    expect(entities[0].condition!.stamina).toBeLessThan(1);
    expect(entities[0].meleeState).toMatchObject({ phase: 'wind-up' });

    combat.advance(2, entities, new Set(), 'all-visible-sandbox', EMPTY_OBSTACLES);
    const cancelled = entities[0].meleeState;
    expect(cancelled).toMatchObject({ phase: 'recovery' });
    expect(cancelled).toHaveProperty('phaseEndsTick');
    const deadline = cancelled?.phase === 'recovery' ? cancelled.phaseEndsTick : -1;
    for (let tick = 3; tick < deadline; tick += 1) {
      combat.advance(tick, entities, new Set(), 'all-visible-sandbox', EMPTY_OBSTACLES);
      expect(entities[0].meleeState?.phase).toBe('recovery');
    }
    expect(combat.recentEvents()).toEqual([]);
  });

  it('revalidates impact arc, clips delivery to current reach, and penalizes low control', () => {
    const fresh = [
      warrior('fresh', 'blue', 0, 0.55, Math.PI),
      warrior('target', 'red', 0, -0.55, Math.PI),
    ];
    const tired = [
      warrior('tired', 'blue', 0, 0.55, Math.PI),
      warrior('target', 'red', 0, -0.55, Math.PI),
    ];
    tired[0].condition!.stamina = 0.05;
    const freshCombat = new MeleeCombat(31);
    const tiredCombat = new MeleeCombat(31);
    freshCombat.initialize(fresh);
    tiredCombat.initialize(tired);
    freshCombat.advance(1, fresh, new Set(['fresh']), 'all-visible-sandbox', EMPTY_OBSTACLES);
    tiredCombat.advance(1, tired, new Set(['tired']), 'all-visible-sandbox', EMPTY_OBSTACLES);
    const freshEnd =
      fresh[0].meleeState?.phase === 'wind-up' ? fresh[0].meleeState.phaseEndsTick : 0;
    const tiredEnd =
      tired[0].meleeState?.phase === 'wind-up' ? tired[0].meleeState.phaseEndsTick : 0;
    expect(tiredEnd).toBeGreaterThan(freshEnd);

    const exhausted = [
      warrior('exhausted', 'blue', 0, 0.55, Math.PI),
      warrior('target', 'red', 0, -0.55, Math.PI),
    ];
    exhausted[0].condition!.stamina = 0.04;
    const exhaustedCombat = new MeleeCombat(31);
    exhaustedCombat.initialize(exhausted);
    exhaustedCombat.advance(
      1,
      exhausted,
      new Set(['exhausted']),
      'all-visible-sandbox',
      EMPTY_OBSTACLES,
    );
    expect(exhausted[0].meleeState).toEqual({ phase: 'ready', phaseStartedTick: 0 });
    expect(exhausted[0].condition?.stamina).toBe(0.04);

    fresh[0].facingRadians = Math.PI / 2;
    for (let tick = 2; tick <= freshEnd; tick += 1) {
      freshCombat.advance(tick, fresh, new Set(['fresh']), 'all-visible-sandbox', EMPTY_OBSTACLES);
    }
    expect(freshCombat.recentEvents()[0]).toMatchObject({ result: 'miss' });

    const displaced = [
      warrior('attacker', 'blue', 0, 0.55, Math.PI),
      warrior('victim', 'red', 0, -0.55, Math.PI),
    ];
    const displacedCombat = new MeleeCombat(32);
    displacedCombat.initialize(displaced);
    displacedCombat.advance(
      1,
      displaced,
      new Set(['attacker']),
      'all-visible-sandbox',
      EMPTY_OBSTACLES,
    );
    const impactTick =
      displaced[0].meleeState?.phase === 'wind-up' ? displaced[0].meleeState.phaseEndsTick : 0;
    displaced[0].positionMeters.z = 2;
    for (let tick = 2; tick <= impactTick; tick += 1) {
      displacedCombat.advance(
        tick,
        displaced,
        new Set(['attacker']),
        'all-visible-sandbox',
        EMPTY_OBSTACLES,
      );
    }
    expect(displacedCombat.recentEvents()[0]).toMatchObject({ result: 'miss' });
    expect(displaced[1].condition?.wounds).toEqual([]);
  });

  it('progresses accumulated bleeding once per tick and latches incapacity', () => {
    const victim = warrior('victim', 'red', 0, 0, 0);
    victim.condition = {
      stamina: 1,
      wounds: [{ woundId: 'authored', region: 'torso', kind: 'puncture', severity: 0.95 }],
      bloodLossFraction: 0.1,
      incapacitated: false,
    };
    const combat = new MeleeCombat(9);
    combat.initialize([victim]);
    const newly = combat.advance(1, [victim], new Set(), 'all-visible-sandbox', EMPTY_OBSTACLES);
    expect(newly).toEqual(['victim']);
    expect(victim.condition.bloodLossFraction).toBeGreaterThan(0.1);
    expect(isIncapacitated(victim.condition)).toBe(true);
    expect(victim.meleeState).toEqual({ phase: 'incapacitated', phaseStartedTick: 1 });
    expect(combat.advance(2, [victim], new Set(), 'all-visible-sandbox', EMPTY_OBSTACLES)).toEqual(
      [],
    );
  });

  it('does not acquire or disclose opposing entities under hidden contact policy', () => {
    const entities = [
      warrior('secret-a', 'blue', 0, 0.5, Math.PI),
      warrior('secret-b', 'red', 0, -0.5, 0),
    ];
    const events = run(new MeleeCombat(99), entities, 90, undefined, 'hidden');
    expect(events).toEqual([]);
    expect(entities.every(({ meleeState }) => meleeState?.phase === 'ready')).toBe(true);
    expect(JSON.stringify(entities[0])).not.toContain('secret-b');
  });

  it('bounds event history and creates unique schema-safe wound IDs despite authored collisions', () => {
    const entities = [
      warrior('a', 'blue', 0, 0.35, Math.PI, 'norse-sword'),
      warrior('b', 'red', 0, -0.35, Math.PI),
    ];
    entities[1].condition!.wounds.push({
      woundId: 'melee-b-a-1-0',
      region: 'left-leg',
      kind: 'cut',
      severity: 0.1,
    });
    const combat = new MeleeCombat(25);
    run(combat, entities, 30, new Set(['a']));
    const ids = entities[1].condition!.wounds.map(({ woundId }) => woundId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.length <= 64)).toBe(true);

    const crowded = [
      ...Array.from({ length: 70 }, (_, index) =>
        warrior(`attacker-${index}`, 'blue', 0, 0.55, Math.PI),
      ),
      warrior('target', 'red', 0, -0.55, Math.PI),
    ];
    const crowdedCombat = new MeleeCombat(26);
    run(crowdedCombat, crowded, 12, new Set(crowded.slice(0, 70).map(({ entityId }) => entityId)));
    expect(crowdedCombat.recentEvents()).toHaveLength(64);
  });
});
