import {
  Curve3,
  Mesh,
  MeshBuilder,
  Quaternion,
  Vector3,
  VertexBuffer,
  type Geometry,
  type Scene,
  type StandardMaterial,
} from '@babylonjs/core';
import { TICK_HZ } from '../../packages/contracts/src/index.js';
import type {
  AnimalContact,
  FactionObservation,
  PositionMeters,
  VehicleContact,
  VehicleProfileId,
} from '../../packages/contracts/src/index.js';

export const CART_REIN_SIDES = ['L', 'R'] as const;
const hillMantles = new WeakMap<Geometry, Geometry>();

/** Re-dye just the driver's blue-green wool. Both teams share the seated sculpt. */
export function applyHillDriverMantle(body: Mesh): void {
  const source = body.geometry;
  if (!source) return;
  let dyed = hillMantles.get(source);
  if (!dyed || dyed.isDisposed()) {
    const uv = source.getVerticesData(VertexBuffer.UVKind);
    const original = source.getVerticesData(VertexBuffer.ColorKind);
    const stride = source.getVertexBuffer(VertexBuffer.ColorKind)?.getSize() ?? 4;
    const colors = original
      ? Float32Array.from(original)
      : new Float32Array(source.getTotalVertices() * stride).fill(1);
    for (let i = 0; i < source.getTotalVertices(); i++) {
      const offset = i * stride;
      if (uv) {
        // seated-warrior.mjs packs the source mantle on the left and the
        // repaired wool in swatch seven of the lower-right 3×3 tile.
        const u = uv[2 * i],
          v = uv[2 * i + 1];
        if (u >= 2 / 3 && !(u >= 7 / 9 && u < 8 / 9 && v >= 5 / 6)) continue;
        colors[offset] *= 9;
        colors[offset + 1] *= 0.42;
        colors[offset + 2] *= 0.34;
      } else {
        // The formation mesh stores its dye directly as linear vertex colors.
        const [r, g, b] = [colors[offset], colors[offset + 1], colors[offset + 2]];
        if (g <= r * 1.2 || b <= r) continue;
        colors[offset] = Math.min(1, g * 3.2);
        colors[offset + 1] = g * 0.42;
        colors[offset + 2] = b * 0.34;
      }
    }
    dyed = source.copy(source.id + '-hill');
    dyed.setVerticesData(VertexBuffer.ColorKind, colors, false, stride);
    hillMantles.set(source, dyed);
  }
  dyed.applyToMesh(body);
}
export const CART_DRIVER_IDLE_CYCLE_TICKS = 2.4 * TICK_HZ;
type ReinSide = (typeof CART_REIN_SIDES)[number];

// Root offsets align the shared seated pose with each vehicle's bench
// and footboard, in metres above and ahead of the vehicle origin.
const DRIVER_ROOTS: Record<VehicleProfileId, { y: number; z: number }> = {
  'cart-v1': { y: 0.012, z: 0.54 },
  'carriage-v1': { y: 0.312, z: 0.84 },
};

export interface CartDriverSeat {
  vehicle: VehicleContact;
  horse?: AnimalContact;
}

export function visibleCartDrivers(
  observation: Pick<FactionObservation, 'harnesses' | 'vehicleContacts' | 'animalContacts'> | null,
  hasFittedCart: (vehicleId: string) => boolean,
): ReadonlyMap<string, CartDriverSeat> {
  const drivers = new Map<string, CartDriverSeat>();
  for (const { driverEntityId, vehicleId, horseEntityId, phase } of observation?.harnesses ?? []) {
    if (phase !== 'harnessed' && phase !== 'unharnessing') continue;
    const vehicle = observation?.vehicleContacts?.find(
      (contact) =>
        contact.vehicleId === vehicleId &&
        contact.visibility === 'visible' &&
        contact.status === 'intact',
    );
    if (!vehicle || !hasFittedCart(vehicleId)) continue;
    const horse = observation?.animalContacts?.find(
      (contact) =>
        contact.entityId === horseEntityId &&
        contact.species === 'horse' &&
        contact.visibility === 'visible' &&
        contact.activity !== 'incapacitated',
    );
    drivers.set(driverEntityId, { vehicle, ...(horse ? { horse } : {}) });
  }
  return drivers;
}

