import {
  Curve3,
  Mesh,
  Vector3,
  VertexBuffer,
  VertexData,
  type Matrix,
  type Scene,
  type StandardMaterial,
  type TransformNode,
} from '@babylonjs/core';
import type { GroundPointMeters, WarDogObservation } from '../../packages/contracts/src/index.js';

const MAX_LEAD_SPAN_METERS = 2.4;
const STRAP_HALF_WIDTH = 0.012;
const STRAP_HALF_THICKNESS = 0.0025;
const GROUND_CLEARANCE_METERS = 0.055;
const SAMPLES_PER_SEGMENT = 8;

export interface DogLeadRing {
  readonly point: Vector3;
  readonly root: Matrix;
}

type DogLeadFlank = -1 | 1;

/** Find the inner edge at the bottom of the fitted collar's iron ring. */
export function bindDogLeadRing(mesh: Mesh): (() => Vector3) | undefined {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const indices = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
  const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
  const bones = mesh.skeleton?.bones;
  if (!positions || !indices || !weights || !bones) return undefined;

  // The collar importer builds both LODs around the same throat datum.
  const datum = new Vector3(0, 0.415, 0.388);
  let nearest = 0.015 ** 2;
  let ringVertex = -1;
  for (let i = 0; i < positions.length; i += 3) {
    const distance =
      (positions[i] - datum.x) ** 2 +
      (positions[i + 1] - datum.y) ** 2 +
      (positions[i + 2] - datum.z) ** 2;
    if (distance < nearest) {
      nearest = distance;
      ringVertex = i / 3;
    }
  }
  if (ringVertex < 0) return undefined;
  const point = Vector3.FromArray(positions, ringVertex * 3);
  const links: { node: TransformNode; local: Vector3; weight: number }[] = [];
  for (let i = ringVertex * 4; i < ringVertex * 4 + 4; i++) {
    if (weights[i] <= 0) continue;
    const bone = bones.find((candidate) => candidate.getIndex() === indices[i]);
    const node = bone?.getTransformNode();
    if (!bone || !node) return undefined;
    links.push({
      node,
      local: Vector3.TransformCoordinates(point, bone.getAbsoluteInverseBindMatrix()),
      weight: weights[i],
    });
  }
  if (!links.length) return undefined;

  return () => {
    const world = Vector3.Zero();
    for (const { node, local, weight } of links) {
      const posed = Vector3.TransformCoordinates(local, node.computeWorldMatrix(true));
      world.addInPlace(posed.scaleInPlace(weight));
    }
    return world;
  };
}

export function holdsDogLead(dog: WarDogObservation): boolean {
  return dog.canCommand && (dog.mode === 'following' || dog.mode === 'holding');
}

/** Drape the line outboard when a direct path would enter the dog's chest. */
export function dogLeadPaths(
  grip: Vector3,
  gripSide: Vector3,
  ring: DogLeadRing,
  groundHeight: (point: GroundPointMeters) => number,
  previousFlank?: DogLeadFlank,
): { line: Vector3[]; loop: Vector3[]; flank?: DogLeadFlank } | undefined {
  const distance = Vector3.Distance(grip, ring.point);
  if (distance > MAX_LEAD_SPAN_METERS || distance < 0.13) return undefined;
  const inverseDog = ring.root.clone().invert();
  const hand = Vector3.TransformCoordinates(grip, inverseDog);
  const end = Vector3.TransformCoordinates(ring.point, inverseDog);
  const floor = Math.min(grip.y, ring.point.y);
  const loopDepth = Math.min(0.16, (grip.y - groundHeight(grip)) * 0.28);
  if (loopDepth <= 0.02) return undefined;
  const loopHalfWidth = Math.min(0.042, loopDepth * 0.35);
  const forward = Vector3.Cross(gripSide, Vector3.Up()).normalize();
  const loopAt = (fraction: number) => {
    const angle = fraction * 2 * Math.PI;
    const drop = (1 - Math.cos(angle)) / 2;
    // The hand joint is inside the fist. Thread one side of the loop out
    // through the thumb and bring the other down behind the fingers.
    const thumb = Math.max(0, -Math.sin(angle));
    const point = grip
      .add(gripSide.scale(loopHalfWidth * Math.sin(angle)))
      .add(forward.scale(0.027 * drop + thumb * (0.13 - 0.1 * drop)));
    point.y += thumb * 0.062 * (1 - drop) - loopDepth * drop;
    return point;
  };
  const loop = Array.from({ length: 17 }, (_, i) => loopAt(i / 16));
  const leadStart = loopAt(0.5);

  const shoulderZ = 0.24;
  const clearX = 0.225;
  const nearChest =
    hand.z < shoulderZ &&
    Math.abs(hand.x + ((end.x - hand.x) * (shoulderZ - hand.z)) / (end.z - hand.z)) < clearX;
  const local = (x: number, y: number, z: number) =>
    Vector3.TransformCoordinates(new Vector3(x, y, z), ring.root);
  // Keep the strap on the same side until there is a clear route to the ring.
  // Crossing the dog's centerline behind it cannot move the lead through its chest.
  const flank = nearChest ? (previousFlank ?? (hand.x < -0.035 ? -1 : 1)) : undefined;
  const drape = Math.min(0.26, distance * 0.2 + 0.04);
  let controls: Vector3[];
  if (flank !== undefined) {
    // Approach the ring from the front of the sternum. Hold the midsection
    // outboard of the paws and tail even when the handler stands behind.
    const side = local(flank * clearX, end.y - 0.16, Math.max(-0.4, hand.z * 0.45));
    const chest = local(flank * clearX * 0.85, end.y - 0.082, end.z - 0.024);
    const sag = Vector3.Lerp(leadStart, side, 0.48);
    sag.y = Math.min(sag.y - drape, side.y + 0.12);
    controls = [leadStart, sag, side, chest, ring.point];
  } else {
    controls = [leadStart];
    for (const [t, bend] of [
      [0.24, 0.7],
      [0.55, 1],
      [0.83, 0.58],
    ] as const) {
      const point = Vector3.Lerp(leadStart, ring.point, t);
      point.y = Math.min(point.y - bend * drape, floor + 0.14);
      controls.push(point);
    }
    controls.push(ring.point);
  }
  const line = Curve3.CreateCatmullRomSpline(controls, SAMPLES_PER_SEGMENT).getPoints();
  for (const point of line.slice(1, -1)) {
    const minimum = groundHeight(point) + GROUND_CLEARANCE_METERS;
    point.y = Math.max(point.y, minimum);
  }
  return { line, loop, flank };
}

