import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
  Identifier,
  LivingEntity,
  PositionMeters,
  SurfaceAssignment,
  WalkablePlatform,
  WalkableStair,
  WalkableStructure,
} from '../../contracts/src/index.js';
import { bridgeLandingGate, BridgeGroundRouting, validateBridgeTerrain } from './bridgeRouting.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentEntersBounds,
  segmentsWithinDistance,
  STATIC_SAFETY_METERS,
} from './spatial.js';

import type { RampSolid } from './rampGeometry.js';
import type { TerrainModel } from './terrain.js';

const EPSILON = 1e-9;
const MAXIMUM_STAIR_GRADE = 0.75;
const MAXIMUM_TREAD_RISE_METERS = 0.3;
const IDENTIFIER = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export const GROUND_SUPPORT_ID = 'ground';
export const SUPPORTED_BODY_HEIGHT_METERS = 1.8;

export type WalkablePlatformInput = WalkablePlatform;
export type WalkableStairInput = WalkableStair;
export type WalkableStructureInput = WalkableStructure;

export interface SupportedPosition {
  readonly supportId: Identifier;
  readonly positionMeters: PositionMeters;
}

export interface SurfaceRouteStep extends SupportedPosition {
  readonly kind: 'approach' | 'transition' | 'traverse' | 'destination';
}

export interface WalkableConnection {
  readonly connectionId: Identifier;
  readonly fromSurfaceId: Identifier;
  readonly toSurfaceId: Identifier;
  readonly lowerLandingMeters: PositionMeters;
  readonly upperLandingMeters: PositionMeters;
  readonly widthMeters: number;
  readonly stepCount: number;
  readonly surfaceKind?: 'ramp';
  readonly axis: 'x' | 'z';
  readonly horizontalLengthMeters: number;
  readonly riseMeters: number;
}

function finite(value: number): boolean {
  return Number.isFinite(value);
}

function validBounds(bounds: ArenaBoundsMeters): boolean {
  return (
    finite(bounds.minX) &&
    finite(bounds.maxX) &&
    finite(bounds.minZ) &&
    finite(bounds.maxZ) &&
    bounds.minX < bounds.maxX &&
    bounds.minZ < bounds.maxZ
  );
}

function inside(bounds: ArenaBoundsMeters, point: GroundPointMeters, margin = 0): boolean {
  return (
    point.x >= bounds.minX + margin - EPSILON &&
    point.x <= bounds.maxX - margin + EPSILON &&
    point.z >= bounds.minZ + margin - EPSILON &&
    point.z <= bounds.maxZ - margin + EPSILON
  );
}

function freezePosition(position: PositionMeters): PositionMeters {
  return Object.freeze({ ...position });
}

