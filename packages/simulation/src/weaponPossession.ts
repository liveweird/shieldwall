import type {
  EquipmentLoadout,
  FactionObservation,
  GroundWeapon,
  Identifier,
  LivingEntity,
  PositionMeters,
  Tick,
} from '../../contracts/src/index.js';
import { characterReadiness } from './characterCondition.js';
import { distanceSquared } from './spatial.js';
import { fallenBodyContact, firstBodyContact } from './meleeGeometry.js';
import { createBattleVisibilityGeometry } from './perception.js';
import type { TerrainModel } from './terrain.js';

type HeldWeapon = Pick<GroundWeapon, 'weaponId' | 'weaponProfileId' | 'condition'>;

const MINIMUM_WEAPON_GRIP = 0.41;

function rightArmBurden(entity: LivingEntity): number {
  return (entity.condition?.wounds ?? []).reduce(
    (burden, wound) => burden + (wound.region === 'right-arm' ? wound.severity : 0),
    0,
  );
}

const WEAPON_PICKUP_REACH_METERS = 1.15;
const WEAPON_PICKUP_HEIGHT_DIFFERENCE_METERS = 0.4;

export function weaponPickupPositionUnavailable(
  entity: Pick<LivingEntity, 'positionMeters'>,
  weapon: Pick<GroundWeapon, 'positionMeters'>,
): 'height' | 'distance' | undefined {
  if (
    Math.abs(entity.positionMeters.y - weapon.positionMeters.y) >
    WEAPON_PICKUP_HEIGHT_DIFFERENCE_METERS
  )
    return 'height';
  if (
    distanceSquared(entity.positionMeters, weapon.positionMeters) >
    WEAPON_PICKUP_REACH_METERS ** 2
  )
    return 'distance';
}

export function weaponPickupHandPath(
  entity: Pick<LivingEntity, 'positionMeters'>,
  weapon: Pick<GroundWeapon, 'positionMeters'>,
) {
  return {
    from: { ...entity.positionMeters, y: entity.positionMeters.y + 0.96 },
    to: { ...weapon.positionMeters, y: weapon.positionMeters.y + 0.18 },
  };
}

/** An estimate may only reject using current faction knowledge. */
export function observedWeaponPickupIsBlocked(
  observation: FactionObservation,
  entity: LivingEntity,
  weapon: Pick<GroundWeapon, 'positionMeters'>,
  terrain?: TerrainModel,
): boolean {
  const reach = weaponPickupHandPath(entity, weapon);
  return (
    createBattleVisibilityGeometry(observation.obstacles ?? [], terrain).blocksVision(
      reach.from,
      reach.to,
    ) ||
    observation.ownEntities.some(
      (other) =>
        other.entityId !== entity.entityId &&
        Boolean(
          other.condition?.incapacitated
            ? fallenBodyContact(reach, other)
            : firstBodyContact(reach, other),
        ),
    ) ||
    observation.enemyContacts.some((contact) => {
      if (contact.visibility !== 'visible' || !contact.meleeState) return false;
      if (contact.meleeState.phase === 'incapacitated')
        return Boolean(fallenBodyContact(reach, contact));
      if (contact.facingRadians === undefined) return false;
      return Boolean(
        firstBodyContact(reach, {
          positionMeters: contact.positionMeters,
          facingRadians: contact.facingRadians,
        }),
      );
    })
  );
}

export function weaponPickupLoadout(
  entity: LivingEntity,
  weapon: GroundWeapon,
): EquipmentLoadout | undefined {
  if (
    !entity.equipment?.weaponMissing ||
    !entity.condition ||
    (entity.weaponState !== undefined && entity.weaponState.mode !== 'melee')
  )
    return undefined;
  const loadout = { ...entity.equipment, weaponProfileId: weapon.weaponProfileId };
  delete loadout.weaponMissing;
  return characterReadiness(loadout, entity.condition, entity.ammunition).weaponControl >=
    MINIMUM_WEAPON_GRIP
    ? loadout
    : undefined;
}

