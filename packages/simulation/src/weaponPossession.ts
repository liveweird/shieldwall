import type {
  GroundWeapon,
  Identifier,
  LivingEntity,
  PositionMeters,
  Tick,
} from '../../contracts/src/index.js';
import { characterReadiness } from './characterCondition.js';

type HeldWeapon = Pick<GroundWeapon, 'weaponId' | 'weaponProfileId' | 'condition'>;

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

  collect(entity: LivingEntity, weaponId: Identifier): boolean {
    const weapon = this.ground.get(weaponId);
    if (!weapon || !entity.equipment?.weaponMissing || this.held.has(entity.entityId)) return false;
    this.ground.delete(weaponId);
    const { weaponProfileId, condition } = weapon;
    this.held.set(entity.entityId, { weaponId, weaponProfileId, condition });
    this.rightArmBurden.set(entity.entityId, rightArmBurden(entity));
    entity.equipment = { ...entity.equipment, weaponProfileId };
    delete entity.equipment.weaponMissing;
    return true;
  }

  lostGrip(entity: LivingEntity): boolean {
    if (!entity.equipment || !entity.condition || !this.held.has(entity.entityId)) return false;
    const burden = rightArmBurden(entity);
    const previous = this.rightArmBurden.get(entity.entityId) ?? 0;
    this.rightArmBurden.set(entity.entityId, burden);
    return (
      burden > previous &&
      (entity.weaponState === undefined || entity.weaponState.mode === 'melee') &&
      characterReadiness(entity.equipment, entity.condition, entity.ammunition).weaponControl < 0.41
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
