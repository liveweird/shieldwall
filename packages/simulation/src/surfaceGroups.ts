import type {
  GroundPointMeters,
  Identifier,
  LivingEntity,
  PositionMeters,
} from '../../contracts/src/index.js';
import { CHARACTER_RADIUS_METERS } from './spatial.js';
import { type WalkableConnection, WalkableStructureGeometry } from './walkableStructure.js';

const SLOT_SPACING_METERS = 0.85;
const STAGING_LEAD_METERS = 0.75;
const STAGING_SIDE_METERS = 0.95;

export interface StairGroupMember {
  readonly entityId: Identifier;
  readonly departure: PositionMeters;
  readonly arrival: PositionMeters;
  destination: PositionMeters;
}

export type StairGroupLeg = 'approach' | 'enter' | 'cross' | 'clear' | 'park';

export interface StairGroupTransfer {
  readonly connectionId: Identifier;
  readonly sourceId: Identifier;
  readonly destinationId: Identifier;
  readonly entry: PositionMeters;
  readonly entryGate: PositionMeters;
  readonly exit: PositionMeters;
  readonly exitGate: PositionMeters;
  readonly direction: 'up' | 'down';
  readonly members: StairGroupMember[];
  nextMember: number;
  phase: 'stage' | 'transfer' | 'reform';
  leg: StairGroupLeg;
}

function separation(left: GroundPointMeters, right: GroundPointMeters): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}

function landingGate(landing: PositionMeters, toward: GroundPointMeters): PositionMeters {
  return {
    x: landing.x + toward.x * CHARACTER_RADIUS_METERS,
    y: landing.y,
    z: landing.z + toward.z * CHARACTER_RADIUS_METERS,
  };
}

function stagingSlots(
  geometry: WalkableStructureGeometry,
  connection: WalkableConnection,
  supportId: Identifier,
  landing: PositionMeters,
  toward: GroundPointMeters,
  side: number,
  count: number,
): PositionMeters[] {
  const slots: PositionMeters[] = [];
  const lateral = connection.axis === 'x' ? { x: 0, z: side } : { x: side, z: 0 };
  // Fill the rear and outer slots first so the next arrival has a clear path from the landing.
  for (let rank = 0; rank < count && slots.length < count; rank += 1) {
    for (let file = 0; file < count && slots.length < count; file += 1) {
      const alongMeters = STAGING_LEAD_METERS + rank * SLOT_SPACING_METERS;
      const acrossMeters = STAGING_SIDE_METERS + file * SLOT_SPACING_METERS;
      const position = geometry.supportPose(
        supportId,
        {
          x: landing.x + toward.x * alongMeters + lateral.x * acrossMeters,
          z: landing.z + toward.z * alongMeters + lateral.z * acrossMeters,
        },
        CHARACTER_RADIUS_METERS,
      );
      if (position) slots.push(position);
    }
  }
  return slots.reverse();
}

/** Preserve identity in the final formation while choosing a viable order for the stair file. */
export function planStairGroupTransfer(
  geometry: WalkableStructureGeometry,
  sourceId: Identifier,
  destinationId: Identifier,
  members: readonly LivingEntity[],
  destinationSlots: readonly PositionMeters[],
): StairGroupTransfer | undefined {
  const connection = geometry.connections.find(
    ({ fromSurfaceId, toSurfaceId }) =>
      (sourceId === fromSurfaceId && destinationId === toSurfaceId) ||
      (sourceId === toSurfaceId && destinationId === fromSurfaceId),
  );
  if (!connection) return undefined;
  const ascending = sourceId === connection.fromSurfaceId;
  const entry = ascending ? connection.lowerLandingMeters : connection.upperLandingMeters;
  const exit = ascending ? connection.upperLandingMeters : connection.lowerLandingMeters;
  const towardExit = {
    x: (exit.x - entry.x) / connection.horizontalLengthMeters,
    z: (exit.z - entry.z) / connection.horizontalLengthMeters,
  };
  const entryInward = { x: -towardExit.x, z: -towardExit.z };
  const entryGate = landingGate(entry, entryInward);
  const exitGate = landingGate(exit, towardExit);
  if (
    !geometry.supportContainsFootprint(sourceId, entryGate, CHARACTER_RADIUS_METERS) ||
    !geometry.supportContainsFootprint(destinationId, exitGate, CHARACTER_RADIUS_METERS)
  )
    return undefined;
  const departures = stagingSlots(
    geometry,
    connection,
    sourceId,
    entry,
    entryInward,
    1,
    members.length,
  );
  const arrivals = stagingSlots(
    geometry,
    connection,
    destinationId,
    exit,
    towardExit,
    -1,
    members.length,
  );
  if (departures.length !== members.length || arrivals.length !== members.length) return undefined;
  const unassigned = members.map(({ entityId, positionMeters }, index) => ({
    entityId,
    positionMeters,
    destination: destinationSlots[index],
  }));
  const file = departures.map((departure, index) => {
    unassigned.sort(
      (left, right) =>
        separation(left.positionMeters, departure) - separation(right.positionMeters, departure) ||
        (left.entityId < right.entityId ? -1 : 1),
    );
    const { entityId, destination } = unassigned.shift()!;
    return { entityId, departure, arrival: arrivals[index], destination };
  });
  return {
    connectionId: connection.connectionId,
    sourceId,
    destinationId,
    entry,
    entryGate,
    exit,
    exitGate,
    direction: ascending ? 'up' : 'down',
    members: file,
    nextMember: 0,
    phase: 'stage',
    leg: 'approach',
  };
}
