import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  ContractError,
  type CharacterCondition,
  type EquipmentCatalog,
  type EquipmentLoadout,
} from '../../packages/contracts/src/index.js';
import {
  EQUIPMENT_CATALOG,
  getShieldProfile,
  getWeaponProfile,
  resolveEquipment,
  validateEquipmentCatalog,
} from '../../packages/simulation/src/equipment.js';
import {
  advanceCharacterCondition,
  characterReadiness,
} from '../../packages/simulation/src/characterCondition.js';

const AXE_AND_SHIELD: EquipmentLoadout = {
  weaponProfileId: 'norse-axe',
  shieldProfileId: 'norse-round-shield',
};
const SPEAR_AND_SHIELD: EquipmentLoadout = {
  weaponProfileId: 'norse-spear',
  shieldProfileId: 'norse-round-shield',
};

function condition(stamina = 1, wounds: CharacterCondition['wounds'] = []): CharacterCondition {
  return { stamina, wounds };
}

describe('S11 equipment catalog', () => {
  it('exposes the validated immutable provisional profiles', () => {
    expect(getWeaponProfile('norse-spear')).toMatchObject({
      kind: 'spear',
      lengthMeters: 2.2,
      massKilograms: 1.25,
      reachMeters: 1.65,
      headLengthMeters: 0.335,
      hands: 1,
    });
    expect(getWeaponProfile('norse-sword')).toMatchObject({
      kind: 'sword',
      lengthMeters: 0.96,
      massKilograms: 1.1,
      reachMeters: 0.81,
      headLengthMeters: 0.81,
    });
    expect(getWeaponProfile('norse-axe')).toMatchObject({
      kind: 'axe',
      lengthMeters: 0.75,
      massKilograms: 0.65,
      reachMeters: 0.72,
      headLengthMeters: 0.127,
    });
    expect(getShieldProfile('norse-round-shield')).toMatchObject({
      kind: 'round-shield',
      diameterMeters: 0.9,
      massKilograms: 3.1,
      boardThicknessMeters: 0.0085,
      grip: 'center-grip',
    });
    expect(Object.isFrozen(EQUIPMENT_CATALOG)).toBe(true);
    expect(Object.isFrozen(EQUIPMENT_CATALOG.weapons)).toBe(true);
    expect(EQUIPMENT_CATALOG.weapons.every(Object.isFrozen)).toBe(true);
    expect(EQUIPMENT_CATALOG.shields.every(Object.isFrozen)).toBe(true);
  });

  it('resolves known loadouts and leaves unknown references unresolved', () => {
    expect(resolveEquipment(AXE_AND_SHIELD)).toMatchObject({
      weapon: { profileId: 'norse-axe' },
      shield: { profileId: 'norse-round-shield' },
      totalMassKilograms: 3.75,
    });
    expect(resolveEquipment({ ...AXE_AND_SHIELD, weaponProfileId: 'missing' })).toBeUndefined();
    expect(resolveEquipment({ ...AXE_AND_SHIELD, shieldProfileId: 'missing' })).toBeUndefined();
    expect(getWeaponProfile('missing')).toBeUndefined();
    expect(getShieldProfile('missing')).toBeUndefined();
  });

  it.each([
    {
      label: 'duplicate profile IDs',
      mutate: (catalog: EquipmentCatalog) => catalog.weapons.push({ ...catalog.weapons[0] }),
    },
    {
      label: 'reach beyond total length',
      mutate: (catalog: EquipmentCatalog) => {
        catalog.weapons[0].reachMeters = catalog.weapons[0].lengthMeters + 0.01;
      },
    },
    {
      label: 'head beyond total length',
      mutate: (catalog: EquipmentCatalog) => {
        catalog.weapons[0].headLengthMeters = catalog.weapons[0].lengthMeters + 0.01;
      },
    },
    {
      label: 'shield thickness equal to its diameter',
      mutate: (catalog: EquipmentCatalog) => {
        catalog.shields[0].diameterMeters = 0.05;
        catalog.shields[0].boardThicknessMeters = 0.05;
      },
    },
  ])('rejects semantic invalidity: $label', ({ mutate }) => {
    const candidate = structuredClone(EQUIPMENT_CATALOG) as EquipmentCatalog;
    mutate(candidate);
    expect(() => validateEquipmentCatalog(candidate)).toThrow(ContractError);
  });
});

