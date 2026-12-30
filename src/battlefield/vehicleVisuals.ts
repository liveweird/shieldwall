import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type {
  AnimalContact,
  HarnessAssociation,
  VehicleContact,
} from '../../packages/contracts/src/index.js';

interface VehicleShaft {
  front: Mesh;
  rear: Mesh;
  side: number;
  anchor: Vector3;
  parkedTip: Vector3;
}

interface VehicleVisual {
  root: TransformNode;
  meshes: Mesh[];
  wheelSpins: TransformNode[];
  cargo: Mesh[];
  shafts: VehicleShaft[];
  wheelAngle: number;
  lastPosition?: { x: number; z: number };
}

interface MarkerVisual {
  root: TransformNode;
  meshes: Mesh[];
}

function createMaterial(scene: Scene, name: string, color: Color3): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = color;
  value.specularColor = new Color3(0.035, 0.03, 0.025);
  value.roughness = 0.96;
  return value;
}

function configure(
  mesh: Mesh,
  parent: TransformNode,
  surface: StandardMaterial,
  shadows: ShadowGenerator,
): Mesh {
  mesh.parent = parent;
  mesh.material = surface;
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  mesh.receiveShadows = true;
  shadows.addShadowCaster(mesh, false);
  return mesh;
}

// Centres of the paired tug loops on the fitted draft harness (metres).
const TUG_X = 0.315;
const TUG_Y = 0.94;
const TUG_Z = 0.015;

function poseShaftSection(mesh: Mesh, start: Vector3, end: Vector3, overlap = 0): void {
  const delta = end.subtract(start);
  mesh.position.copyFrom(Vector3.Center(start, end));
  mesh.rotation.set(
    -Math.atan2(delta.y, Math.hypot(delta.x, delta.z)),
    Math.atan2(delta.x, delta.z),
    0,
  );
  mesh.scaling.z = delta.length() + overlap;
}

function coupleShafts(
  visual: VehicleVisual,
  contact: VehicleContact,
  horse: AnimalContact,
  bobMeters: number,
): boolean {
  const { x, y, z } = horse.positionMeters;
  const sin = Math.sin(horse.facingRadians);
  const cos = Math.cos(horse.facingRadians);
  const offset = contact.body.hitchOffsetMeters;
  const separationError = Math.hypot(
    x - contact.positionMeters.x - sin * offset,
    z - contact.positionMeters.z - cos * offset,
  );
  // Avoid drawing shafts across an already separated team during a contact transition.
  if (
    separationError > 0.55 ||
    Math.cos(contact.facingRadians - horse.facingRadians) < Math.cos(0.17) ||
    Math.abs(y - contact.positionMeters.y) > 1
  )
    return false;

  const vehicleWorld = visual.root.computeWorldMatrix(true);
  const worldToVehicle = Matrix.Invert(vehicleWorld);
  const atHorse = (lateral: number, height: number, forward: number) =>
    Vector3.TransformCoordinates(
      new Vector3(
        x + cos * lateral + sin * forward,
        y + bobMeters + height,
        z - sin * lateral + cos * forward,
      ),
      worldToVehicle,
    );
  for (const { front, rear, side, anchor } of visual.shafts) {
    const tip = atHorse(side * TUG_X, TUG_Y, TUG_Z);
    const start = Vector3.TransformCoordinates(anchor, vehicleWorld);
    const lateral = cos * (start.x - x) - sin * (start.z - z);
    const lengthwise = sin * (start.x - x) + cos * (start.z - z);
    // A horse can hitch slightly off-centre. Bow an inner shaft out behind
    // the rump when its straight path would otherwise cut through the flank.
    const flank = (TUG_Z + 0.55) / (TUG_Z - lengthwise);
    const bends = TUG_X + (side * lateral - TUG_X) * flank < 0.32;
    rear.setEnabled(bends);
    if (bends) {
      const bendZ = -0.78;
      const fraction = (TUG_Z - bendZ) / (TUG_Z - lengthwise);
      const bendY = TUG_Y + (start.y - y - bobMeters - TUG_Y) * fraction;
      const bend = atHorse(side * 0.36, bendY, bendZ);
      poseShaftSection(rear, anchor, bend, 0.025);
      poseShaftSection(front, bend, tip);
    } else poseShaftSection(front, anchor, tip);
  }
  return true;
}

