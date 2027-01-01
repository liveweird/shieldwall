import type { Identifier, PositionMeters, Tick } from '../../contracts/src/index.js';
import {
  GROUND_SUPPORT_ID,
  type SupportedPosition,
  type SurfaceRouteStep,
  WalkableStructureGeometry,
} from './walkableStructure.js';

const EPSILON = 1e-9;
const IDENTIFIER = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export interface SurfaceStepResult {
  readonly position: SupportedPosition;
  readonly distanceMeters: number;
  readonly arrived: boolean;
}

export interface SupportedSweep {
  readonly from: PositionMeters;
  readonly to: PositionMeters;
}

export type StairDirection = 'up' | 'down';

export interface StairTraversalIntent {
  readonly entityId: Identifier;
  readonly connectionId: Identifier;
  readonly direction: StairDirection;
  readonly release?: boolean;
}

export interface StairReservation {
  readonly connectionId: Identifier;
  readonly entityId: Identifier;
  readonly direction: StairDirection;
  readonly reservedTick: Tick;
  readonly changedTick: Tick;
}

export interface StairReservationDecision {
  readonly connectionId: Identifier;
  readonly entityId: Identifier;
  readonly direction: StairDirection;
  readonly status: 'advance' | 'hold' | 'reverse' | 'released';
}

function finitePosition(position: PositionMeters): boolean {
  return [position.x, position.y, position.z].every(Number.isFinite);
}

function freezeSupported(position: SupportedPosition): SupportedPosition {
  return Object.freeze({
    supportId: position.supportId,
    positionMeters: Object.freeze({ ...position.positionMeters }),
  });
}

function distance3d(from: PositionMeters, to: PositionMeters): number {
  return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
}

