import type { MeleeWeaponProfile, WoundKind } from '../../contracts/src/index.js';

export interface MeleeProfile {
  readonly windUpTicks: number;
  readonly recoveryTicks: number;
  readonly staminaCost: number;
  readonly handLateralOffsetMeters: number;
  readonly acquisitionHalfArcRadians: number;
  readonly strikeHalfArcRadians: number;
  readonly aimDispersionMeters: number;
  readonly severityMinimum: number;
  readonly severityRange: number;
  readonly woundKind: WoundKind;
}

const PROFILES: Readonly<Record<MeleeWeaponProfile['kind'], MeleeProfile>> = {
  spear: {
    windUpTicks: 9,
    recoveryTicks: 15,
    staminaCost: 0.045,
    handLateralOffsetMeters: 0.12,
    acquisitionHalfArcRadians: Math.PI / 3,
    strikeHalfArcRadians: Math.PI / 4,
    aimDispersionMeters: 0.12,
    severityMinimum: 0.3,
    severityRange: 0.48,
    woundKind: 'puncture',
  },
  sword: {
    windUpTicks: 7,
    recoveryTicks: 12,
    staminaCost: 0.04,
    handLateralOffsetMeters: 0.3,
    acquisitionHalfArcRadians: Math.PI / 2.8,
    strikeHalfArcRadians: Math.PI / 3,
    aimDispersionMeters: 0.16,
    severityMinimum: 0.24,
    severityRange: 0.42,
    woundKind: 'cut',
  },
  dagger: {
    windUpTicks: 5,
    recoveryTicks: 9,
    staminaCost: 0.027,
    handLateralOffsetMeters: 0.12,
    acquisitionHalfArcRadians: Math.PI / 3,
    strikeHalfArcRadians: Math.PI / 4,
    aimDispersionMeters: 0.1,
    severityMinimum: 0.15,
    severityRange: 0.32,
    woundKind: 'puncture',
  },
  axe: {
    windUpTicks: 11,
    recoveryTicks: 18,
    staminaCost: 0.06,
    handLateralOffsetMeters: 0.3,
    acquisitionHalfArcRadians: Math.PI / 3.2,
    strikeHalfArcRadians: Math.PI / 3.5,
    aimDispersionMeters: 0.2,
    severityMinimum: 0.36,
    severityRange: 0.52,
    woundKind: 'cut',
  },
};

export function meleeProfile(weapon: MeleeWeaponProfile): MeleeProfile {
  return PROFILES[weapon.kind];
}
