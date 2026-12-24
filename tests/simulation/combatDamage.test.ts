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

function proposal(overrides: Partial<DamageProposal> = {}): DamageProposal {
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
