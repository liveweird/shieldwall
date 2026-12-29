import type {
  AnimalReplayState,
  ArenaObstacle,
  GroundPointMeters,
} from '../../contracts/src/index.js';
import { animalProfile } from './animalProfiles.js';
import { TERRAIN_GATES_V10_RULESET_ID } from './rulesets.js';
import { distanceSquared, segmentsWithinDistance, type Segment } from './spatial.js';
import type { TerrainModel } from './terrain.js';
import { terrainGatesForRuleset } from './terrainBottlenecks.js';
import { TerrainNavigation } from './terrainNavigation.js';
import type { TerrainTraversalProfile } from './terrainProfiles.js';
import {
  gateContainsPoint,
  gateEntriesOnRoutes,
  routesTouchGates,
  type GateRouteEntry,
  type NarrowGate,
} from './traffic.js';

const ORIGIN_OFFSET = [{ x: 0, z: 0 }];
const ARRIVAL_DISTANCE_METERS = 0.12;
const STATIONARY_SPEED_METERS_PER_SECOND = 0.05;

export interface MountedPassageIntent {
  readonly factionId: string;
  readonly horse: AnimalReplayState;
  readonly commandId: string;
  readonly readyTick: number;
  readonly destinationMeters: GroundPointMeters;
  readonly profile: TerrainTraversalProfile;
}

interface MountedApproach {
  readonly intent: MountedPassageIntent;
  readonly route: readonly GroundPointMeters[];
  readonly entry?: GateRouteEntry;
}

interface MountedPassageClaim {
  readonly gate: NarrowGate;
  readonly winnerId: string;
  readonly winnerCommandId: string;
  readonly yieldingId: string;
  readonly radius: number;
  readonly separation: number;
  winnerEntered: boolean;
}

interface CachedPlan {
  readonly navigationKey: string;
  readonly wetness: number;
  readonly start: GroundPointMeters;
  readonly destination: GroundPointMeters;
  readonly route: readonly GroundPointMeters[];
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareApproaches(left: MountedApproach, right: MountedApproach): number {
  return (
    left.intent.readyTick - right.intent.readyTick ||
    compareIdentifiers(left.intent.horse.entityId, right.intent.horse.entityId)
  );
}

function sweepSegments(route: readonly GroundPointMeters[]): Segment[] {
  return route.slice(1).map((to, index) => ({ from: route[index], to }));
}

function routeNearPosition(
  route: readonly GroundPointMeters[],
  point: GroundPointMeters,
  radius: number,
): boolean {
  return sweepSegments(route).some((segment) =>
    segmentsWithinDistance(segment, { from: point, to: point }, radius),
  );
}

/** The two remaining paths are sets of sweeps here, independent of relative movement time. */
function pathsConflict(
  first: readonly GroundPointMeters[],
  second: readonly GroundPointMeters[],
  radius: number,
): boolean {
  return sweepSegments(first).some(({ from, to }) =>
    sweepSegments(second).some((other) => {
      if (
        segmentsWithinDistance(other, { from, to: from }, radius) ||
        segmentsWithinDistance(other, { from: to, to }, radius) ||
        segmentsWithinDistance({ from, to }, { from: other.from, to: other.from }, radius) ||
        segmentsWithinDistance({ from, to }, { from: other.to, to: other.to }, radius)
      )
        return true;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const ox = other.to.x - other.from.x;
      const oz = other.to.z - other.from.z;
      const denominator = dx * oz - dz * ox;
      if (Math.abs(denominator) < 1e-9) return false;
      const x = other.from.x - from.x;
      const z = other.from.z - from.z;
      const firstFraction = (x * oz - z * ox) / denominator;
      const secondFraction = (x * dz - z * dx) / denominator;
      return firstFraction >= 0 && firstFraction <= 1 && secondFraction >= 0 && secondFraction <= 1;
    }),
  );
}

/** Two independent mounted groups share one checked ford from physically clear waiting positions. */
export class MountedPassageTraffic {
  private readonly navigation = new Map<string, TerrainNavigation>();
  private readonly plans = new Map<string, CachedPlan>();
  private readonly claims = new Map<string, MountedPassageClaim>();
  private readonly waiting = new Set<string>();

