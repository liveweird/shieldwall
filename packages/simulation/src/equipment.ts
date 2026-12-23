import {
  ContractError,
  parseEquipmentCatalog,
  type EquipmentCatalog,
  type EquipmentLoadout,
  type MeleeWeaponProfile,
  type ShieldProfile,
} from '../../contracts/src/index.js';

const PROVISIONAL_EQUIPMENT_CATALOG: EquipmentCatalog = {
  weapons: [
    {
      profileId: 'norse-spear',
      label: 'Norse spear',
      kind: 'spear',
      lengthMeters: 2.2,
      massKilograms: 1.25,
      reachMeters: 1.65,
      headLengthMeters: 0.335,
      hands: 1,
    },
    {
      profileId: 'norse-sword',
      label: 'Norse sword',
      kind: 'sword',
      lengthMeters: 0.96,
      massKilograms: 1.1,
      reachMeters: 0.81,
      headLengthMeters: 0.81,
      hands: 1,
    },
    {
      profileId: 'norse-axe',
      label: 'Norse one-handed axe',
      kind: 'axe',
      lengthMeters: 0.75,
      massKilograms: 0.65,
      reachMeters: 0.72,
      headLengthMeters: 0.127,
      hands: 1,
    },
  ],
  shields: [
    {
      profileId: 'norse-round-shield',
      label: 'Norse round shield',
      kind: 'round-shield',
      diameterMeters: 0.9,
      massKilograms: 3.1,
      boardThicknessMeters: 0.0085,
      grip: 'center-grip',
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

export function getWeaponProfile(id: string): MeleeWeaponProfile | undefined {
  return weaponsById.get(id);
}

export function getShieldProfile(id: string): ShieldProfile | undefined {
  return shieldsById.get(id);
}

export interface ResolvedEquipment {
  readonly weapon: MeleeWeaponProfile;
  readonly shield: ShieldProfile;
  readonly totalMassKilograms: number;
}

export function resolveEquipment(loadout: EquipmentLoadout): ResolvedEquipment | undefined {
  const weapon = getWeaponProfile(loadout.weaponProfileId);
  const shield = getShieldProfile(loadout.shieldProfileId);
  if (weapon === undefined || shield === undefined) return undefined;
  return {
    weapon,
    shield,
    totalMassKilograms: weapon.massKilograms + shield.massKilograms,
  };
}
