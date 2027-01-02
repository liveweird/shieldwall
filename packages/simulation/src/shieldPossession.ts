import type {
  EquipmentLoadout,
  GroundShield,
  Identifier,
  LivingEntity,
  PositionMeters,
  Tick,
} from '../../contracts/src/index.js';
import { MINIMUM_SHIELD_CONTROL } from './activeDefense.js';
import { characterReadiness } from './characterCondition.js';
import { shieldIsStowed } from './meleeGeometry.js';

export function shieldPickupLoadout(
  entity: LivingEntity,
  shield: Pick<GroundShield, 'shieldProfileId'>,
): EquipmentLoadout | undefined {
  if (
    !entity.equipment?.shieldMissing ||
    !entity.condition ||
    shieldIsStowed(entity) ||
    (entity.meleeState !== undefined && entity.meleeState.phase !== 'ready')
  )
    return undefined;
  const loadout = { ...entity.equipment, shieldProfileId: shield.shieldProfileId };
  delete loadout.shieldMissing;
  return characterReadiness(loadout, entity.condition, entity.ammunition).shieldControl >=
    MINIMUM_SHIELD_CONTROL
    ? loadout
    : undefined;
}

export class ShieldPossession {
  private readonly held = new Map<Identifier, Identifier>();
  private readonly ground = new Map<Identifier, GroundShield>();

  constructor(entities: readonly LivingEntity[]) {
    const equipmentBearers = entities
      .filter(({ equipment }) => equipment !== undefined)
      .sort((left, right) =>
        left.entityId < right.entityId ? -1 : left.entityId > right.entityId ? 1 : 0,
      );
    for (const [index, { entityId, equipment }] of equipmentBearers.entries()) {
      if (!equipment?.shieldMissing) this.held.set(entityId, `battlefield-shield-${index + 1}`);
    }
  }

  dropped(): readonly GroundShield[] {
    return [...this.ground.values()];
  }

  onGround(shieldId: Identifier): GroundShield | undefined {
    return this.ground.get(shieldId);
  }

  canCollect(entity: LivingEntity, shield: GroundShield): boolean {
    return !this.held.has(entity.entityId) && shieldPickupLoadout(entity, shield) !== undefined;
  }

  collect(entity: LivingEntity, shieldId: Identifier): boolean {
    const shield = this.onGround(shieldId);
    if (!shield || this.held.has(entity.entityId)) return false;
    const loadout = shieldPickupLoadout(entity, shield);
    if (!loadout) return false;
    this.ground.delete(shieldId);
    this.held.set(entity.entityId, shieldId);
    entity.equipment = loadout;
    return true;
  }

  release(entity: LivingEntity, positionMeters: PositionMeters, tick: Tick): boolean {
    const shieldId = this.held.get(entity.entityId);
    const equipment = entity.equipment;
    if (shieldId === undefined || !equipment || equipment.shieldMissing) return false;
    this.held.delete(entity.entityId);
    this.ground.set(shieldId, {
      shieldId,
      shieldProfileId: equipment.shieldProfileId,
      positionMeters,
      droppedTick: tick,
    });
    entity.equipment = { ...equipment, shieldMissing: true };
    return true;
  }
}