  constructor(
    private readonly terrain: TerrainModel,
    private readonly obstacles: readonly ArenaObstacle[],
  ) {}

  isWaiting(horseId: string): boolean {
    return this.waiting.has(horseId);
  }

  update(
    intents: readonly MountedPassageIntent[],
    horses: readonly AnimalReplayState[],
    activeFootFactions: ReadonlySet<string>,
    wetness: number,
  ): ReadonlySet<string> {
    this.waiting.clear();
    const byId = new Map(horses.map((horse) => [horse.entityId, horse]));
    const approaches = intents.map((intent) => this.approach(intent, wetness));
    const approachById = new Map(approaches.map((item) => [item.intent.horse.entityId, item]));
    for (const [factionId, claim] of this.claims) {
      const winner = byId.get(claim.winnerId);
      const currentOrder = approachById.get(claim.winnerId);
      const inside = !!winner && gateContainsPoint(claim.gate, winner.positionMeters, claim.radius);
      claim.winnerEntered ||= inside;
      const keepsApproaching =
        currentOrder?.intent.commandId === claim.winnerCommandId &&
        routesTouchGates([currentOrder.route], [claim.gate], claim.radius);
      const yielding = approachById.get(claim.yieldingId);
      const waitingRoute =
        yielding && routesTouchGates([yielding.route], [claim.gate], claim.radius)
          ? yielding.route
          : [];
      const landingOccupied =
        winner &&
        (routeNearPosition(waitingRoute, winner.positionMeters, claim.separation) ||
          (claim.winnerEntered &&
            currentOrder &&
            pathsConflict(currentOrder.route, waitingRoute, claim.separation)));
      if (!inside && !keepsApproaching && !landingOccupied) {
        const replacement =
          !claim.winnerEntered &&
          currentOrder &&
          currentOrder.intent.commandId !== claim.winnerCommandId &&
          !activeFootFactions.has(factionId)
            ? this.reassignBankClaim(claim, currentOrder, yielding)
            : undefined;
        if (replacement) this.claims.set(factionId, replacement);
        else this.claims.delete(factionId);
      }
    }

    const ordered = approaches.sort(compareApproaches);
    for (const [index, first] of ordered.entries()) {
      if (
        !first.entry ||
        this.claims.has(first.intent.factionId) ||
        activeFootFactions.has(first.intent.factionId)
      )
        continue;
      for (const second of ordered.slice(index + 1)) {
        if (
          second.intent.factionId !== first.intent.factionId ||
          second.entry?.gate.key !== first.entry.gate.key ||
          second.entry.direction === first.entry.direction
        )
          continue;
        const claim = this.claim(first, second, first.entry.gate);
        if (!claim) continue;
        this.claims.set(first.intent.factionId, claim);
        break;
      }
    }

    for (const approach of approaches) {
      const { intent, route } = approach;
      const claim = this.claims.get(intent.factionId);
      if (
        claim &&
        intent.horse.entityId !== claim.winnerId &&
        !gateContainsPoint(claim.gate, intent.horse.positionMeters, claim.radius) &&
        routesTouchGates([route], [claim.gate], claim.radius)
      )
        this.waiting.add(intent.horse.entityId);
    }
    for (const horseId of this.plans.keys())
      if (!approachById.has(horseId)) this.plans.delete(horseId);
    return this.waiting;
  }