describe('pure character condition', () => {
  it('makes heavier equipment monotonically slower and more tiring', () => {
    const lightReadiness = characterReadiness(AXE_AND_SHIELD, condition());
    const heavyReadiness = characterReadiness(SPEAR_AND_SHIELD, condition());
    expect(heavyReadiness.totalMassKilograms).toBeGreaterThan(lightReadiness.totalMassKilograms);
    expect(heavyReadiness.movementSpeedMetersPerSecond).toBeLessThan(
      lightReadiness.movementSpeedMetersPerSecond,
    );

    const lightAfter = advanceCharacterCondition(condition(), AXE_AND_SHIELD, 10);
    const heavyAfter = advanceCharacterCondition(condition(), SPEAR_AND_SHIELD, 10);
    expect(heavyAfter.stamina).toBeLessThan(lightAfter.stamina);
  });

  it('makes fatigue and persistent leg injuries reduce movement without reaching zero', () => {
    const fresh = characterReadiness(AXE_AND_SHIELD, condition(1));
    const tired = characterReadiness(AXE_AND_SHIELD, condition(0));
    const injured = characterReadiness(
      AXE_AND_SHIELD,
      condition(1, [
        { woundId: 'left-leg-cut', region: 'left-leg', kind: 'cut', severity: 1 },
        { woundId: 'right-leg-blunt', region: 'right-leg', kind: 'blunt', severity: 1 },
      ]),
    );
    expect(tired.movementSpeedMetersPerSecond).toBeLessThan(fresh.movementSpeedMetersPerSecond);
    expect(injured.movementSpeedMetersPerSecond).toBeLessThan(fresh.movementSpeedMetersPerSecond);
    expect(tired.movementSpeedMetersPerSecond).toBeGreaterThan(0);
    expect(injured.movementSpeedMetersPerSecond).toBeGreaterThan(0);
  });

  it('maps right-arm injury to weapon handling and left-arm injury to shield handling', () => {
    const rightArm = characterReadiness(
      AXE_AND_SHIELD,
      condition(1, [{ woundId: 'right-arm-cut', region: 'right-arm', kind: 'cut', severity: 0.8 }]),
    );
    const leftArm = characterReadiness(
      AXE_AND_SHIELD,
      condition(1, [{ woundId: 'left-arm-cut', region: 'left-arm', kind: 'cut', severity: 0.8 }]),
    );
    expect(rightArm.weaponControl).toBeLessThan(leftArm.weaponControl);
    expect(leftArm.shieldControl).toBeLessThan(rightArm.shieldControl);
  });

  it('clamps stamina, recovers only while resting, and preserves every wound', () => {
    const wounds: CharacterCondition['wounds'] = [
      { woundId: 'persistent', region: 'torso', kind: 'puncture', severity: 0.7 },
    ];
    const exhausted = condition(0, wounds);
    const rested = advanceCharacterCondition(exhausted, AXE_AND_SHIELD, 0);
    expect(rested.stamina).toBeCloseTo(0.01 / 30);
    expect(rested.wounds).toBe(wounds);
    expect(rested.wounds).toEqual(wounds);

    const capped = advanceCharacterCondition(condition(1, wounds), AXE_AND_SHIELD, 0);
    expect(capped.stamina).toBe(1);
    expect(capped.wounds).toBe(wounds);

    const depleted = advanceCharacterCondition(condition(0.001, wounds), AXE_AND_SHIELD, 100);
    expect(depleted.stamina).toBe(0);
    expect(depleted.wounds).toBe(wounds);
  });

  it('keeps readiness and condition bounded for generated valid states', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, minExcluded: true, noNaN: true }),
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.constantFrom(AXE_AND_SHIELD, SPEAR_AND_SHIELD),
        (stamina, severity, distanceMeters, equipment) => {
          const current = condition(stamina, [
            { woundId: 'generated', region: 'left-leg', kind: 'blunt', severity },
          ]);
          const readiness = characterReadiness(equipment, current);
          const next = advanceCharacterCondition(current, equipment, distanceMeters);
          expect(readiness.movementSpeedMetersPerSecond).toBeGreaterThan(0);
          expect(readiness.movementSpeedMetersPerSecond).toBeLessThanOrEqual(1.8);
          expect(readiness.weaponControl).toBeGreaterThan(0);
          expect(readiness.weaponControl).toBeLessThanOrEqual(1);
          expect(readiness.shieldControl).toBeGreaterThan(0);
          expect(readiness.shieldControl).toBeLessThanOrEqual(1);
          expect(next.stamina).toBeGreaterThanOrEqual(0);
          expect(next.stamina).toBeLessThanOrEqual(1);
          expect(next.wounds).toBe(current.wounds);
        },
      ),
      { seed: 1_127, numRuns: 100 },
    );
  });

  it('rejects invalid displacement and unresolved equipment', () => {
    expect(() => advanceCharacterCondition(condition(), AXE_AND_SHIELD, -1)).toThrow(RangeError);
    expect(() => advanceCharacterCondition(condition(), AXE_AND_SHIELD, Number.NaN)).toThrow(
      RangeError,
    );
    expect(() =>
      characterReadiness({ ...AXE_AND_SHIELD, weaponProfileId: 'missing' }, condition()),
    ).toThrow(RangeError);
  });
});