function cartLocalPoint(
  origin: PositionMeters,
  facing: number,
  x: number,
  y: number,
  z: number,
): Vector3 {
  const sin = Math.sin(facing);
  const cos = Math.cos(facing);
  return new Vector3(origin.x + cos * x + sin * z, origin.y + y, origin.z - sin * x + cos * z);
}

export function cartDriverPosition(
  vehicle: Pick<VehicleContact, 'profileId' | 'positionMeters' | 'facingRadians'>,
): Vector3 {
  const { y, z } = DRIVER_ROOTS[vehicle.profileId];
  return cartLocalPoint(vehicle.positionMeters, vehicle.facingRadians, 0, y, z);
}

const DRIVER_JOINTS = [
  'UpperLeg.L',
  'LowerLeg.L',
  'Foot.L',
  'UpperArm.L',
  'LowerArm.L',
  'Hand.L',
  'UpperLeg.R',
  'LowerLeg.R',
  'Foot.R',
  'UpperArm.R',
  'LowerArm.R',
  'Hand.R',
] as const;

// Local thigh, shin, boot, arm, elbow and wrist rotations fitted to the
// stock body's measured bind joints. Both boots rest on the cross-board,
// with one hand above each knee.
const DRIVER_ANGLES = [
  [-1.454, 2.822, -2.857],
  [1.287, 3.001, 3.018],
  [-0.169, -0.061, 0.025],
  [-0.381, 0.156, 0.418],
  [-0.913, 1.019, -0.041],
  [0.222, -2.974, -2.085],
  [-1.454, -2.822, 2.857],
  [1.287, -3.001, -3.018],
  [-0.169, 0.061, -0.025],
  [-0.381, -0.156, -0.418],
  [-0.913, -1.019, 0.041],
  [0.222, 2.974, 2.085],
] as const;

export const CART_DRIVER_OFFSETS = new Map<string, Quaternion>(
  DRIVER_ANGLES.map(([x, y, z], i) => [DRIVER_JOINTS[i], Quaternion.FromEulerAngles(x, y, z)]),
);

/** The rein leaves the backband, clears the horse's croup and sags toward the hand. */
export function cartReinPath(
  horse: AnimalContact,
  bob: number,
  side: ReinSide,
  grip: Vector3,
): Vector3[] {
  const sign = side === 'L' ? -1 : 1;
  const point = (x: number, y: number, z: number) =>
    cartLocalPoint(horse.positionMeters, horse.facingRadians, sign * x, y + bob, z);
  const crown = point(0.18, 1.37, -0.43);
  const tail = point(0.205, 1.34, -0.75);
  const slack = Vector3.Lerp(tail, grip, 0.5);
  slack.y -= 0.024;
  return [point(0.132, 1.31, -0.084), crown, tail, slack, grip];
}

/** Reuse the two lines and keep their material shared with the existing leather kit. */
export class CartDrivingReins {
  private readonly lines = new Map<ReinSide, { mesh: Mesh; path: Vector3[] }>();

  constructor(
    private readonly scene: Scene,
    private readonly leather: StandardMaterial,
    private readonly driverId: string,
  ) {}

  update(side: ReinSide, path: Vector3[]): void {
    const line = this.lines.get(side);
    if (line && path.every((point, index) => point.equalsWithEpsilon(line.path[index], 0.0001)))
      return;
    const curve = Curve3.CreateCatmullRomSpline(path, 4).getPoints();
    if (line) {
      MeshBuilder.CreateTube(line.mesh.name, { path: curve, instance: line.mesh }, this.scene);
      line.path = path;
      return;
    }
    const created = MeshBuilder.CreateTube(
      `cart-driving-rein-${this.driverId}-${side}`,
      { path: curve, radius: 0.0065, updatable: true, tessellation: 5 },
      this.scene,
    );
    created.material = this.leather;
    created.isPickable = false;
    this.lines.set(side, { mesh: created, path });
  }

  dispose(): void {
    for (const { mesh } of this.lines.values()) mesh.dispose();
    this.lines.clear();
  }
}