function updateStrap(mesh: Mesh, path: Vector3[], acrossHint: Vector3): void {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const rightHanded = mesh.getScene().useRightHandedSystem;
  let across: Vector3 | undefined;
  for (let i = 0; i < path.length; i++) {
    const before = path[Math.max(0, i - 1)];
    const after = path[Math.min(i + 1, path.length - 1)];
    const direction = after.subtract(before).normalize();
    const hint = Math.abs(Vector3.Dot(direction, acrossHint)) > 0.96 ? Vector3.Up() : acrossHint;
    // Transport the last section through the bend so the leather does not
    // twist abruptly when the curve turns along its initial axis.
    const transported = across && across.subtract(direction.scale(Vector3.Dot(across, direction)));
    across =
      transported && transported.lengthSquared() > 0.001
        ? transported.normalize()
        : Vector3.Cross(direction, hint).normalize();
    const edge = Vector3.Cross(across, direction).normalize();
    const point = path[i];
    for (const [wide, thin] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(
        ...point
          .add(across.scale(wide * STRAP_HALF_WIDTH))
          .add(edge.scale(thin * STRAP_HALF_THICKNESS))
          .asArray(),
      );
    }
    if (i === 0) continue;
    for (let corner = 0; corner < 4; corner++) {
      const a = 4 * (i - 1) + corner;
      const b = 4 * (i - 1) + ((corner + 1) % 4);
      if (rightHanded) indices.push(a, a + 4, b, b, a + 4, b + 4);
      else indices.push(a, b, a + 4, b, b + 4, a + 4);
    }
  }
  VertexData.ComputeNormals(positions, indices, normals, { useRightHandedSystem: rightHanded });
  if (mesh.getTotalVertices() === path.length * 4) {
    mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
    mesh.updateVerticesData(VertexBuffer.NormalKind, normals);
  } else {
    const data = new VertexData();
    data.positions = positions;
    data.normals = normals;
    data.indices = indices;
    data.applyToMesh(mesh, true);
  }
}

export class DogLead {
  private readonly line: Mesh;
  private readonly loop: Mesh;
  private previous?: { grip: Vector3; side: Vector3; ring: DogLeadRing };
  private flank?: DogLeadFlank;

  constructor(scene: Scene, leather: StandardMaterial, handlerId: string) {
    this.line = new Mesh(`dog-lead-${handlerId}`, scene);
    this.loop = new Mesh(`dog-lead-loop-${handlerId}`, scene);
    for (const mesh of [this.line, this.loop]) {
      mesh.material = leather;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
    }
  }

  update(
    grip: Vector3,
    side: Vector3,
    ring: DogLeadRing,
    groundHeight: (point: GroundPointMeters) => number,
  ): boolean {
    const old = this.previous;
    if (
      old?.grip.equalsWithEpsilon(grip, 0.0001) &&
      old.side.equalsWithEpsilon(side, 0.0001) &&
      old.ring.point.equalsWithEpsilon(ring.point, 0.0001) &&
      old.ring.root.equals(ring.root)
    )
      return this.line.isEnabled();
    this.previous = { grip, side, ring: { point: ring.point, root: ring.root.clone() } };
    const paths = dogLeadPaths(grip, side, ring, groundHeight, this.flank);
    this.flank = paths?.flank;
    this.line.setEnabled(!!paths);
    this.loop.setEnabled(!!paths);
    if (!paths) return false;

    const across = Vector3.Cross(side, Vector3.Up()).normalize();
    updateStrap(this.line, paths.line, across);
    updateStrap(this.loop, paths.loop, across);
    return true;
  }

  dispose(): void {
    this.line.dispose();
    this.loop.dispose();
  }
}
