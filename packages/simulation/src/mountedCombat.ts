import type { AnimalReplayState, PositionMeters } from '../../contracts/src/index.js';

export interface MountedHorseCombatant {
  readonly state: AnimalReplayState;
  readonly factionId?: string;
  readonly riderEntityId?: string;
  /** Tick-start pose used for relative projectile sweeps. */
  readonly startPositionMeters?: PositionMeters;
}

export interface HorseCombatHit {
  readonly sourceKind: 'melee' | 'arrow';
  readonly sourceId: string;
  readonly attackerId: string;
  readonly horseEntityId: string;
  readonly severity: number;
  readonly contactPositionMeters: PositionMeters;
}

/**
 * Optional S25 adapter. Keeping this outside the core combat stores preserves
 * the separate condition authority owned by AnimalSystem.
 */
export interface MountedCombatContext {
  readonly horses: readonly MountedHorseCombatant[];
  readonly canSeeHorse?: (attackerId: string, horseEntityId: string) => boolean;
  readonly onHorseHit: (hit: HorseCombatHit) => void;
}

export function horseForRider(
  context: MountedCombatContext | undefined,
  riderEntityId: string,
): MountedHorseCombatant | undefined {
  return context?.horses.find((horse) => horse.riderEntityId === riderEntityId);
}
