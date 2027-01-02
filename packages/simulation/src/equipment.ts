import {
  ContractError,
  parseEquipmentCatalog,
  type AmmunitionState,
  type ArrowProfile,
  type BowProfile,
  type EquipmentCatalog,
  type EquipmentLoadout,
  type MeleeWeaponProfile,
  type QuiverProfile,
  type ShieldProfile,
} from '../../contracts/src/index.js';
import measurements from './equipmentMeasurements.json';
import frankishMeasurements from './frankishEquipmentMeasurements.json';

export const NORSE_BELT_KNIFE_PROFILE_ID = 'norse-belt-knife-v1';

const PROVISIONAL_EQUIPMENT_CATALOG: EquipmentCatalog = {
  weapons: [
    {
      profileId: 'norse-spear',
      label: 'Norse spear',
      kind: 'spear',
      ...measurements.spear,
      massKilograms: 1.25,
      hands: 1,
    },
    {
      profileId: 'norse-sword',
      label: 'Norse sword',
      kind: 'sword',
      ...measurements.sword,
      massKilograms: 1.1,
      hands: 1,
    },
    {
      profileId: NORSE_BELT_KNIFE_PROFILE_ID,
      label: 'Norse belt knife',
      kind: 'dagger',
      ...measurements.dagger,
      massKilograms: 0.31,
      hands: 1,
    },
    {
      profileId: 'norse-axe',
      label: 'Norse one-handed axe',
      kind: 'axe',
      ...measurements.axe,
      massKilograms: 0.65,
      hands: 1,
    },
    {
      profileId: 'frankish-spear-v1',
      label: 'Frankish spear',
      kind: 'spear',
      ...frankishMeasurements.spear,
      hands: 1,
    },
    {
      profileId: 'frankish-sword-v1',
      label: 'Carolingian sword',
      kind: 'sword',
      ...frankishMeasurements.sword,
      hands: 1,
    },
  ],
  shields: [
    {
      profileId: 'norse-round-shield',
      label: 'Norse round shield',
      kind: 'round-shield',
      ...measurements.roundShield,
      massKilograms: 3.1,
      grip: 'center-grip',
    },
    {
      profileId: 'frankish-round-shield-v1',
      label: 'Frankish round shield',
      kind: 'round-shield',
      ...frankishMeasurements.roundShield,
      grip: 'center-grip',
    },
  ],
  bows: [
    {
      profileId: 'norse-yew-bow',
      label: 'Norse yew self bow',
      kind: 'self-bow',
      ...measurements.selfBow,
      massKilograms: 0.85,
      hands: 2,
      drawForceNewtons: 441,
      drawLengthMeters: 0.71,
    },
    {
      profileId: 'frankish-yew-bow-v1',
      label: 'Carolingian yew self bow',
      kind: 'self-bow',
      ...measurements.selfBow,
      massKilograms: 0.85,
      hands: 2,
      drawForceNewtons: 441,
      drawLengthMeters: 0.71,
    },
  ],
  arrows: [
    {
      profileId: 'norse-iron-arrow',
      label: 'Iron-point arrow',
      kind: 'iron-point',
      ...measurements.arrow,
      massKilograms: 0.04,
    },
  ],
  quivers: [
    {
      profileId: 'norse-quiver',
      label: 'Leather quiver',
      emptyMassKilograms: 0.45,
      capacity: 24,
    },
    {
      profileId: 'frankish-quiver-v1',
      label: 'Frankish leather quiver',
      emptyMassKilograms: 0.45,
      capacity: 12,
    },
  ],
};

function invalidCatalog(...details: string[]): never {
  throw new ContractError('invalid-payload', details);
}

/**
 * Applies domain rules that JSON Schema cannot express and returns a detached,
 * deeply frozen catalog suitable for sharing across deterministic simulation code.
 */
export function validateEquipmentCatalog(input: unknown): EquipmentCatalog {
  const catalog = structuredClone(parseEquipmentCatalog(input));
  const profileIds = new Set<string>();

  for (const weapon of catalog.weapons) {
    if (profileIds.has(weapon.profileId)) {
      invalidCatalog(`Duplicate equipment profileId ${JSON.stringify(weapon.profileId)}.`);
    }
    profileIds.add(weapon.profileId);
    if (weapon.reachMeters > weapon.lengthMeters) {
      invalidCatalog(`Weapon ${weapon.profileId} reach cannot exceed its total length.`);
    }
    if (weapon.headLengthMeters > weapon.lengthMeters) {
      invalidCatalog(`Weapon ${weapon.profileId} head cannot exceed its total length.`);
    }
  }

  for (const shield of catalog.shields) {
    if (profileIds.has(shield.profileId)) {
      invalidCatalog(`Duplicate equipment profileId ${JSON.stringify(shield.profileId)}.`);
    }
    profileIds.add(shield.profileId);
    if (shield.boardThicknessMeters >= shield.diameterMeters) {
      invalidCatalog(`Shield ${shield.profileId} thickness must be less than its diameter.`);
    }
  }
  for (const bow of catalog.bows ?? []) {
    if (bow.drawLengthMeters >= bow.lengthMeters)
      invalidCatalog(`Bow ${bow.profileId} draw length must be less than its total length.`);
  }
  for (const profiles of [catalog.bows, catalog.arrows, catalog.quivers]) {
    if (!profiles) continue;
    for (const profile of profiles) {
      if (profileIds.has(profile.profileId))
        invalidCatalog(`Duplicate equipment profileId ${JSON.stringify(profile.profileId)}.`);
      profileIds.add(profile.profileId);
      Object.freeze(profile);
    }
    Object.freeze(profiles);
  }

  for (const weapon of catalog.weapons) Object.freeze(weapon);
  for (const shield of catalog.shields) Object.freeze(shield);
  Object.freeze(catalog.weapons);
  Object.freeze(catalog.shields);
  return Object.freeze(catalog);
}

