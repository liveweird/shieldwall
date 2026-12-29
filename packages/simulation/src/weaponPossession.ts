import type {
  EquipmentLoadout,
  GroundWeapon,
  Identifier,
  LivingEntity,
  PositionMeters,
  Tick,
} from '../../contracts/src/index.js';
import { characterReadiness } from './characterCondition.js';

type HeldWeapon = Pick<GroundWeapon, 'weaponId' | 'weaponProfileId' | 'condition'>;

const MINIMUM_WEAPON_GRIP = 0.41;

function rightArmBurden(entity: LivingEntity): number {
  return (entity.condition?.wounds ?? []).reduce(
    (burden, wound) => burden + (wound.region === 'right-arm' ? wound.severity : 0),
    0,
  );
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
    if (
      !entity.equipment?.weaponMissing ||
      !entity.condition ||
      this.held.has(entity.entityId) ||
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
