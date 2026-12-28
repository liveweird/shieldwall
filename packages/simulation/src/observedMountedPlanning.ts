import type {
  ArenaObstacle,
  FactionObservation,
  GroundPointMeters,
  LivingEntity,
  ObservedGroup,
} from '../../contracts/src/index.js';
import { mountedFordTraversalProfile } from './mountedFordTraversal.js';
import { mountedSlot, riderLoadKilograms } from './mounts.js';
import { TerrainModel } from './terrain.js';
import { TerrainNavigation } from './terrainNavigation.js';
import type { TerrainTraversalProfile } from './terrainProfiles.js';

export interface ObservedMountedPath {
  readonly start: GroundPointMeters;
  readonly waypoints: readonly GroundPointMeters[];
  readonly profile: TerrainTraversalProfile;
  readonly groundWetnessFraction: number;
}

export type ObservedMountedRoute =
  | { readonly kind: 'not-mounted' }
  | {
      readonly kind: 'unreachable';
      readonly reason: 'mixed-mounts' | 'unknown-condition' | 'no-route';
    }
  | { readonly kind: 'formation'; readonly paths: readonly ObservedMountedPath[] };

/**
 * Plan mounted movement entirely from a faction observation. Horse condition is owner-only and a
 * route is unavailable unless every moving rider has a currently visible owned horse contact.
 */
export function planObservedMountedRoute(
  observation: FactionObservation,
  group: ObservedGroup,
  members: readonly LivingEntity[],
  terrain: TerrainModel,
  obstacles: readonly ArenaObstacle[],
  destination: GroundPointMeters,
): ObservedMountedRoute {
  const memberIds = new Set(members.map(({ entityId }) => entityId));
  const mounts = group.memberIds
    .filter((id) => memberIds.has(id))
    .flatMap((id) =>
      (observation.mounts ?? []).filter(
        ({ phase, riderEntityId }) => phase === 'mounted' && riderEntityId === id,
      ),
    );
  if (!mounts.length) return { kind: 'not-mounted' };
  if (mounts.length !== members.length) return { kind: 'unreachable', reason: 'mixed-mounts' };

  const center = {
    x: members.reduce((sum, member) => sum + member.positionMeters.x, 0) / members.length,
    z: members.reduce((sum, member) => sum + member.positionMeters.z, 0) / members.length,
  };
  const facing = Math.atan2(destination.x - center.x, destination.z - center.z);
  const files = Math.min(
    mounts.length,
    group.formation?.filesPerRank ?? Math.ceil(Math.sqrt(mounts.length)),
  );
  const paths: ObservedMountedPath[] = [];
  for (const [index, { horseEntityId, riderEntityId }] of mounts.entries()) {
    const horse = observation.animalContacts?.find(
      ({ entityId, visibility }) => entityId === horseEntityId && visibility === 'visible',
    );
    const rider = members.find(({ entityId }) => entityId === riderEntityId);
    if (!horse?.ownHorseCondition || !rider)
      return { kind: 'unreachable', reason: 'unknown-condition' };

    const profile = mountedFordTraversalProfile(
      horse.profileId,
      riderLoadKilograms(rider),
      horse.ownHorseCondition.injuryFraction,
    );
    const navigation = new TerrainNavigation(terrain, obstacles, profile);
    const groundWetnessFraction = navigation.setGroundWetness(
      observation.environment?.groundWetnessFraction ?? 0,
    );
    const start = { x: horse.positionMeters.x, z: horse.positionMeters.z };
    const slot = mountedSlot(destination, facing, index, files, false);
    const waypoints = navigation.route(start, slot, [{ x: 0, z: 0 }]);
    if (!waypoints) return { kind: 'unreachable', reason: 'no-route' };
    paths.push({ start, waypoints, profile, groundWetnessFraction });
  }
  return { kind: 'formation', paths };
}