/**
 * S11 historical baseline. Artifact dimensions inform the weapon heads/blade and
 * shield board; complete haft, load and handling values remain provisional.
 * Sources: Met 678682 and 24832; Oslo Vikingr guide p.16; Swedish History Museum
 * Sollerön sword; Met 810911; Warming (2023), doi:10.1080/17416124.2023.2187199.
 */
export const EQUIPMENT_CATALOG = validateEquipmentCatalog(PROVISIONAL_EQUIPMENT_CATALOG);

const weaponsById = new Map(
  EQUIPMENT_CATALOG.weapons.map((profile) => [profile.profileId, profile] as const),
);
const shieldsById = new Map(
  EQUIPMENT_CATALOG.shields.map((profile) => [profile.profileId, profile] as const),
);
const bowsById = new Map(
  EQUIPMENT_CATALOG.bows?.map((profile) => [profile.profileId, profile] as const),
);
const arrowsById = new Map(
  EQUIPMENT_CATALOG.arrows?.map((profile) => [profile.profileId, profile] as const),
);
const quiversById = new Map(
  EQUIPMENT_CATALOG.quivers?.map((profile) => [profile.profileId, profile] as const),
);

export function getWeaponProfile(id: string): MeleeWeaponProfile | undefined {
  return weaponsById.get(id);
}

export function getShieldProfile(id: string): ShieldProfile | undefined {
  return shieldsById.get(id);
}

export function getBowProfile(id: string): BowProfile | undefined {
  return bowsById.get(id);
}

export function getArrowProfile(id: string): ArrowProfile | undefined {
  return arrowsById.get(id);
}

export function getQuiverProfile(id: string): QuiverProfile | undefined {
  return quiversById.get(id);
}

export interface ResolvedRangedEquipment {
  readonly bow: BowProfile;
  readonly arrow: ArrowProfile;
  readonly quiver: QuiverProfile;
}

export interface ResolvedEquipment {
  readonly weapon: MeleeWeaponProfile;
  readonly shield: ShieldProfile;
  readonly totalMassKilograms: number;
  readonly ranged?: ResolvedRangedEquipment;
}

export function resolveEquipment(
  loadout: EquipmentLoadout,
  ammunition?: AmmunitionState,
): ResolvedEquipment | undefined {
  const weapon = getWeaponProfile(loadout.weaponProfileId);
  const shield = getShieldProfile(loadout.shieldProfileId);
  if (weapon === undefined || shield === undefined) return undefined;
  const spare = loadout.spareMeleeWeaponProfileId
    ? getWeaponProfile(loadout.spareMeleeWeaponProfileId)
    : undefined;
  if (loadout.spareMeleeWeaponProfileId && (!spare || loadout.weaponMissing)) return undefined;
  const meleeMass =
    (loadout.weaponMissing ? 0 : weapon.massKilograms) +
    (loadout.shieldMissing ? 0 : shield.massKilograms) +
    (spare?.massKilograms ?? 0);
  if (!loadout.ranged) return { weapon, shield, totalMassKilograms: meleeMass };
  const bow = getBowProfile(loadout.ranged.bowProfileId);
  const arrow = getArrowProfile(loadout.ranged.arrowProfileId);
  const quiver = getQuiverProfile(loadout.ranged.quiverProfileId);
  if (!bow || !arrow || !quiver || arrow.lengthMeters < bow.drawLengthMeters) return undefined;
  const arrowsRemaining = ammunition?.arrowsRemaining ?? 0;
  if (
    !Number.isInteger(arrowsRemaining) ||
    arrowsRemaining < 0 ||
    arrowsRemaining > quiver.capacity
  )
    return undefined;
  return {
    weapon,
    shield,
    ranged: { bow, arrow, quiver },
    totalMassKilograms:
      meleeMass +
      bow.massKilograms +
      quiver.emptyMassKilograms +
      arrowsRemaining * arrow.massKilograms,
  };
}
