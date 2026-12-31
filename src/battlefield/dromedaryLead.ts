import {
  Curve3,
  Mesh,
  Vector3,
  type Matrix,
  type Scene,
  type StandardMaterial,
} from '@babylonjs/core';
import type { FactionObservation, GroundPointMeters } from '../../packages/contracts/src/index.js';
import {
  PACK_DELIVERY_CAMEL_ID,
  PACK_DELIVERY_CARGO_ID,
  PACK_DELIVERY_HANDLER_ID,
  PACK_DELIVERY_LAYOUTS,
  PACK_DELIVERY_RECEIVING_POINT,
} from '../../packages/simulation/src/packDeliveryScenario.js';
import { updateLeadStrap } from './leadStrap.js';

export interface DromedaryLeadRing {
  readonly point: Vector3;
  readonly root: Matrix;
}

export function usesDromedaryHandlerArt(scenarioId: string | undefined, entityId: string): boolean {
  return (
    entityId === PACK_DELIVERY_HANDLER_ID &&
    PACK_DELIVERY_LAYOUTS.some((layout) => scenarioId === `nile-water-delivery-${layout}`)
  );
}

/** Draw the scripted lead only when the two participants and their work are visible. */
export function observedDromedaryTeam(observation: FactionObservation | null) {
  if (
    !observation ||
    observation.factionId !== 'reed' ||
    !usesDromedaryHandlerArt(observation.scenarioId, PACK_DELIVERY_HANDLER_ID)
  )
    return undefined;
  const handler = observation.ownEntities.find(
    ({ entityId }) => entityId === PACK_DELIVERY_HANDLER_ID,
  );
  const animal = observation.animalContacts?.find(
    ({ entityId, species, visibility }) =>
      entityId === PACK_DELIVERY_CAMEL_ID && species === 'dromedary' && visibility === 'visible',
  );
  if (!handler || !animal?.packGear) return undefined;
  // The authored team starts with a lead. The seen cargo still at the source,
  // a kneeling transfer, or a secured load can show that pose in this drill.
  const groundPack = observation.groundPackContacts?.find(
    ({ cargoId, visibility }) => cargoId === PACK_DELIVERY_CARGO_ID && visibility === 'visible',
  );
  const delivered =
    groundPack?.positionMeters.x === PACK_DELIVERY_RECEIVING_POINT.x &&
    groundPack.positionMeters.z === PACK_DELIVERY_RECEIVING_POINT.z;
  const showLead =
    !delivered &&
    !handler.condition?.incapacitated &&
    animal.activity !== 'fleeing' &&
    animal.activity !== 'incapacitated' &&
    (!!groundPack || animal.packGear.loaded || animal.packGear.posture === 'kneeling');
  return { handler, animal, showLead };
}

/** Run the leather outside the legs and loaded flank before heading up to the halter. */
export function dromedaryLeadPaths(
  grip: Vector3,
  gripSide: Vector3,
  ring: DromedaryLeadRing,
  groundHeight: (point: GroundPointMeters) => number,
): { line: Vector3[]; tail: Vector3[] } | undefined {
  const span = Vector3.Distance(grip, ring.point);
  if (span < 0.15 || span > 4.8) return undefined;
  const world = ring.root;
  const inverse = world.clone().invert();
  const hand = Vector3.TransformCoordinates(grip, inverse);
  const end = Vector3.TransformCoordinates(ring.point, inverse);
  const outside = 0.72;
  const dropsBehindCamel = hand.z < -1.05;
  const controls = [hand];
  if (dropsBehindCamel) {
    // The scenario puts the handler behind the tail rather than beside the head.
    // Turn the strap outboard while it is still aft of the rear feet.
    const clearY = Math.max(0.65, Math.min(1.47, (hand.y + end.y) / 2 - 0.08));
    controls.push(
      new Vector3(
        Math.max(outside, hand.x * 0.85),
        clearY - 0.13,
        Math.min(-1.48, (hand.z - 1.08) / 2),
      ),
      new Vector3(Math.max(outside, hand.x * 0.65), clearY, -0.75),
      new Vector3(outside, clearY + 0.03, 0.22),
      new Vector3(outside - 0.025, clearY + 0.11, 0.45),
      new Vector3(0.45, end.y - 0.42, 0.82),
      new Vector3(end.x + 0.095, end.y - 0.15, end.z - 0.12),
    );
  } else {
    // A handler abreast of the halter can hold the lead with a single shallow drape.
    const sag = Math.min(0.28, span * 0.16);
    for (const [t, bend] of [
      [0.35, 0.95],
      [0.7, 0.76],
    ] as const) {
      const point = Vector3.Lerp(hand, end, t);
      point.y -= sag * bend;
      if (point.z < 0.55) point.x = Math.max(point.x, outside);
      else if (point.z < 1.26) point.x = Math.max(point.x, 0.25);
      controls.push(point);
    }
  }
  controls.push(end);
  const line = Curve3.CreateCatmullRomSpline(controls, 6)
    .getPoints()
    .map((point) => Vector3.TransformCoordinates(point, world));
  // Keep the exact attachment on the posed head, even after a detail swap.
  line[0] = grip;
  line[line.length - 1] = ring.point;
  for (const point of line.slice(1, -1)) point.y = Math.max(point.y, groundHeight(point) + 0.055);

  const tail = Array.from({ length: 10 }, (_, index) => {
    const t = index / 9;
    const point = grip.add(gripSide.scale(0.025 * t + 0.065 * t ** 2));
    point.y = Math.max(grip.y - 0.245 * t, groundHeight(point) + 0.055);
    return point;
  });
  return { line, tail };
}

export class DromedaryLead {
  private readonly line: Mesh;
  private readonly tail: Mesh;
  private previous?: { grip: Vector3; side: Vector3; point: Vector3; root: Matrix };

  constructor(scene: Scene, leather: StandardMaterial, handlerId: string) {
    this.line = new Mesh(`dromedary-lead-${handlerId}`, scene);
    this.tail = new Mesh(`dromedary-lead-tail-${handlerId}`, scene);
    for (const mesh of [this.line, this.tail]) {
      mesh.material = leather;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
    }
  }

  update(
    grip: Vector3,
    side: Vector3,
    ring: DromedaryLeadRing,
    groundHeight: (point: GroundPointMeters) => number,
  ): void {
    const previous = this.previous;
    if (
      previous?.grip.equalsWithEpsilon(grip, 0.0001) &&
      previous.side.equalsWithEpsilon(side, 0.0001) &&
      previous.point.equalsWithEpsilon(ring.point, 0.0001) &&
      previous.root.equals(ring.root)
    )
      return;
    this.previous = { grip, side, point: ring.point, root: ring.root.clone() };
    const paths = dromedaryLeadPaths(grip, side, ring, groundHeight);
    this.line.setEnabled(!!paths);
    this.tail.setEnabled(!!paths);
    if (!paths) return;
    const across = Vector3.Cross(side, Vector3.Up()).normalize();
    updateLeadStrap(this.line, paths.line, across);
    updateLeadStrap(this.tail, paths.tail, across);
  }

  dispose(): void {
    this.line.dispose();
    this.tail.dispose();
  }
}