  private approach(intent: MountedPassageIntent, wetness: number): MountedApproach {
    const { destinationMeters, horse, profile } = intent;
    const start = horse.positionMeters;
    if (distanceSquared(start, destinationMeters) <= ARRIVAL_DISTANCE_METERS ** 2)
      return { intent, route: [] };

    const navigationKey = JSON.stringify(profile);
    let navigation = this.navigation.get(navigationKey);
    if (!navigation) {
      navigation = new TerrainNavigation(this.terrain, this.obstacles, profile);
      if (this.navigation.size >= 12) this.navigation.delete(this.navigation.keys().next().value!);
      this.navigation.set(navigationKey, navigation);
    }
    const knownWetness = navigation.setGroundWetness(wetness);
    const cached = this.plans.get(horse.entityId);
    const sameCapability = cached?.navigationKey === navigationKey;
    let route: readonly GroundPointMeters[];
    const actualRoute = horse.routeMeters ?? [];
    if (
      sameCapability &&
      horse.routeDestinationMeters &&
      distanceSquared(horse.routeDestinationMeters, destinationMeters) <= 1e-18 &&
      actualRoute.length > 0
    ) {
      route = [start, ...actualRoute];
    } else if (
      sameCapability &&
      cached.wetness === knownWetness &&
      distanceSquared(cached.start, start) <= 1e-18 &&
      distanceSquared(cached.destination, destinationMeters) <= 1e-18
    ) {
      route = cached.route;
    } else {
      const planned = navigation.route(start, destinationMeters, ORIGIN_OFFSET);
      route = planned ? [start, ...planned] : [];
    }
    this.plans.set(horse.entityId, {
      navigationKey,
      wetness: knownWetness,
      start,
      destination: destinationMeters,
      route,
    });
    const gates = terrainGatesForRuleset(this.terrain, profile, TERRAIN_GATES_V10_RULESET_ID);
    const entries = gateEntriesOnRoutes([route], gates, profile.radiusMeters);
    return { intent, route, ...(entries.length === 1 ? { entry: entries[0] } : {}) };
  }

  private reassignBankClaim(
    claim: MountedPassageClaim,
    replacement: MountedApproach,
    waiting: MountedApproach | undefined,
  ): MountedPassageClaim | undefined {
    if (
      replacement.entry?.gate.key !== claim.gate.key ||
      waiting?.entry?.gate.key !== claim.gate.key ||
      waiting.entry.direction === replacement.entry.direction
    )
      return undefined;
    if (compareApproaches(waiting, replacement) < 0) {
      const reprioritized = this.claim(waiting, replacement, claim.gate, claim.winnerId);
      if (reprioritized) return reprioritized;
    }
    // The new command can retain a physically clear approach if reversing it has no safe stage.
    return this.claim(replacement, waiting, claim.gate);
  }

  private claim(
    first: MountedApproach,
    second: MountedApproach,
    gate: NarrowGate,
    brakingHorseId?: string,
  ): MountedPassageClaim | undefined {
    const radius = Math.max(first.intent.profile.radiusMeters, second.intent.profile.radiusMeters);
    const firstInside = gateContainsPoint(gate, first.intent.horse.positionMeters, radius);
    const secondInside = gateContainsPoint(gate, second.intent.horse.positionMeters, radius);
    if (firstInside && secondInside) return undefined;
    const winner = secondInside ? second : first;
    const loser = secondInside ? first : second;
    const horse = loser.intent.horse;
    const waiting = horse.positionMeters;
    const speed = horse.speedMetersPerSecond;
    const moving = speed > STATIONARY_SPEED_METERS_PER_SECOND;
    const gait = animalProfile(horse.profileId).gait;
    // Allow a low-speed superseded approach to brake with extra room for sloped ground.
    const brakingRoom = moving ? speed ** 2 / gait.decelerationMetersPerSecondSquared : 0;
    const separation = first.intent.profile.radiusMeters + second.intent.profile.radiusMeters;
    if (
      (moving &&
        (brakingHorseId !== horse.entityId ||
          speed > gait.walkMetersPerSecond / 2 ||
          gateContainsPoint(gate, waiting, radius + brakingRoom))) ||
      routeNearPosition(winner.route, waiting, separation + brakingRoom) ||
      routeNearPosition(loser.route, winner.intent.destinationMeters, separation)
    )
      return undefined;
    return {
      gate,
      winnerId: winner.intent.horse.entityId,
      winnerCommandId: winner.intent.commandId,
      yieldingId: loser.intent.horse.entityId,
      radius,
      separation,
      winnerEntered: firstInside || secondInside,
    };
  }
}
