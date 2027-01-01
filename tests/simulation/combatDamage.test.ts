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

type WeaponImpact = Extract<DamageProposal, { sourceKind: 'melee' | 'arrow' }>;

function proposal(overrides: Partial<WeaponImpact> = {}): WeaponImpact {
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

describe('L19 critical impact classification', () => {
  it('latches the first qualifying wound in canonical order and clears the record on initialization', () => {
    const slash = proposal({ region: 'head', severity: 0.8 });
    const arrow = proposal({
      sourceKind: 'arrow',
      sourceId: 'arrow-4',
      region: 'head',
      kind: 'puncture',
      severity: 0.72,
    });
    const forward = [slash, arrow, arrow];
    const reverse = [arrow, slash, arrow];
    const outcomes = [forward, reverse].map((impacts) => {
      const target = warrior('red-1', 'red');
      const entities = [warrior('blue-1', 'blue'), target];
      const damage = new CombatDamage(24, false, true);
      damage.initialize(entities);
      expect(damage.applyImpacts(5, entities, impacts)).toEqual([target.entityId]);
      const wounds = target.condition!.wounds;
      expect(wounds).toHaveLength(2);
      expect(wounds[0]).toMatchObject({ kind: 'puncture', severity: 0.72 });
      expect(wounds[1]).toMatchObject({ kind: 'cut', severity: 0.8 });
      const record = damage.fatalityFor(target.entityId);
      expect(record).toEqual({ entityId: target.entityId, woundId: wounds[0].woundId, tick: 5 });
      expect(damage.applyImpacts(5, entities, [slash, arrow])).toEqual([]);
      expect(damage.applyImpacts(6, entities, [{ ...slash, sequence: 2 }])).toEqual([]);
      expect(target.condition!.wounds).toHaveLength(2);
      expect(damage.fatalityFor(target.entityId)).toEqual(record);
      damage.initialize(entities);
      expect(damage.fatalityFor(target.entityId)).toBeUndefined();
      return { record, wounds };
    });
    expect(outcomes[0]).toEqual(outcomes[1]);
  });

  it('classifies a single fresh melee cut exactly at the threshold', () => {
    const target = warrior('red-1', 'red');
    const entities = [warrior('blue-1', 'blue'), target];
    const damage = new CombatDamage(24, false, true);
    damage.initialize(entities);
    expect(
      damage.applyImpacts(1, entities, [proposal({ region: 'head', severity: 0.72 })]),
    ).toEqual([target.entityId]);
    expect(damage.fatalityFor(target.entityId)).toEqual({
      entityId: target.entityId,
      woundId: target.condition!.wounds[0].woundId,
      tick: 1,
    });
  });

  const ordinary: readonly { label: string; impacts: readonly DamageProposal[] }[] = [
    {
      label: 'two cumulative head impacts',
      impacts: [
        proposal({ region: 'head', severity: 0.4 }),
        proposal({ region: 'head', severity: 0.4, sequence: 2 }),
      ],
    },
    {
      label: 'one blunt impact',
      impacts: [proposal({ region: 'head', kind: 'blunt', severity: 0.8 })],
    },
    { label: 'one torso impact', impacts: [proposal({ severity: 0.95 })] },
    {
      label: 'one animal impact',
      impacts: [{ ...proposal({ region: 'head', severity: 0.8 }), sourceKind: 'animal' }],
    },
  ];

  it.each(ordinary)('keeps $label as ordinary incapacity', ({ impacts }) => {
    const target = warrior('red-1', 'red');
    const entities = [warrior('blue-1', 'blue'), target];
    const damage = new CombatDamage(18, false, true);
    damage.initialize(entities);
    expect(damage.applyImpacts(3, entities, impacts)).toEqual([target.entityId]);
    expect(target.condition!.incapacitated).toBe(true);
    expect(damage.fatalityFor(target.entityId)).toBeUndefined();
  });

  it('ignores severity already in the starting scenario and incapacity from delayed bleeding', () => {
    const authored = warrior('red-1', 'red');
    authored.condition!.wounds = [
      { woundId: 'prior-head-impact', region: 'head', kind: 'cut', severity: 0.8 },
    ];
    const bleeding = warrior('red-2', 'red');
    bleeding.condition!.wounds = [
      { woundId: 'prior-torso-impact', region: 'torso', kind: 'cut', severity: 0.4 },
    ];
    bleeding.condition!.bloodLossFraction = 0.41997;
    const entities = [authored, bleeding];
    const damage = new CombatDamage(20, false, true);
    damage.initialize(entities);
    expect(damage.beginTick(1, entities)).toEqual([authored.entityId, bleeding.entityId]);
    for (const { entityId } of entities) expect(damage.fatalityFor(entityId)).toBeUndefined();
  });
});
