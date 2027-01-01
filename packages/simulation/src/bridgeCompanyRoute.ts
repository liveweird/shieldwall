import {
  GROUND_SUPPORT_ID,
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
