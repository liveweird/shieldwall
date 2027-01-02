import type { GroundPointMeters, Identifier } from '../../contracts/src/index.js';
import { supportedSweepsConflict } from './surfaceMovement.js';
import {
  GROUND_SUPPORT_ID,
  SUPPORTED_BODY_HEIGHT_METERS,
  type SupportedPosition,
  type SurfaceRouteStep,
  type WalkableStructureGeometry,
} from './walkableStructure.js';

/** Plan a bridge crossing from the actor's current support, including after a pause on a ramp. */
export function planBridgeCompanyRoute(
  geometry: WalkableStructureGeometry,
  from: SupportedPosition,
  destination: SupportedPosition,
  radiusMeters: number,
): readonly SurfaceRouteStep[] | undefined {
  const [first, second] = geometry.connections;
  if (!first || !second || geometry.connection(destination.supportId)) return undefined;

  const axis = first.axis;
  const deckCenter = {
    x: (first.upperLandingMeters.x + second.upperLandingMeters.x) / 2,
    z: (first.upperLandingMeters.z + second.upperLandingMeters.z) / 2,
  };
  const lowerFirst = first.lowerLandingMeters[axis] < second.lowerLandingMeters[axis];
  const rampOnBank = ({ positionMeters }: SupportedPosition) =>
    positionMeters[axis] <= deckCenter[axis] === lowerFirst ? first : second;
  const currentRamp = geometry.connection(from.supportId);
  const approachRamp = from.supportId === GROUND_SUPPORT_ID ? rampOnBank(from) : undefined;
  const exitRamp =
    destination.supportId === GROUND_SUPPORT_ID ? rampOnBank(destination) : undefined;
  if (
    (exitRamp && (exitRamp === currentRamp || exitRamp === approachRamp)) ||
    (!exitRamp && !approachRamp)
  )
    return geometry.route(from, destination, radiusMeters);

  const waypoints: SupportedPosition[] = [];
  if (approachRamp)
    waypoints.push({
      supportId: approachRamp.connectionId,
      positionMeters: approachRamp.upperLandingMeters,
    });
  if (exitRamp && (currentRamp || approachRamp)) {
    const deck = geometry.supportPose(first.toSurfaceId, deckCenter, radiusMeters);
    if (!deck) return undefined;
    waypoints.push({ supportId: first.toSurfaceId, positionMeters: deck });
  }
  if (exitRamp)
    waypoints.push({
      supportId: exitRamp.connectionId,
      positionMeters: exitRamp.lowerLandingMeters,
    });
  waypoints.push(destination);

  const route: SurfaceRouteStep[] = [];
  let previous = from;
  for (const waypoint of waypoints) {
    const leg = geometry.route(previous, waypoint, radiusMeters);
    if (!leg) return undefined;
    route.push(...leg);
    previous = waypoint;
  }
  return route;
}

/** Plan a company leg in member order, ignoring external occupancy. */
export function planBridgeCompanyLeg(
  geometry: WalkableStructureGeometry,
  origins: readonly SupportedPosition[],
  anchor: GroundPointMeters,
  offsets: readonly GroundPointMeters[],
  supportId: Identifier,
  radiusMeters: number,
): { destinations: SupportedPosition[]; routes: (readonly SurfaceRouteStep[])[] } | undefined {
  if (!origins.length || offsets.length !== origins.length || geometry.connection(supportId))
    return undefined;
  if (!geometry.supportPose(supportId, anchor, radiusMeters)) return undefined;
  const destinations: SupportedPosition[] = [];
  const routes: (readonly SurfaceRouteStep[])[] = [];
  for (const [index, offset] of offsets.entries()) {
    const positionMeters = geometry.supportPose(
      supportId,
      { x: anchor.x + offset.x, z: anchor.z + offset.z },
      radiusMeters,
    );
    if (!positionMeters) return undefined;
    const destination = { supportId, positionMeters };
    const route = planBridgeCompanyRoute(geometry, origins[index], destination, radiusMeters);
    if (!route) return undefined;
    destinations.push(destination);
    routes.push(route);
  }
  const diameter = radiusMeters * 2;
  for (const [index, { positionMeters: settled }] of destinations.entries()) {
    for (const [other, destination] of destinations.entries()) {
      if (other === index) continue;
      const settledSweep = { from: settled, to: settled };
      if (
        other > index &&
        supportedSweepsConflict(
          settledSweep,
          { from: destination.positionMeters, to: destination.positionMeters },
          diameter,
          SUPPORTED_BODY_HEIGHT_METERS,
        )
      )
        return undefined;

      // A member can settle while another still needs the shared ramp and exit path.
      let previous = origins[other];
      let passedRamp = geometry.connection(previous.supportId) !== undefined;
      for (const next of routes[other]) {
        passedRamp ||= geometry.connection(next.supportId) !== undefined;
        if (
          (passedRamp || next.kind === 'approach') &&
          supportedSweepsConflict(
            { from: previous.positionMeters, to: next.positionMeters },
            settledSweep,
            diameter,
            SUPPORTED_BODY_HEIGHT_METERS,
          )
        )
          return undefined;
        previous = next;
      }
    }
  }
  return { destinations, routes };
}