function freezeBounds(bounds: ArenaBoundsMeters): ArenaBoundsMeters {
  return Object.freeze({ ...bounds });
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Validate complete, unique tick-zero support ownership and canonical feet elevation. */
export function validateSurfaceAssignments(
  value: {
    readonly entities: readonly LivingEntity[];
    readonly surfaceAssignments?: readonly SurfaceAssignment[];
  },
  geometry: WalkableStructureGeometry,
): Map<Identifier, SurfaceAssignment> {
  const assignments = value.surfaceAssignments ?? [];
  if (assignments.length !== value.entities.length)
    throw new RangeError('Every entity requires exactly one surface assignment.');
  const entities = new Map(value.entities.map((entity) => [entity.entityId, entity]));
  const result = new Map<Identifier, SurfaceAssignment>();
  for (const assignment of assignments) {
    const entity = entities.get(assignment.entityId);
    if (!entity || result.has(assignment.entityId))
      throw new RangeError('Surface assignments must reference unique scenario entities.');
    const pose = geometry.supportPose(
      assignment.supportId,
      entity.positionMeters,
      CHARACTER_RADIUS_METERS,
    );
    if (!pose || Math.abs(pose.y - entity.positionMeters.y) > EPSILON)
      throw new RangeError('Surface assignments must match a supported entity footprint and pose.');
    result.set(assignment.entityId, Object.freeze({ ...assignment }));
  }
  return result;
}

/** Immutable authored support geometry shared by authority, route preview, sight, and rendering. */
export class WalkableStructureGeometry {
  readonly arena: ArenaBoundsMeters;
  readonly platforms: readonly WalkablePlatformInput[];
  readonly connections: readonly WalkableConnection[];
  readonly solids: readonly ArenaObstacle[];
  private readonly groundBlockers: readonly ArenaBoundsMeters[];
  private readonly bridgeGround?: BridgeGroundRouting;
  private readonly platformById: ReadonlyMap<Identifier, WalkablePlatformInput>;
  private readonly connectionById: ReadonlyMap<Identifier, WalkableConnection>;

  constructor(
    definition: WalkableStructureInput,
    arena: ArenaBoundsMeters,
    // The overlap v1 route uses inclusive bounds when validating its resting endpoints.
    private readonly allowGroundTangency = false,
    perimeterWalls: readonly ArenaObstacle[] = [],
    terrain?: TerrainModel,
    private readonly routeOrigins?: 'stair-landing',
  ) {
    this.allowGroundTangency ||= definition.stairs.some(
      ({ surfaceKind }) => surfaceKind === 'ramp',
    );
    if (!validBounds(arena)) throw new RangeError('Walkable structure arena bounds are invalid.');
    this.arena = freezeBounds(arena);
    if (definition.platforms.length !== 1 || definition.stairs.length !== (terrain ? 2 : 1))
      throw new RangeError(
        terrain
          ? 'A raised bridge requires one platform and two ramps.'
          : 'This layout requires one platform and one stair.',
      );
    if (
      terrain &&
      (definition.stairs.some(({ surfaceKind }) => surfaceKind !== 'ramp') ||
        perimeterWalls.length > 0)
    )
      throw new RangeError('A raised bridge requires two ramp connections and no perimeter walls.');

    const supportIds = new Set<Identifier>([GROUND_SUPPORT_ID]);
    this.platforms = Object.freeze(
      [...definition.platforms]
        .sort((left, right) => compareIdentifiers(left.surfaceId, right.surfaceId))
        .map((platform) => {
          if (!IDENTIFIER.test(platform.surfaceId) || supportIds.has(platform.surfaceId))
            throw new RangeError('Walkable platform surface IDs must be unique and non-reserved.');
          if (
            !validBounds(platform.boundsMeters) ||
            !inside(arena, {
              x: platform.boundsMeters.minX,
              z: platform.boundsMeters.minZ,
            }) ||
            !inside(arena, {
              x: platform.boundsMeters.maxX,
              z: platform.boundsMeters.maxZ,
            })
          )
            throw new RangeError('Walkable platforms must have finite bounds inside the arena.');
          if (
            !finite(platform.elevationMeters) ||
            !finite(platform.thicknessMeters) ||
            platform.elevationMeters <= 0 ||
            platform.thicknessMeters <= 0 ||
            platform.thicknessMeters > platform.elevationMeters
          )
            throw new RangeError('Walkable platform elevation and thickness are invalid.');
          supportIds.add(platform.surfaceId);
          return Object.freeze({ ...platform, boundsMeters: freezeBounds(platform.boundsMeters) });
        }),
    );
    this.platformById = new Map(this.platforms.map((platform) => [platform.surfaceId, platform]));

    const connectionIds = new Set<Identifier>();
    this.connections = Object.freeze(
      [...definition.stairs]
        .sort((left, right) => compareIdentifiers(left.connectionId, right.connectionId))
        .map((stair) => {
          if (
            !IDENTIFIER.test(stair.connectionId) ||
            supportIds.has(stair.connectionId) ||
            connectionIds.has(stair.connectionId)
          )
            throw new RangeError('Walkable stair connection IDs must be unique and non-reserved.');
          connectionIds.add(stair.connectionId);
          if (
            !supportIds.has(stair.fromSurfaceId) ||
            !supportIds.has(stair.toSurfaceId) ||
            stair.fromSurfaceId === stair.toSurfaceId
          )
            throw new RangeError('Walkable stairs must connect two known distinct surfaces.');
          if (stair.fromSurfaceId !== GROUND_SUPPORT_ID)
            throw new RangeError('The stair must start on ground.');
          const platformBounds = this.platformById.get(stair.toSurfaceId)!.boundsMeters;
          const lowerElevation = this.surfaceElevation(stair.fromSurfaceId);
          const upperElevation = this.surfaceElevation(stair.toSurfaceId);
          const lowerLandingMeters = { ...stair.lowerLandingMeters, y: lowerElevation };
          const upperLandingMeters = { ...stair.upperLandingMeters, y: upperElevation };
          if (
            ![stair.lowerLandingMeters, stair.upperLandingMeters].every(({ x, z }) =>
              [x, z].every(finite),
            ) ||
            upperElevation <= lowerElevation + EPSILON
          )
            throw new RangeError('Walkable stair landings must match increasing surface heights.');
          if (
            !this.authoredSurfaceContainsPoint(stair.fromSurfaceId, lowerLandingMeters) ||
            !this.authoredSurfaceContainsPoint(stair.toSurfaceId, upperLandingMeters)
          )
            throw new RangeError('Walkable stair landings must lie on their connected surfaces.');
          const dx = upperLandingMeters.x - lowerLandingMeters.x;
          const dz = upperLandingMeters.z - lowerLandingMeters.z;
          if (Math.abs(dx) <= EPSILON === Math.abs(dz) <= EPSILON)
            throw new RangeError('Walkable stairs must use a nonzero rectilinear run.');
          const ramp = stair.surfaceKind === 'ramp';
          const stepCount = stair.stepCount ?? 0;
          if (
            !finite(stair.widthMeters) ||
            stair.widthMeters <= 0 ||
            (ramp
              ? stair.stepCount !== undefined
              : !Number.isInteger(stepCount) || stepCount < 2 || stepCount > 16)
          )
            throw new RangeError('Walkable connection width and step count are invalid.');
          const axis = Math.abs(dx) > EPSILON ? 'x' : 'z';
          const horizontalLengthMeters = Math.abs(axis === 'x' ? dx : dz);
          const lateral = axis === 'x' ? lowerLandingMeters.z : lowerLandingMeters.x;
          const deckEdge =
            axis === 'x'
              ? dx > 0
                ? platformBounds.minX
                : platformBounds.maxX
              : dz > 0
                ? platformBounds.minZ
                : platformBounds.maxZ;
          const lateralMin = axis === 'x' ? platformBounds.minZ : platformBounds.minX;
          const lateralMax = axis === 'x' ? platformBounds.maxZ : platformBounds.maxX;
          if (
            Math.abs(upperLandingMeters[axis] - deckEdge) > EPSILON ||
            lateral - stair.widthMeters / 2 < lateralMin - EPSILON ||
            lateral + stair.widthMeters / 2 > lateralMax + EPSILON
          )
            throw new RangeError('Walkable stairs must meet the exterior deck edge at full width.');
          const riseMeters = upperElevation - lowerElevation;
          if (
            riseMeters > horizontalLengthMeters * MAXIMUM_STAIR_GRADE + EPSILON ||
            (!ramp && riseMeters > stepCount * MAXIMUM_TREAD_RISE_METERS + EPSILON)
          )
            throw new RangeError('Walkable stair grade or tread rise is too large.');
          const footprint: ArenaBoundsMeters =
            axis === 'x'
              ? {
                  minX: Math.min(lowerLandingMeters.x, upperLandingMeters.x),
                  maxX: Math.max(lowerLandingMeters.x, upperLandingMeters.x),
                  minZ: lateral - stair.widthMeters / 2,
                  maxZ: lateral + stair.widthMeters / 2,
                }
              : {
                  minX: lateral - stair.widthMeters / 2,
                  maxX: lateral + stair.widthMeters / 2,
                  minZ: Math.min(lowerLandingMeters.z, upperLandingMeters.z),
                  maxZ: Math.max(lowerLandingMeters.z, upperLandingMeters.z),
                };
          if (
            !inside(arena, { x: footprint.minX, z: footprint.minZ }) ||
            !inside(arena, { x: footprint.maxX, z: footprint.maxZ })
          )
            throw new RangeError('Walkable stair footprints must remain inside the arena.');
          return Object.freeze({
            ...stair,
            stepCount,
            lowerLandingMeters: freezePosition(lowerLandingMeters),
            upperLandingMeters: freezePosition(upperLandingMeters),
            axis,
            horizontalLengthMeters,
            riseMeters,
          });
        }),
    );
    this.connectionById = new Map(
      this.connections.map((connection) => [connection.connectionId, connection]),
    );
    for (const wall of perimeterWalls) {
      const wallBounds = wall.boundsMeters;
      if (
        (wall.baseElevationMeters ?? 0) !== 0 ||
        this.platforms.some(
          ({ boundsMeters: deck }) =>
            wallBounds.minX < deck.maxX &&
            wallBounds.maxX > deck.minX &&
            wallBounds.minZ < deck.maxZ &&
            wallBounds.maxZ > deck.minZ,
        ) ||
        this.connections.some(({ lowerLandingMeters, upperLandingMeters, widthMeters }) =>
          segmentEntersBounds(
            { from: lowerLandingMeters, to: upperLandingMeters },
            {
              minX: wallBounds.minX - widthMeters / 2,
              maxX: wallBounds.maxX + widthMeters / 2,
              minZ: wallBounds.minZ - widthMeters / 2,
              maxZ: wallBounds.maxZ + widthMeters / 2,
            },
          ),
        )
      )
        throw new RangeError(
          'Tower walls must be grounded around the platform and clear of the stair.',
        );
    }
    this.groundBlockers = Object.freeze([
      ...perimeterWalls.map((wall) => freezeBounds(wall.boundsMeters)),
      ...this.connections.map((connection) => {
        const lower = connection.lowerLandingMeters;
        const upper = connection.upperLandingMeters;
        const firstRaisedProgress =
          connection.surfaceKind === 'ramp' ? 0 : 1 / connection.stepCount;
        const firstRaised = {
          x: lower.x + (upper.x - lower.x) * firstRaisedProgress,
          z: lower.z + (upper.z - lower.z) * firstRaisedProgress,
        };
        return freezeBounds(
          connection.axis === 'x'
            ? {
                minX: Math.min(firstRaised.x, upper.x),
                maxX: Math.max(firstRaised.x, upper.x),
                minZ: lower.z - connection.widthMeters / 2,
                maxZ: lower.z + connection.widthMeters / 2,
              }
            : {
                minX: lower.x - connection.widthMeters / 2,
                maxX: lower.x + connection.widthMeters / 2,
                minZ: Math.min(firstRaised.z, upper.z),
                maxZ: Math.max(firstRaised.z, upper.z),
              },
        );
      }),
    ]);
    if (terrain) {
      const [left, right] = this.connections;
      const direction = ({ axis, lowerLandingMeters, upperLandingMeters }: WalkableConnection) =>
        Math.sign(upperLandingMeters[axis] - lowerLandingMeters[axis]);
      if (left.axis !== right.axis || direction(left) === direction(right))
        throw new RangeError('Raised bridge ramps must meet opposite deck edges.');
      const [{ boundsMeters, elevationMeters, thicknessMeters }] = this.platforms;
      validateBridgeTerrain(
        terrain,
        arena,
        {
          boundsMeters,
          elevationMeters,
          undersideMeters: elevationMeters - thicknessMeters - SUPPORTED_BODY_HEIGHT_METERS,
        },
        this.connections,
        this.groundBlockers,
      );
      this.bridgeGround = new BridgeGroundRouting(
        terrain,
        this.connections.map((connection, index) => this.rampSolid(connection, index)),
        this.connections,
      );
      for (const connection of this.connections) {
        const deckGate = bridgeLandingGate(
          connection,
          connection.upperLandingMeters,
          CHARACTER_RADIUS_METERS,
          'deck',
        )!;
        if (!this.supportPose(connection.toSurfaceId, deckGate, CHARACTER_RADIUS_METERS))
          throw new RangeError('Raised bridge ramps require deck staging clearance.');
      }
    }
    for (const connection of this.connections) {
      const lower = this.supportPose(
        connection.connectionId,
        connection.lowerLandingMeters,
        CHARACTER_RADIUS_METERS,
      );
      const upper = this.supportPose(
        connection.connectionId,
        connection.upperLandingMeters,
        CHARACTER_RADIUS_METERS,
      );
      const groundLanding =
        connection.fromSurfaceId === GROUND_SUPPORT_ID
          ? this.supportPose(
              GROUND_SUPPORT_ID,
              this.rampToeGate(connection.lowerLandingMeters, CHARACTER_RADIUS_METERS) ??
                connection.lowerLandingMeters,
              CHARACTER_RADIUS_METERS,
            )
          : undefined;
      if (!lower || !upper || (connection.fromSurfaceId === GROUND_SUPPORT_ID && !groundLanding))
        throw new RangeError('Walkable stair landings must have body clearance.');
    }
    this.solids = Object.freeze([
      ...this.platforms.map((platform, index) =>
        Object.freeze({
          obstacleId: `solid-p${index}`,
          boundsMeters: platform.boundsMeters,
          baseElevationMeters: platform.elevationMeters - platform.thicknessMeters,
          heightMeters: platform.thicknessMeters,
        }),
      ),
      ...this.connections.flatMap((connection, index) =>
        connection.surfaceKind === 'ramp'
          ? [this.rampSolid(connection, index)]
          : this.stairSolids(connection, index),
      ),
    ]);
  }

  supportIds(): readonly Identifier[] {
    return Object.freeze([
      GROUND_SUPPORT_ID,
      ...this.platforms.map(({ surfaceId }) => surfaceId),
      ...this.connections.map(({ connectionId }) => connectionId),
    ]);
  }

  connection(connectionId: Identifier): WalkableConnection | undefined {
    return this.connectionById.get(connectionId);
  }

  supportPose(
    supportId: Identifier,
    point: GroundPointMeters,
    radiusMeters = 0,
  ): PositionMeters | undefined {
    if (!finite(point.x) || !finite(point.z) || !finite(radiusMeters) || radiusMeters < 0)
      return undefined;
    if (supportId === GROUND_SUPPORT_ID) {
      const bridgeResting = this.bridgeGround !== undefined && radiusMeters > 0;
      const clearance = radiusMeters + (bridgeResting ? STATIC_SAFETY_METERS : 0);
      if (
        !inside(this.arena, point, radiusMeters) ||
        this.groundBlockers.some((bounds) => {
          const footprint = {
            minX: bounds.minX - clearance,
            maxX: bounds.maxX + clearance,
            minZ: bounds.minZ - clearance,
            maxZ: bounds.maxZ + clearance,
          };
          return this.allowGroundTangency && !bridgeResting
            ? segmentEntersBounds({ from: point, to: point }, footprint)
            : inside(footprint, point);
        })
      )
        return undefined;
      const y = this.bridgeGround ? this.bridgeGround.elevation(point, radiusMeters) : 0;
      return y === undefined ? undefined : Object.freeze({ ...point, y });
    }
    const platform = this.platformById.get(supportId);
    if (platform)
      return inside(platform.boundsMeters, point, radiusMeters)
        ? Object.freeze({ ...point, y: platform.elevationMeters })
        : undefined;
    const stair = this.connectionById.get(supportId);
    if (!stair || radiusMeters > stair.widthMeters / 2 + EPSILON) return undefined;
    const lower = stair.lowerLandingMeters;
    const upper = stair.upperLandingMeters;
    const run = stair.axis === 'x' ? upper.x - lower.x : upper.z - lower.z;
    const along = stair.axis === 'x' ? point.x - lower.x : point.z - lower.z;
    const progress = along / run;
    const lateral = stair.axis === 'x' ? point.z - lower.z : point.x - lower.x;
    if (
      progress < -EPSILON ||
      progress > 1 + EPSILON ||
      Math.abs(lateral) + radiusMeters > stair.widthMeters / 2 + EPSILON
    )
      return undefined;
    const boundedProgress = Math.max(0, Math.min(1, progress));
    return Object.freeze({
      ...point,
      y: lower.y + stair.riseMeters * boundedProgress,
    });
  }

  supportContainsFootprint(
    supportId: Identifier,
    point: GroundPointMeters,
    radiusMeters: number,
  ): boolean {
    return this.supportPose(supportId, point, radiusMeters) !== undefined;
  }

  limitBridgeGroundStep(
    from: PositionMeters,
    destination: PositionMeters,
    allowanceMeters: number,
  ): PositionMeters | undefined {
    return this.bridgeGround?.limitStep(from, destination, allowanceMeters);
  }

  supportsTransition(from: SupportedPosition, to: SupportedPosition): boolean {
    if (!this.bridgeGround) return true;
    const departing = this.connectionById.get(from.supportId);
    const arriving = this.connectionById.get(to.supportId);
    const endpoint = departing
      ? this.endpointForSurface(departing, to.supportId)
      : arriving
        ? this.endpointForSurface(arriving, from.supportId)
        : undefined;
    return (
      endpoint !== undefined &&
      Math.hypot(
        endpoint.x - from.positionMeters.x,
        endpoint.y - from.positionMeters.y,
        endpoint.z - from.positionMeters.z,
      ) <= EPSILON
    );
  }

  route(
    from: SupportedPosition,
    destination: SupportedPosition,
    radiusMeters = 0,
  ): readonly SurfaceRouteStep[] | undefined {
    const fromLanding =
      this.matchesSupport(from, 0) &&
      (from.supportId === GROUND_SUPPORT_ID
        ? this.rampToeGate(from.positionMeters, radiusMeters) !== undefined
        : this.bridgeDeckGate(from.supportId, from.positionMeters, radiusMeters) !== undefined ||
          this.stairDeckOriginGate(from.supportId, from.positionMeters, radiusMeters) !==
            undefined);
    if (
      (!this.matchesSupport(from, radiusMeters) && !fromLanding) ||
      !this.matchesSupport(destination, radiusMeters)
    )
      return undefined;
    if (from.supportId === destination.supportId)
      return from.supportId === GROUND_SUPPORT_ID
        ? this.groundRoute(from.positionMeters, destination.positionMeters, radiusMeters)
        : this.deckRoute(
            from.supportId,
            from.positionMeters,
            destination.positionMeters,
            radiusMeters,
          );

    const direct = this.connections.filter(
      ({ fromSurfaceId, toSurfaceId }) =>
        (fromSurfaceId === from.supportId && toSurfaceId === destination.supportId) ||
        (toSurfaceId === from.supportId && fromSurfaceId === destination.supportId),
    );
    if (direct.length && !this.bridgeGround)
      return this.surfaceToSurfaceRoute(from, destination, direct[0], radiusMeters);
    if (direct.length) {
      let chosen: readonly SurfaceRouteStep[] | undefined;
      let bestCost = Number.POSITIVE_INFINITY;
      for (const connection of direct) {
        const candidate = this.surfaceToSurfaceRoute(from, destination, connection, radiusMeters);
        if (!candidate) continue;
        const cost = this.bridgeRouteCost(from, candidate, radiusMeters);
        // Connections are sorted by ID. Keep the first candidate in a cost tie.
        if (cost < bestCost - EPSILON) {
          chosen = candidate;
          bestCost = cost;
        }
      }
      return chosen;
    }

    const fromConnection = this.connectionById.get(from.supportId);
    if (fromConnection) {
      const endpoint = this.endpointForSurface(fromConnection, destination.supportId);
      if (!endpoint) return undefined;
      const afterTransition =
        destination.supportId === GROUND_SUPPORT_ID
          ? this.groundRoute(endpoint, destination.positionMeters, radiusMeters)
          : this.deckRoute(
              destination.supportId,
              endpoint,
              destination.positionMeters,
              radiusMeters,
            );
      if (!afterTransition) return undefined;
      return Object.freeze([
        this.step(fromConnection.connectionId, endpoint, 'traverse'),
        this.step(destination.supportId, endpoint, 'transition'),
        ...afterTransition,
      ]);
    }
    const toConnection = this.connectionById.get(destination.supportId);
    if (toConnection) {
      const endpoint = this.endpointForSurface(toConnection, from.supportId);
      if (!endpoint) return undefined;
      const approach =
        from.supportId === GROUND_SUPPORT_ID
          ? this.groundRoute(from.positionMeters, endpoint, radiusMeters, 'approach', true)
          : this.deckRoute(
              from.supportId,
              from.positionMeters,
              endpoint,
              radiusMeters,
              'approach',
              true,
            );
      if (!approach) return undefined;
      return Object.freeze([
        ...approach,
        this.step(toConnection.connectionId, endpoint, 'transition'),
        this.step(toConnection.connectionId, destination.positionMeters, 'destination'),
      ]);
    }
    return undefined;
  }

  /** Route one formation anchor while preserving every member's offset on a resting surface. */
  restingTranslationRoute(
    supportId: Identifier,
    from: GroundPointMeters,
    destination: GroundPointMeters,
    offsets: readonly GroundPointMeters[],
    radiusMeters: number,
  ): readonly SurfaceRouteStep[] | undefined {
    if (
      this.connectionById.has(supportId) ||
      offsets.length === 0 ||
      !offsets.every((offset) =>
        [from, destination].every(
          (anchor) =>
            this.supportPose(
              supportId,
              { x: anchor.x + offset.x, z: anchor.z + offset.z },
              radiusMeters,
            ) !== undefined,
        ),
      )
    )
      return undefined;
    if (supportId !== GROUND_SUPPORT_ID)
      return Object.freeze([
        this.step(
          supportId,
          { ...destination, y: this.surfaceElevation(supportId) },
          'destination',
        ),
      ]);

    const allowed = {
      minX: this.arena.minX + radiusMeters - Math.min(...offsets.map(({ x }) => x)),
      maxX: this.arena.maxX - radiusMeters - Math.max(...offsets.map(({ x }) => x)),
      minZ: this.arena.minZ + radiusMeters - Math.min(...offsets.map(({ z }) => z)),
      maxZ: this.arena.maxZ - radiusMeters - Math.max(...offsets.map(({ z }) => z)),
    };
    const forbidden = offsets.flatMap(({ x, z }) =>
      this.groundBlockers.map((bounds) => ({
        minX: bounds.minX - radiusMeters - x,
        maxX: bounds.maxX + radiusMeters - x,
        minZ: bounds.minZ - radiusMeters - z,
        maxZ: bounds.maxZ + radiusMeters - z,
      })),
    );
    return this.groundRouteWithin(from, destination, allowed, forbidden, 'destination');
  }

  /** Path between resting poses around authored solids and known friendly body footprints. */
  restingPointRoute(
    supportId: Identifier,
    from: PositionMeters,
    destination: PositionMeters,
    radiusMeters: number,
    occupied: readonly GroundPointMeters[],
  ): readonly SurfaceRouteStep[] | undefined {
    if (
      !this.matchesSupport({ supportId, positionMeters: from }, radiusMeters) ||
      !this.matchesSupport({ supportId, positionMeters: destination }, radiusMeters) ||
      this.connectionById.has(supportId)
    )
      return undefined;
    const ground = supportId === GROUND_SUPPORT_ID;
    const bounds = ground ? this.arena : this.platformById.get(supportId)!.boundsMeters;
    const allowed = {
      minX: bounds.minX + radiusMeters,
      maxX: bounds.maxX - radiusMeters,
      minZ: bounds.minZ + radiusMeters,
      maxZ: bounds.maxZ - radiusMeters,
    };
    const forbidden = ground
      ? this.groundBlockers.map((obstacle) => ({
          minX: obstacle.minX - radiusMeters,
          maxX: obstacle.maxX + radiusMeters,
          minZ: obstacle.minZ - radiusMeters,
          maxZ: obstacle.maxZ + radiusMeters,
        }))
      : [];
    const separationMeters = radiusMeters * 2;
    const direct = { from, to: destination };
    if (
      !forbidden.some((obstacle) => segmentEntersBounds(direct, obstacle)) &&
      !occupied.some((point) =>
        segmentsWithinDistance(direct, { from: point, to: point }, separationMeters),
      )
    )
      return [this.step(supportId, destination, 'destination')];
    return this.groundRouteWithin(
      from,
      destination,
      allowed,
      forbidden,
      'destination',
      supportId,
      occupied,
      separationMeters,
    );
  }

  private surfaceElevation(surfaceId: Identifier): number {
    if (surfaceId === GROUND_SUPPORT_ID) return 0;
    return this.platformById.get(surfaceId)!.elevationMeters;
  }

  private authoredSurfaceContainsPoint(surfaceId: Identifier, point: PositionMeters): boolean {
    if (surfaceId === GROUND_SUPPORT_ID)
      return inside(this.arena, point) && Math.abs(point.y) <= EPSILON;
    const platform = this.platformById.get(surfaceId);
    return (
      platform !== undefined &&
      inside(platform.boundsMeters, point) &&
      Math.abs(platform.elevationMeters - point.y) <= EPSILON
    );
  }

  private matchesSupport(position: SupportedPosition, radiusMeters: number): boolean {
    const pose = this.supportPose(position.supportId, position.positionMeters, radiusMeters);
    return pose !== undefined && Math.abs(pose.y - position.positionMeters.y) <= EPSILON;
  }

  private endpointForSurface(
    connection: WalkableConnection,
    surfaceId: Identifier,
  ): PositionMeters | undefined {
    if (connection.fromSurfaceId === surfaceId) return connection.lowerLandingMeters;
    if (connection.toSurfaceId === surfaceId) return connection.upperLandingMeters;
    return undefined;
  }

  private surfaceToSurfaceRoute(
    from: SupportedPosition,
    destination: SupportedPosition,
    connection: WalkableConnection,
    radiusMeters: number,
  ): readonly SurfaceRouteStep[] | undefined {
    const ascending = connection.fromSurfaceId === from.supportId;
    const entry = ascending ? connection.lowerLandingMeters : connection.upperLandingMeters;
    const exit = ascending ? connection.upperLandingMeters : connection.lowerLandingMeters;
    const approach =
      from.supportId === GROUND_SUPPORT_ID
        ? this.groundRoute(from.positionMeters, entry, radiusMeters, 'approach', true)
        : this.deckRoute(
            from.supportId,
            from.positionMeters,
            entry,
            radiusMeters,
            'approach',
            true,
          );
    const departure =
      destination.supportId === GROUND_SUPPORT_ID
        ? this.groundRoute(exit, destination.positionMeters, radiusMeters)
        : this.deckRoute(destination.supportId, exit, destination.positionMeters, radiusMeters);
    if (!approach || !departure) return undefined;
    return Object.freeze([
      ...approach,
      this.step(connection.connectionId, entry, 'transition'),
      this.step(connection.connectionId, exit, 'traverse'),
      this.step(destination.supportId, exit, 'transition'),
      ...departure,
    ]);
  }

  /** The footprint-sized approach ends just outside the prism. The shared toe changes support. */
  private rampToeGate(point: PositionMeters, radius: number): PositionMeters | undefined {
    if (this.bridgeGround) return this.bridgeGround.toeGate(point, radius);
    if (radius === 0) return undefined;
    for (const connection of this.connections) {
      if (connection.surfaceKind !== 'ramp') continue;
      const { axis, lowerLandingMeters: lower, upperLandingMeters: upper } = connection;
      const lateral = axis === 'x' ? 'z' : 'x';
      const direction = Math.sign(upper[axis] - lower[axis]);
      const along = (point[axis] - lower[axis]) * direction;
      if (
        Math.abs(point.y - lower.y) <= EPSILON &&
        Math.abs(point[lateral] - lower[lateral]) <= EPSILON &&
        along >= -radius + EPSILON &&
        along <= EPSILON
      )
        return { ...lower, [axis]: lower[axis] - radius * direction };
    }
    return undefined;
  }

  private bridgeDeckGate(
    supportId: Identifier,
    point: PositionMeters,
    radiusMeters: number,
  ): PositionMeters | undefined {
    if (!this.bridgeGround) return undefined;
    for (const connection of this.connections) {
      if (connection.toSurfaceId !== supportId) continue;
      const gate = bridgeLandingGate(connection, point, radiusMeters, 'deck');
      if (gate) return gate;
    }
    return undefined;
  }

  /** A stair arrival can rest briefly on its centerline before fully clearing the deck edge. */
  private stairDeckOriginGate(
    supportId: Identifier,
    point: PositionMeters,
    radiusMeters: number,
  ): PositionMeters | undefined {
    if (this.routeOrigins !== 'stair-landing') return undefined;
    for (const connection of this.connections) {
      if (
        connection.surfaceKind === 'ramp' ||
        connection.toSurfaceId !== supportId ||
        radiusMeters > connection.widthMeters / 2
      )
        continue;
      if (Math.abs(point.y - connection.upperLandingMeters.y) > EPSILON) continue;
      const gate = bridgeLandingGate(connection, point, radiusMeters, 'deck');
      if (gate && this.supportPose(supportId, gate, radiusMeters)) return gate;
    }
    return undefined;
  }

  private deckRoute(
    supportId: Identifier,
    from: PositionMeters,
    destination: PositionMeters,
    radiusMeters: number,
    finalKind: SurfaceRouteStep['kind'] = 'destination',
    enteringRamp = false,
  ): readonly SurfaceRouteStep[] {
    const landingGate = (point: PositionMeters) => {
      if (this.bridgeGround) return this.bridgeDeckGate(supportId, point, radiusMeters);
      if (
        this.routeOrigins === 'stair-landing' &&
        !this.matchesSupport({ supportId, positionMeters: point }, radiusMeters)
      )
        return this.stairDeckOriginGate(supportId, point, radiusMeters);
    };
    const fromGate = landingGate(from);
    const toGate = enteringRamp ? landingGate(destination) : undefined;
    if (fromGate && toGate && fromGate.x === toGate.x && fromGate.z === toGate.z)
      return Object.freeze([this.step(supportId, destination, finalKind)]);
    const points = [fromGate, toGate, destination].filter(
      (point): point is PositionMeters => point !== undefined,
    );
    return Object.freeze(
      points.map((point, index) =>
        this.step(supportId, point, index === points.length - 1 ? finalKind : 'approach'),
      ),
    );
  }

  private bridgeRouteCost(
    from: SupportedPosition,
    route: readonly SurfaceRouteStep[],
    radiusMeters: number,
  ): number {
    return route.reduce((cost, step, index) => {
      const previous = route[index - 1] ?? from;
      const start = previous.positionMeters;
      const end = step.positionMeters;
      return (
        cost +
        (step.supportId === GROUND_SUPPORT_ID && previous.supportId === GROUND_SUPPORT_ID
          ? this.bridgeGround!.travelCost({ from: start, to: end }, radiusMeters)
          : Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z))
      );
    }, 0);
  }

  private groundRoute(
    from: PositionMeters,
    destination: PositionMeters,
    radiusMeters: number,
    finalKind: SurfaceRouteStep['kind'] = 'destination',
    allowRampToe = false,
  ): readonly SurfaceRouteStep[] | undefined {
    if (this.bridgeGround) {
      const points = this.bridgeGround.route(from, destination, radiusMeters, allowRampToe);
      return (
        points &&
        Object.freeze(
          points.map((point, index) =>
            this.step(
              GROUND_SUPPORT_ID,
              { ...point, y: this.bridgeGround!.terrain.sample(point)!.heightMeters },
              index === points.length - 1 ? finalKind : 'approach',
            ),
          ),
        )
      );
    }
    const allowed = {
      minX: this.arena.minX + radiusMeters,
      maxX: this.arena.maxX - radiusMeters,
      minZ: this.arena.minZ + radiusMeters,
      maxZ: this.arena.maxZ - radiusMeters,
    };
    const forbidden = this.groundBlockers.map((bounds) => ({
      minX: bounds.minX - radiusMeters,
      maxX: bounds.maxX + radiusMeters,
      minZ: bounds.minZ - radiusMeters,
      maxZ: bounds.maxZ + radiusMeters,
    }));
    const fromGate = this.rampToeGate(from, radiusMeters);
    const destinationGate = allowRampToe ? this.rampToeGate(destination, radiusMeters) : undefined;
    const route = this.groundRouteWithin(
      fromGate ?? from,
      destinationGate ?? destination,
      allowed,
      forbidden,
      finalKind,
    );
    if (!route || (!fromGate && !destinationGate)) return route;
    return Object.freeze([
      ...(fromGate ? [this.step(GROUND_SUPPORT_ID, fromGate, 'approach')] : []),
      ...route,
      ...(destinationGate ? [this.step(GROUND_SUPPORT_ID, destination, finalKind)] : []),
    ]);
  }

  private groundRouteWithin(
    from: GroundPointMeters,
    destination: GroundPointMeters,
    allowed: ArenaBoundsMeters,
    forbidden: readonly ArenaBoundsMeters[],
    finalKind: SurfaceRouteStep['kind'],
    supportId = GROUND_SUPPORT_ID,
    occupied: readonly GroundPointMeters[] = [],
    separationMeters = 0,
  ): readonly SurfaceRouteStep[] | undefined {
    if (
      !inside(allowed, from) ||
      !inside(allowed, destination) ||
      forbidden.some((bounds) =>
        this.allowGroundTangency
          ? [from, destination].some((point) =>
              segmentEntersBounds({ from: point, to: point }, bounds),
            )
          : inside(bounds, from) || inside(bounds, destination),
      )
    )
      return undefined;
    const nodes: GroundPointMeters[] = [from, destination];
    // A body's enclosing corners provide conservative detours, while each edge checks the disc.
    const corners = [
      ...forbidden,
      ...occupied.map(({ x, z }) => ({
        minX: x - separationMeters,
        maxX: x + separationMeters,
        minZ: z - separationMeters,
        maxZ: z + separationMeters,
      })),
    ];
    for (const bounds of corners)
      nodes.push(
        { x: bounds.minX, z: bounds.minZ },
        { x: bounds.minX, z: bounds.maxZ },
        { x: bounds.maxX, z: bounds.minZ },
        { x: bounds.maxX, z: bounds.maxZ },
      );
    const costs = nodes.map(() => Number.POSITIVE_INFINITY);
    const previous = nodes.map(() => -1);
    const visited = nodes.map(() => false);
    const usable = nodes.map((point) => inside(allowed, point));
    costs[0] = 0;
    for (let iteration = 0; iteration < nodes.length; iteration += 1) {
      let current = -1;
      for (let index = 0; index < nodes.length; index += 1)
        if (
          !visited[index] &&
          usable[index] &&
          (current < 0 ||
            costs[index] < costs[current] - EPSILON ||
            (Math.abs(costs[index] - costs[current]) <= EPSILON && index < current))
        )
          current = index;
      if (current < 0 || !Number.isFinite(costs[current])) break;
      if (current === 1) break;
      visited[current] = true;
      for (let next = 0; next < nodes.length; next += 1) {
        if (
          next === current ||
          visited[next] ||
          !usable[next] ||
          forbidden.some((bounds) =>
            segmentEntersBounds({ from: nodes[current], to: nodes[next] }, bounds),
          ) ||
          occupied.some((point) =>
            segmentsWithinDistance(
              { from: nodes[current], to: nodes[next] },
              { from: point, to: point },
              separationMeters,
            ),
          )
        )
          continue;
        const candidate =
          costs[current] +
          Math.hypot(nodes[next].x - nodes[current].x, nodes[next].z - nodes[current].z);
        if (
          candidate < costs[next] - EPSILON ||
          (Math.abs(candidate - costs[next]) <= EPSILON && current < previous[next])
        ) {
          costs[next] = candidate;
          previous[next] = current;
        }
      }
    }
    if (!Number.isFinite(costs[1])) return undefined;
    const route: number[] = [];
    for (let index = 1; index > 0; index = previous[index]) route.push(index);
    route.reverse();
    return Object.freeze(
      route.map((index, routeIndex) =>
        this.step(
          supportId,
          { ...nodes[index], y: this.surfaceElevation(supportId) },
          routeIndex === route.length - 1 ? finalKind : 'approach',
        ),
      ),
    );
  }

  private step(
    supportId: Identifier,
    positionMeters: PositionMeters,
    kind: SurfaceRouteStep['kind'],
  ): SurfaceRouteStep {
    return Object.freeze({ supportId, positionMeters: freezePosition(positionMeters), kind });
  }

  private rampSolid(connection: WalkableConnection, index: number): RampSolid {
    const { axis, lowerLandingMeters: lower, upperLandingMeters: upper } = connection;
    const halfWidth = connection.widthMeters / 2;
    const boundsMeters =
      axis === 'x'
        ? {
            minX: Math.min(lower.x, upper.x),
            maxX: Math.max(lower.x, upper.x),
            minZ: lower.z - halfWidth,
            maxZ: lower.z + halfWidth,
          }
        : {
            minX: lower.x - halfWidth,
            maxX: lower.x + halfWidth,
            minZ: Math.min(lower.z, upper.z),
            maxZ: Math.max(lower.z, upper.z),
          };
    return Object.freeze({
      obstacleId: `solid-r${index}`,
      boundsMeters: freezeBounds(boundsMeters),
      baseElevationMeters: lower.y,
      heightMeters: connection.riseMeters,
      ramp: Object.freeze({ axis, lowerCoordinate: lower[axis], upperCoordinate: upper[axis] }),
    });
  }

  private stairSolids(
    connection: WalkableConnection,
    connectionIndex: number,
  ): readonly ArenaObstacle[] {
    const solids: ArenaObstacle[] = [];
    const lower = connection.lowerLandingMeters;
    const upper = connection.upperLandingMeters;
    for (let index = 1; index < connection.stepCount; index += 1) {
      const fromProgress = index / connection.stepCount;
      const toProgress = (index + 1) / connection.stepCount;
      const fromX = lower.x + (upper.x - lower.x) * fromProgress;
      const toX = lower.x + (upper.x - lower.x) * toProgress;
      const fromZ = lower.z + (upper.z - lower.z) * fromProgress;
      const toZ = lower.z + (upper.z - lower.z) * toProgress;
      const boundsMeters: ArenaBoundsMeters =
        connection.axis === 'x'
          ? {
              minX: Math.min(fromX, toX),
              maxX: Math.max(fromX, toX),
              minZ: lower.z - connection.widthMeters / 2,
              maxZ: lower.z + connection.widthMeters / 2,
            }
          : {
              minX: lower.x - connection.widthMeters / 2,
              maxX: lower.x + connection.widthMeters / 2,
              minZ: Math.min(fromZ, toZ),
              maxZ: Math.max(fromZ, toZ),
            };
      const top = lower.y + connection.riseMeters * fromProgress;
      solids.push(
        Object.freeze({
          obstacleId: `solid-s${connectionIndex}-${index}`,
          boundsMeters: freezeBounds(boundsMeters),
          baseElevationMeters: lower.y,
          heightMeters: top - lower.y,
        }),
      );
    }
    return solids;
  }
}