/** Observation-only cart and carriage presentation. Simulation remains authoritative. */
export class VehicleVisuals {
  private readonly root: TransformNode;
  private readonly vehicles = new Map<string, VehicleVisual>();
  private readonly lastSeen = new Map<string, MarkerVisual>();
  private readonly timber: StandardMaterial;
  private readonly darkTimber: StandardMaterial;
  private readonly iron: StandardMaterial;
  private readonly cargo: StandardMaterial;
  private readonly marker: StandardMaterial;

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
  ) {
    this.root = new TransformNode('observed-draft-vehicles', scene);
    this.timber = createMaterial(scene, 'vehicle-oak', new Color3(0.39, 0.22, 0.095));
    this.darkTimber = createMaterial(scene, 'vehicle-dark-oak', new Color3(0.2, 0.105, 0.045));
    this.iron = createMaterial(scene, 'vehicle-iron', new Color3(0.12, 0.13, 0.13));
    this.cargo = createMaterial(scene, 'vehicle-cargo', new Color3(0.48, 0.39, 0.24));
    this.marker = createMaterial(scene, 'vehicle-last-seen', new Color3(0.76, 0.54, 0.23));
    this.marker.emissiveColor = new Color3(0.18, 0.1, 0.025);
  }

  update(
    contacts: readonly VehicleContact[],
    animals: readonly AnimalContact[] = [],
    harnesses: readonly HarnessAssociation[] = [],
    horseBobMeters: (horseEntityId: string) => number = () => 0,
  ): void {
    const visible = new Set<string>();
    const remembered = new Set<string>();
    const horses = new Map(
      animals
        .filter(
          ({ species, visibility, activity }) =>
            species === 'horse' && visibility === 'visible' && activity !== 'incapacitated',
        )
        .map((horse) => [horse.entityId, horse]),
    );
    const teams = new Map(
      harnesses
        .filter(({ phase }) => phase === 'harnessed' || phase === 'unharnessing')
        .map(({ vehicleId, horseEntityId }) => [vehicleId, horses.get(horseEntityId)]),
    );
    for (const contact of contacts) {
      if (contact.visibility === 'visible') {
        visible.add(contact.vehicleId);
        this.removeMarker(contact.vehicleId);
        let visual = this.vehicles.get(contact.vehicleId);
        if (!visual) {
          visual = this.createVehicle(contact);
          this.vehicles.set(contact.vehicleId, visual);
        }
        this.poseVehicle(visual, contact);
        const horse = teams.get(contact.vehicleId);
        if (
          contact.status === 'intact' &&
          horse &&
          coupleShafts(visual, contact, horse, horseBobMeters(horse.entityId))
        )
          continue;
        for (const { rear, front, anchor, parkedTip } of visual.shafts) {
          rear.setEnabled(false);
          poseShaftSection(front, anchor, parkedTip);
        }
      } else {
        remembered.add(contact.vehicleId);
        this.removeVehicle(contact.vehicleId);
        this.updateMarker(contact);
      }
    }
    for (const id of this.vehicles.keys()) if (!visible.has(id)) this.removeVehicle(id);
    for (const id of this.lastSeen.keys()) if (!remembered.has(id)) this.removeMarker(id);
  }

  dispose(): void {
    for (const id of [...this.vehicles.keys()]) this.removeVehicle(id);
    for (const id of [...this.lastSeen.keys()]) this.removeMarker(id);
    this.root.dispose(false, false);
    this.timber.dispose();
    this.darkTimber.dispose();
    this.iron.dispose();
    this.cargo.dispose();
    this.marker.dispose();
  }

  private createVehicle(contact: VehicleContact): VehicleVisual {
    const root = new TransformNode('vehicle-' + contact.vehicleId, this.scene);
    root.parent = this.root;
    const meshes: Mesh[] = [];
    const wheelSpins: TransformNode[] = [];
    const cargo: Mesh[] = [];
    const width = contact.body.widthMeters;
    const length = contact.body.lengthMeters;
    const radius = contact.body.wheelRadiusMeters;
    const carriage = contact.profileId === 'carriage-v1';
    const bedHeight = radius * 1.18;
    const bed = configure(
      MeshBuilder.CreateBox(
        'vehicle-' + contact.vehicleId + '-bed',
        { width: width * 0.88, height: 0.16, depth: length * 0.72 },
        this.scene,
      ),
      root,
      this.timber,
      this.shadows,
    );
    bed.position.y = bedHeight;
    meshes.push(bed);

    const axlePositions = carriage ? [-length * 0.25, length * 0.25] : [-length * 0.18];
    for (const [axleIndex, z] of axlePositions.entries()) {
      const axle = configure(
        MeshBuilder.CreateCylinder(
          'vehicle-' + contact.vehicleId + '-axle-' + axleIndex,
          { height: width * 1.08, diameter: 0.075, tessellation: 8 },
          this.scene,
        ),
        root,
        this.iron,
        this.shadows,
      );
      axle.position.set(0, radius, z);
      axle.rotation.z = Math.PI / 2;
      meshes.push(axle);
      for (const side of [-1, 1]) {
        const wheelMount = new TransformNode(
          'vehicle-' + contact.vehicleId + '-wheel-mount-' + axleIndex + '-' + side,
          this.scene,
        );
        wheelMount.parent = root;
        wheelMount.position.set(side * width * 0.52, radius, z);
        wheelMount.rotation.z = Math.PI / 2;
        const wheelSpin = new TransformNode(
          'vehicle-' + contact.vehicleId + '-wheel-spin-' + axleIndex + '-' + side,
          this.scene,
        );
        wheelSpin.parent = wheelMount;
        const wheel = configure(
          MeshBuilder.CreateTorus(
            'vehicle-' + contact.vehicleId + '-wheel-' + axleIndex + '-' + side,
            { diameter: radius * 2, thickness: 0.075, tessellation: 20 },
            this.scene,
          ),
          wheelSpin,
          this.darkTimber,
          this.shadows,
        );
        meshes.push(wheel);
        wheelSpins.push(wheelSpin);
        for (let spokeIndex = 0; spokeIndex < 3; spokeIndex += 1) {
          const spoke = configure(
            MeshBuilder.CreateBox(
              'vehicle-' +
                contact.vehicleId +
                '-spoke-' +
                axleIndex +
                '-' +
                side +
                '-' +
                spokeIndex,
              { width: 0.035, height: 0.035, depth: radius * 1.65 },
              this.scene,
            ),
            wheelSpin,
            this.darkTimber,
            this.shadows,
          );
          spoke.rotation.y = (spokeIndex * Math.PI) / 3;
          meshes.push(spoke);
        }
      }
    }

    for (const side of [-1, 1]) {
      const rail = configure(
        MeshBuilder.CreateBox(
          'vehicle-' + contact.vehicleId + '-side-' + side,
          { width: 0.1, height: carriage ? 0.72 : 0.46, depth: length * 0.68 },
          this.scene,
        ),
        root,
        this.timber,
        this.shadows,
      );
      rail.position.set(side * width * 0.41, bedHeight + (carriage ? 0.39 : 0.26), 0);
      meshes.push(rail);
    }
    for (const z of [-length * 0.32, length * 0.32]) {
      const end = configure(
        MeshBuilder.CreateBox(
          'vehicle-' + contact.vehicleId + '-end-' + z,
          { width: width * 0.86, height: carriage ? 0.72 : 0.46, depth: 0.1 },
          this.scene,
        ),
        root,
        this.timber,
        this.shadows,
      );
      end.position.set(0, bedHeight + (carriage ? 0.39 : 0.26), z);
      meshes.push(end);
    }

    if (carriage) {
      const canopy = configure(
        MeshBuilder.CreateCylinder(
          'vehicle-' + contact.vehicleId + '-canopy',
          { height: width * 0.82, diameter: width * 0.76, tessellation: 12, arc: 0.5 },
          this.scene,
        ),
        root,
        this.cargo,
        this.shadows,
      );
      canopy.position.set(0, bedHeight + 1.05, -length * 0.03);
      canopy.rotation.z = Math.PI / 2;
      meshes.push(canopy);
      for (const [x, z] of [
        [-width * 0.18, -length * 0.08],
        [width * 0.18, length * 0.1],
      ] as const) {
        const chest = configure(
          MeshBuilder.CreateBox(
            'vehicle-' + contact.vehicleId + '-cargo-' + x + '-' + z,
            { width: width * 0.3, height: 0.28, depth: length * 0.22 },
            this.scene,
          ),
          root,
          this.cargo,
          this.shadows,
        );
        chest.position.set(x, bedHeight + 0.25, z);
        meshes.push(chest);
        cargo.push(chest);
      }
    } else {
      for (const [x, z] of [
        [-width * 0.2, -length * 0.11],
        [width * 0.2, length * 0.1],
      ] as const) {
        const bundle = configure(
          MeshBuilder.CreateCylinder(
            'vehicle-' + contact.vehicleId + '-cargo-' + x + '-' + z,
            { height: width * 0.34, diameter: 0.34, tessellation: 10 },
            this.scene,
          ),
          root,
          this.cargo,
          this.shadows,
        );
        bundle.position.set(x, bedHeight + 0.29, z);
        meshes.push(bundle);
        cargo.push(bundle);
      }
    }

    const shaftLength = Math.max(0.35, contact.body.hitchOffsetMeters - length * 0.36 - 0.7);
    const shafts = [-1, 1].map((side) => {
      const createSection = (part: string) =>
        configure(
          MeshBuilder.CreateBox(
            'vehicle-' + contact.vehicleId + '-shaft-' + part + side,
            { width: 0.05, height: 0.05, depth: 1 },
            this.scene,
          ),
          root,
          this.darkTimber,
          this.shadows,
        );
      const front = createSection('');
      const rear = createSection('rear-');
      // Seat the shaft in the underside of the 16 cm bed at both wheel heights.
      const anchor = new Vector3(side * width * 0.32, bedHeight - 0.08, length * 0.34);
      const parkedTip = anchor.add(new Vector3(0, 0, shaftLength));
      meshes.push(front, rear);
      return { front, rear, side, anchor, parkedTip };
    });
    return { root, meshes, wheelSpins, cargo, shafts, wheelAngle: 0 };
  }

  private poseVehicle(visual: VehicleVisual, contact: VehicleContact): void {
    visual.root.position.set(
      contact.positionMeters.x,
      contact.positionMeters.y,
      contact.positionMeters.z,
    );
    visual.root.rotation.y = contact.facingRadians;
    if (visual.lastPosition) {
      visual.wheelAngle +=
        Math.hypot(
          contact.positionMeters.x - visual.lastPosition.x,
          contact.positionMeters.z - visual.lastPosition.z,
        ) / Math.max(contact.body.wheelRadiusMeters, 0.01);
    }
    visual.lastPosition = { x: contact.positionMeters.x, z: contact.positionMeters.z };
    for (const wheelSpin of visual.wheelSpins) wheelSpin.rotation.y = visual.wheelAngle;
    const hasCargo = (contact.ownVehicleCondition?.cargoMassKilograms ?? 1) > 0;
    for (const mesh of visual.cargo) mesh.setEnabled(hasCargo);
    for (const mesh of visual.meshes) mesh.visibility = contact.status === 'intact' ? 1 : 0.58;
    visual.root.rotation.z = contact.status === 'intact' ? 0 : 0.09;
  }

  private updateMarker(contact: VehicleContact): void {
    let visual = this.lastSeen.get(contact.vehicleId);
    if (!visual) {
      const root = new TransformNode('vehicle-last-seen-' + contact.vehicleId, this.scene);
      root.parent = this.root;
      const ring = MeshBuilder.CreateTorus(
        'vehicle-last-seen-ring-' + contact.vehicleId,
        { diameter: Math.max(0.8, contact.body.widthMeters), thickness: 0.055, tessellation: 24 },
        this.scene,
      );
      ring.parent = root;
      ring.material = this.marker;
      ring.isPickable = false;
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.035;
      visual = { root, meshes: [ring] };
      this.lastSeen.set(contact.vehicleId, visual);
    }
    visual.root.position.set(
      contact.positionMeters.x,
      contact.positionMeters.y,
      contact.positionMeters.z,
    );
    visual.root.rotation.y = contact.facingRadians;
  }

  private removeVehicle(id: string): void {
    const visual = this.vehicles.get(id);
    if (!visual) return;
    for (const mesh of visual.meshes) {
      this.shadows.removeShadowCaster(mesh);
      mesh.dispose(false, true);
    }
    visual.root.dispose(false, false);
    this.vehicles.delete(id);
  }

  private removeMarker(id: string): void {
    const visual = this.lastSeen.get(id);
    if (!visual) return;
    for (const mesh of visual.meshes) mesh.dispose(false, true);
    visual.root.dispose(false, false);
    this.lastSeen.delete(id);
  }
}
