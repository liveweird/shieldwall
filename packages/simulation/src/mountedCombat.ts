import type { AnimalReplayState, PositionMeters } from '../../contracts/src/index.js';

export interface MountedHorseCombatant {
  /** S27 also carries authored trained dogs through this compatibility adapter. */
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
 * Optional animal-combat adapter. The horse-named fields remain stable for S25
 * callers while AnimalSystem retains separate condition authority for every species.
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