describe('S16 ranged equipment and physical load', () => {
  const bowLoadout: EquipmentLoadout = {
    ...AXE_AND_SHIELD,
    ranged: {
      bowProfileId: 'norse-yew-bow',
      arrowProfileId: 'norse-iron-arrow',
      quiverProfileId: 'norse-quiver',
    },
  };

  it('resolves immutable bow, arrow and quiver profiles with the actual remaining carried mass', () => {
    const full = resolveEquipment(bowLoadout, { arrowsRemaining: 24 })!;
    const empty = resolveEquipment(bowLoadout, { arrowsRemaining: 0 })!;
    expect(full.ranged).toMatchObject({
      bow: { lengthMeters: 1.915, hands: 2 },
      arrow: { massKilograms: 0.04 },
      quiver: { capacity: 24 },
    });
    expect(full.totalMassKilograms - empty.totalMassKilograms).toBeCloseTo(0.96);
    expect(Object.isFrozen(EQUIPMENT_CATALOG.bows)).toBe(true);
    expect(EQUIPMENT_CATALOG.bows!.every(Object.isFrozen)).toBe(true);
    expect(resolveEquipment(bowLoadout, { arrowsRemaining: 25 })).toBeUndefined();
    expect(
      resolveEquipment({
        ...bowLoadout,
        ranged: { ...bowLoadout.ranged!, arrowProfileId: 'missing' },
      }),
    ).toBeUndefined();
    const invalid = structuredClone(EQUIPMENT_CATALOG);
    invalid.bows![0].profileId = invalid.weapons[0].profileId;
    expect(() => validateEquipmentCatalog(invalid)).toThrow(ContractError);
  });

  it('models two-handed bow control and the lower carried movement load after shooting', () => {
    const healthy = characterReadiness(bowLoadout, condition(), { arrowsRemaining: 24 });
    const left = characterReadiness(
      bowLoadout,
      condition(1, [{ woundId: 'arm', region: 'left-arm', kind: 'cut', severity: 0.5 }]),
      { arrowsRemaining: 24 },
    );
    const right = characterReadiness(
      bowLoadout,
      condition(1, [{ woundId: 'arm', region: 'right-arm', kind: 'cut', severity: 0.5 }]),
      { arrowsRemaining: 24 },
    );
    expect(left.bowControl).toBeLessThan(healthy.bowControl!);
    expect(right.bowControl).toBe(left.bowControl);
    expect(
      characterReadiness(bowLoadout, condition(), { arrowsRemaining: 0 })
        .movementSpeedMetersPerSecond,
    ).toBeGreaterThan(healthy.movementSpeedMetersPerSecond);
    expect(
      advanceCharacterCondition(condition(0.5), bowLoadout, 0, { arrowsRemaining: 24 }, false)
        .stamina,
    ).toBe(0.5);
  });
});