function compareIdentifiers(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Advance one actor along one already-planned support step using true three-dimensional distance. */
export function advanceSupportedStep(
  geometry: WalkableStructureGeometry,
  from: SupportedPosition,
  target: SurfaceRouteStep,
  allowanceMeters: number,
): SurfaceStepResult {
  if (!Number.isFinite(allowanceMeters) || allowanceMeters < 0)
    throw new RangeError('Surface movement allowance must be finite and nonnegative.');
  const canonicalFrom = geometry.supportPose(from.supportId, from.positionMeters);
  const canonicalTarget = geometry.supportPose(target.supportId, target.positionMeters);
  if (
    !canonicalFrom ||
    !canonicalTarget ||
    Math.abs(canonicalFrom.y - from.positionMeters.y) > EPSILON ||
    Math.abs(canonicalTarget.y - target.positionMeters.y) > EPSILON
  )
    throw new RangeError('Surface movement endpoints must match their authored supports.');

  if (from.supportId !== target.supportId) {
    if (
      distance3d(from.positionMeters, target.positionMeters) > EPSILON ||
      !geometry.supportsTransition(from, target)
    )
      throw new RangeError('Surface changes are only valid at a shared landing pose.');
    return Object.freeze({ position: freezeSupported(target), distanceMeters: 0, arrived: true });
  }

  if (from.supportId === GROUND_SUPPORT_ID) {
    const positionMeters = geometry.limitBridgeGroundStep(
      from.positionMeters,
      target.positionMeters,
      allowanceMeters,
    );
    if (positionMeters)
      return Object.freeze({
        position: freezeSupported({ supportId: from.supportId, positionMeters }),
        distanceMeters: distance3d(from.positionMeters, positionMeters),
        arrived: distance3d(positionMeters, target.positionMeters) <= EPSILON,
      });
  }

  const distanceMeters = distance3d(from.positionMeters, target.positionMeters);
  if (distanceMeters <= allowanceMeters + EPSILON)
    return Object.freeze({
      position: freezeSupported(target),
      distanceMeters,
      arrived: true,
    });
  if (allowanceMeters === 0 || distanceMeters <= EPSILON)
    return Object.freeze({ position: freezeSupported(from), distanceMeters: 0, arrived: false });

  const fraction = allowanceMeters / distanceMeters;
  const point = {
    x: from.positionMeters.x + (target.positionMeters.x - from.positionMeters.x) * fraction,
    z: from.positionMeters.z + (target.positionMeters.z - from.positionMeters.z) * fraction,
  };
  const pose = geometry.supportPose(from.supportId, point);
  if (!pose) throw new RangeError('Surface movement left its authored support footprint.');
  return Object.freeze({
    position: freezeSupported({ supportId: from.supportId, positionMeters: pose }),
    distanceMeters: allowanceMeters,
    arrived: false,
  });
}

/** Continuous vertical-aware occupancy for simultaneous linear singleton sweeps. */
export function supportedSweepsConflict(
  first: SupportedSweep,
  second: SupportedSweep,
  minimumHorizontalSeparationMeters: number,
  minimumVerticalSeparationMeters: number,
): boolean {
  if (
    ![first.from, first.to, second.from, second.to].every(finitePosition) ||
    !Number.isFinite(minimumHorizontalSeparationMeters) ||
    minimumHorizontalSeparationMeters < 0 ||
    !Number.isFinite(minimumVerticalSeparationMeters) ||
    minimumVerticalSeparationMeters < 0
  )
    throw new RangeError('Supported sweep positions and separation limits must be finite.');
  if (minimumHorizontalSeparationMeters === 0 || minimumVerticalSeparationMeters === 0)
    return false;

  const verticalStart = first.from.y - second.from.y;
  const verticalDelta = first.to.y - first.from.y - (second.to.y - second.from.y);
  let low = 0;
  let high = 1;
  if (Math.abs(verticalDelta) <= EPSILON) {
    if (Math.abs(verticalStart) >= minimumVerticalSeparationMeters - EPSILON) return false;
  } else {
    const firstCrossing = (-minimumVerticalSeparationMeters - verticalStart) / verticalDelta;
    const secondCrossing = (minimumVerticalSeparationMeters - verticalStart) / verticalDelta;
    low = Math.max(0, Math.min(firstCrossing, secondCrossing));
    high = Math.min(1, Math.max(firstCrossing, secondCrossing));
    if (low >= high - EPSILON) return false;
  }

  const horizontalStartX = first.from.x - second.from.x;
  const horizontalStartZ = first.from.z - second.from.z;
  const horizontalDeltaX = first.to.x - first.from.x - (second.to.x - second.from.x);
  const horizontalDeltaZ = first.to.z - first.from.z - (second.to.z - second.from.z);
  const denominator = horizontalDeltaX ** 2 + horizontalDeltaZ ** 2;
  const closest =
    denominator <= EPSILON
      ? low
      : Math.max(
          low,
          Math.min(
            high,
            -(horizontalStartX * horizontalDeltaX + horizontalStartZ * horizontalDeltaZ) /
              denominator,
          ),
        );
  const x = horizontalStartX + horizontalDeltaX * closest;
  const z = horizontalStartZ + horizontalDeltaZ * closest;
  return x * x + z * z < minimumHorizontalSeparationMeters ** 2 - EPSILON;
}

/** Deterministic exclusive authority for singleton traversal of authored stairs. */
export class StairReservationTable {
  private readonly connectionIds: ReadonlySet<Identifier>;
  private readonly reservations = new Map<Identifier, StairReservation>();

  constructor(connectionIds: readonly Identifier[]) {
    if (
      connectionIds.length === 0 ||
      new Set(connectionIds).size !== connectionIds.length ||
      connectionIds.some((connectionId) => !IDENTIFIER.test(connectionId))
    )
      throw new RangeError('Stair reservation connection IDs must be unique identifiers.');
    this.connectionIds = new Set(connectionIds);
  }

  get snapshot(): readonly StairReservation[] {
    return Object.freeze(
      [...this.reservations.values()]
        .sort((left, right) => compareIdentifiers(left.connectionId, right.connectionId))
        .map((reservation) => Object.freeze({ ...reservation })),
    );
  }

  resolve(
    tick: Tick,
    intents: readonly StairTraversalIntent[],
  ): readonly StairReservationDecision[] {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError('Stair reservation ticks must be nonnegative safe integers.');
    const entityIds = new Set<Identifier>();
    for (const intent of intents) {
      if (
        !IDENTIFIER.test(intent.entityId) ||
        !this.connectionIds.has(intent.connectionId) ||
        entityIds.has(intent.entityId)
      )
        throw new RangeError('Each stair reservation intent must identify one known connection.');
      entityIds.add(intent.entityId);
    }

    const decisions: StairReservationDecision[] = [];
    const byConnection = new Map<Identifier, StairTraversalIntent[]>();
    for (const intent of intents) {
      const entries = byConnection.get(intent.connectionId) ?? [];
      entries.push(intent);
      byConnection.set(intent.connectionId, entries);
    }
    for (const [connectionId, entries] of [...byConnection].sort(([left], [right]) =>
      compareIdentifiers(left, right),
    )) {
      entries.sort((left, right) => compareIdentifiers(left.entityId, right.entityId));
      let reservation = this.reservations.get(connectionId);
      const holderIntent = entries.find(({ entityId }) => entityId === reservation?.entityId);
      if (reservation && holderIntent?.release) {
        this.reservations.delete(connectionId);
        decisions.push(this.decision(holderIntent, 'released'));
        reservation = undefined;
      } else if (reservation && holderIntent && holderIntent.direction !== reservation.direction) {
        reservation = Object.freeze({
          ...reservation,
          direction: holderIntent.direction,
          changedTick: tick,
        });
        this.reservations.set(connectionId, reservation);
        decisions.push(this.decision(holderIntent, 'reverse'));
      } else if (reservation && holderIntent) {
        decisions.push(this.decision(holderIntent, 'advance'));
      }

      const contenders = entries.filter(
        ({ entityId, release }) => entityId !== reservation?.entityId && !release,
      );
      if (!reservation && contenders.length) {
        const winner = contenders.shift()!;
        reservation = Object.freeze({
          connectionId,
          entityId: winner.entityId,
          direction: winner.direction,
          reservedTick: tick,
          changedTick: tick,
        });
        this.reservations.set(connectionId, reservation);
        decisions.push(this.decision(winner, 'advance'));
      }
      for (const contender of contenders) decisions.push(this.decision(contender, 'hold'));
    }
    return Object.freeze(
      decisions.sort(
        (left, right) =>
          compareIdentifiers(left.connectionId, right.connectionId) ||
          compareIdentifiers(left.entityId, right.entityId),
      ),
    );
  }

  releaseEntity(entityId: Identifier): readonly StairReservation[] {
    const released: StairReservation[] = [];
    for (const [connectionId, reservation] of this.reservations) {
      if (reservation.entityId !== entityId) continue;
      released.push(reservation);
      this.reservations.delete(connectionId);
    }
    return Object.freeze(released.map((reservation) => Object.freeze({ ...reservation })));
  }

  private decision(
    intent: StairTraversalIntent,
    status: StairReservationDecision['status'],
  ): StairReservationDecision {
    return Object.freeze({
      connectionId: intent.connectionId,
      entityId: intent.entityId,
      direction: intent.direction,
      status,
    });
  }
}
