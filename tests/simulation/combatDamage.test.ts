import { describe, expect, it } from 'vitest';

import type { LivingEntity } from '../../packages/contracts/src/index.js';
import { CombatDamage, type DamageProposal } from '../../packages/simulation/src/combatDamage.js';

function warrior(entityId: string, factionId: string): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
  };
}

function proposal(
  overrides: Partial<Extract<DamageProposal, { sourceKind: 'melee' | 'arrow' }>> = {},
): DamageProposal {
  return {
    sourceKind: 'melee',
    sourceId: 'blue-1',
    attackerId: 'blue-1',
    targetId: 'red-1',
    sequence: 1,
    region: 'torso',
    kind: 'cut',
    severity: 0.4,
    ...overrides,
  };
}

describe('S16 shared authoritative damage lifecycle', () => {
  it('commits simultaneous cross-source wounds deterministically with unique IDs', () => {
    const make = () => [warrior('blue-1', 'blue'), warrior('red-1', 'red')];
    const impacts = [
      proposal(),
      proposal({
        sourceKind: 'arrow',
        sourceId: 'arrow-7',
        sequence: 7,
        region: 'left-arm',
        kind: 'puncture',
        severity: 0.3,
      }),
    ] satisfies DamageProposal[];
    const firstEntities = make();
    const secondEntities = make().reverse();
    const first = new CombatDamage(417);
    const second = new CombatDamage(417);
    first.initialize(firstEntities);
    second.initialize(secondEntities);

    expect(first.applyImpacts(12, firstEntities, impacts)).toEqual([]);
    expect(second.applyImpacts(12, secondEntities, [...impacts].reverse())).toEqual([]);

    const firstWounds = firstEntities.find(({ entityId }) => entityId === 'red-1')!.condition!
      .wounds;
    const secondWounds = secondEntities.find(({ entityId }) => entityId === 'red-1')!.condition!
      .wounds;
    expect(secondWounds).toEqual(firstWounds);
    expect(new Set(firstWounds.map(({ woundId }) => woundId)).size).toBe(2);
    expect(firstWounds.map(({ woundId }) => woundId)).toEqual([
      expect.stringMatching(/^arrow-/),
      expect.stringMatching(/^melee-/),
    ]);
  });

  it('deduplicates proposals within and across phases without appending wounds twice', () => {
    const entities = [warrior('blue-1', 'blue'), warrior('red-1', 'red')];
    const damage = new CombatDamage(9);
    const impact = proposal();
    damage.initialize(entities);

    damage.applyImpacts(4, entities, [impact, impact]);
    damage.applyImpacts(4, entities, [impact]);

    expect(entities[1].condition!.wounds).toHaveLength(1);
  });

  it('advances existing bleeding exactly once per tick and latches incapacity', () => {
    const victim = warrior('red-1', 'red');
    victim.condition = {
      stamina: 1,
      wounds: [{ woundId: 'authored', region: 'torso', kind: 'puncture', severity: 0.95 }],
      bloodLossFraction: 0.1,
      incapacitated: false,
    };
    const damage = new CombatDamage(5);
    damage.initialize([victim]);

    expect(damage.beginTick(1, [victim])).toEqual(['red-1']);
    const bloodLoss = victim.condition.bloodLossFraction;
    expect(bloodLoss).toBeGreaterThan(0.1);
    expect(victim.condition.incapacitated).toBe(true);
    expect(victim.meleeState).toEqual({ phase: 'incapacitated', phaseStartedTick: 1 });
    expect(damage.beginTick(1, [victim])).toEqual([]);
    expect(damage.beginTick(2, [victim])).toEqual([]);
    expect(victim.condition.bloodLossFraction).toBe(bloodLoss);
  });

  it('validates a whole impact batch before changing conditions', () => {
    const entities = [warrior('blue-1', 'blue'), warrior('red-1', 'red')];
    const damage = new CombatDamage(11);
    damage.initialize(entities);

    expect(() =>
      damage.applyImpacts(3, entities, [proposal(), proposal({ severity: Number.NaN })]),
    ).toThrow(RangeError);
    expect(entities[1].condition!.wounds).toEqual([]);
  });
});

describe('S19a environmental burn lifecycle', () => {
  function burn(targetId: string, tick: number, severity: number): DamageProposal {
    return {
      sourceKind: 'fire',
      sourceId: targetId,
      targetId,
      sequence: tick,
      region: 'torso',
      kind: 'burn',
      severity,
    };
  }

  it('accumulates one burn per exposed warrior without an attacker or duplicate wounds', () => {
    const first = warrior('reed-1', 'reed');
    const second = warrior('reed-2', 'reed');
    const entities = [first, second];
    const damage = new CombatDamage(99, true);
    damage.initialize(entities);
    const firstTick = [burn(first.entityId, 1, 0.2), burn(second.entityId, 1, 0.35)];
    expect(damage.applyImpacts(1, entities, firstTick)).toEqual([]);
    expect(damage.applyImpacts(1, entities, firstTick)).toEqual([]);
    expect(first.condition!.wounds).toMatchObject([{ kind: 'burn', severity: 0.2 }]);
    const woundId = first.condition!.wounds[0].woundId;
    expect(damage.applyImpacts(2, entities, [burn(first.entityId, 2, 0.72)])).toEqual(['reed-1']);
    expect(first.condition!.wounds).toMatchObject([{ woundId, kind: 'burn' }]);
    expect(first.condition!.wounds[0].severity).toBeCloseTo(0.92);
    expect(second.condition!.wounds).toMatchObject([{ kind: 'burn', severity: 0.35 }]);
    damage.beginTick(3, entities);
    expect(second.condition!.bloodLossFraction).toBe(0);
  });

  it('reserves one wound slot for burns and retains batch atomicity at capacity', () => {
    const attacker = warrior('blue-1', 'blue');
    const target = warrior('red-1', 'red');
    target.condition!.wounds = Array.from({ length: 255 }, (_, index) => ({
      woundId: `scratch-${index}`,
      region: 'right-arm',
      kind: 'blunt',
      severity: 0.001,
    }));
    const entities = [attacker, target];
    const damage = new CombatDamage(1, true);
    damage.initialize(entities);
    expect(() =>
      damage.applyImpacts(1, entities, [proposal(), burn(target.entityId, 1, 0.05)]),
    ).toThrow(/limit/);
    expect(target.condition!.wounds).toHaveLength(255);
    expect(damage.applyImpacts(1, entities, [burn(target.entityId, 1, 0.05)])).toEqual([]);
    expect(damage.applyImpacts(2, entities, [burn(target.entityId, 2, 0.07)])).toEqual([]);
    expect(target.condition!.wounds).toHaveLength(256);
    expect(target.condition!.wounds.at(-1)?.kind).toBe('burn');
    expect(target.condition!.wounds.at(-1)?.severity).toBeCloseTo(0.12);
  });
});