/** Records one identifier per physical weapon through each possession change. */
export class WeaponPossession {
  private readonly held = new Map<Identifier, HeldWeapon>();
  private readonly spares = new Map<Identifier, HeldWeapon>();
  private readonly ground = new Map<Identifier, GroundWeapon>();
  private readonly rightArmBurden = new Map<Identifier, number>();

  constructor(entities: readonly LivingEntity[]) {
    let ordinal = 0;
    const makeWeapon = (weaponProfileId: Identifier): HeldWeapon => ({
      weaponId: `battlefield-weapon-${++ordinal}`,
      weaponProfileId,
      condition: 1,
    });
    const ordered = [...entities].sort((a, b) =>
      a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0,
    );
    for (const entity of ordered) {
      const { entityId, equipment } = entity;
      if (!equipment) continue;
      if (!equipment.weaponMissing) this.held.set(entityId, makeWeapon(equipment.weaponProfileId));
      if (equipment.spareMeleeWeaponProfileId)
        this.spares.set(entityId, makeWeapon(equipment.spareMeleeWeaponProfileId));
      this.rightArmBurden.set(entityId, rightArmBurden(entity));
    }
  }

  carries(entityId: Identifier): boolean {
    return this.held.has(entityId);
  }

  dropped(): readonly GroundWeapon[] {
    return [...this.ground.values()];
  }

  onGround(weaponId: Identifier): GroundWeapon | undefined {
    return this.ground.get(weaponId);
  }

  canCollect(entity: LivingEntity, weapon: GroundWeapon): boolean {
    return this.pickupLoadout(entity, weapon) !== undefined;
  }

  collect(entity: LivingEntity, weaponId: Identifier): boolean {
    const weapon = this.ground.get(weaponId);
    if (!weapon) return false;
    const loadout = this.pickupLoadout(entity, weapon);
    if (!loadout) return false;
    this.ground.delete(weaponId);
    const { weaponProfileId, condition } = weapon;
    this.held.set(entity.entityId, { weaponId, weaponProfileId, condition });
    this.rightArmBurden.set(entity.entityId, rightArmBurden(entity));
    entity.equipment = loadout;
    return true;
  }

  private pickupLoadout(entity: LivingEntity, weapon: GroundWeapon): EquipmentLoadout | undefined {
    return this.held.has(entity.entityId) ? undefined : weaponPickupLoadout(entity, weapon);
  }

  lostGrip(entity: LivingEntity): boolean {
    if (!entity.equipment || !entity.condition || !this.held.has(entity.entityId)) return false;
    const burden = rightArmBurden(entity);
    const previous = this.rightArmBurden.get(entity.entityId) ?? 0;
    this.rightArmBurden.set(entity.entityId, burden);
    return (
      burden > previous &&
      (entity.weaponState === undefined || entity.weaponState.mode === 'melee') &&
      characterReadiness(entity.equipment, entity.condition, entity.ammunition).weaponControl <
        MINIMUM_WEAPON_GRIP
    );
  }

  release(
    entity: LivingEntity,
    positionMeters: PositionMeters,
    tick: Tick,
  ): GroundWeapon | undefined {
    const weapon = this.held.get(entity.entityId);
    const loadout = entity.equipment;
    if (!weapon || !loadout) return undefined;
    const dropped = { ...weapon, positionMeters: { ...positionMeters }, droppedTick: tick };
    this.ground.set(weapon.weaponId, dropped);
    const spare = this.spares.get(entity.entityId);
    if (spare) {
      this.spares.delete(entity.entityId);
      this.held.set(entity.entityId, spare);
      entity.equipment = { ...loadout, weaponProfileId: spare.weaponProfileId };
      delete entity.equipment.spareMeleeWeaponProfileId;
    } else {
      this.held.delete(entity.entityId);
      entity.equipment = { ...loadout, weaponMissing: true };
    }
    return dropped;
  }
}
