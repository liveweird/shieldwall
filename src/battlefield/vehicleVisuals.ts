import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  type AssetContainer,
  type Observer,
} from '@babylonjs/core';
import type {
  AnimalContact,
  HarnessAssociation,
  VehicleContact,
} from '../../packages/contracts/src/index.js';
import { loadWarriorContainer } from './warriorRig.js';

type VehicleDetail = 'high' | 'low';
const VEHICLE_INSPECTION_METERS = 12;
const VEHICLE_FORMATION_METERS = 15;
const SHAFT_NAMES = ['Shaft.L', 'Shaft.R'] as const;
const FITTED_VEHICLES = {
  'cart-v1': {
    asset: 'two-wheeled-cart',
    meshTag: 'cart',
    body: 'CartBody',
    wheels: ['Wheel.L', 'Wheel.R'],
    floorHeight: 0.59,
    cargo: [
      [-0.23, -0.53],
      [0.23, 0.02],
    ],
  },
  'carriage-v1': {
    asset: 'four-wheeled-carriage',
    meshTag: 'carriage',
    body: 'CarriageBody',
    wheels: ['Wheel.Front.L', 'Wheel.Front.R', 'Wheel.Rear.L', 'Wheel.Rear.R'],
    floorHeight: 0.8,
    cargo: [
      [-0.235, -0.72],
      [0.235, -0.09],
    ],
  },
} as const;
type FittedVehicleArt = (typeof FITTED_VEHICLES)[VehicleContact['profileId']];

function vehicleAssetPath(art: FittedVehicleArt, detail: VehicleDetail): string {
  return `/assets/${art.asset}${detail === 'low' ? '-low' : ''}.glb`;
}

interface LoadedVehicle {
  container: AssetContainer;
  parts: ReadonlyMap<string, Mesh>;
}

interface FittedVehicle {
  detail: VehicleDetail;
  meshes: Mesh[];
  wheels: Mesh[];
  shafts: VehicleShaft[];
}

interface VehicleShaft {
  front: Mesh;
  rear: Mesh;
  side: number;
  anchor: Vector3;
  parkedTip: Vector3;
  /** Position of the mesh origin on its local zero-to-one pole span. */
  origin: number;
}

interface VehicleVisual {
  root: TransformNode;
  meshes: Mesh[];
  wheelSpins: TransformNode[];
  cargo: Mesh[];
  shafts: VehicleShaft[];
  fitted?: FittedVehicle;
  contact: VehicleContact;
  hitch?: { horse: AnimalContact; bobMeters: number };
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

function poseShaftSection(
  mesh: Mesh,
  start: Vector3,
  end: Vector3,
  origin: number,
  overlap = 0,
): void {
  const delta = end.subtract(start);
  Vector3.LerpToRef(start, end, origin, mesh.position);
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
  for (const { front, rear, side, anchor, origin } of visual.fitted?.shafts ?? visual.shafts) {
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
      poseShaftSection(rear, anchor, bend, 0.5, 0.025);
      poseShaftSection(front, bend, tip, origin);
    } else poseShaftSection(front, anchor, tip, origin);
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
  private readonly fittedAssets = new Map<string, LoadedVehicle | undefined>();
  private readonly assetRequest = new AbortController();
  private readonly beforeRender: Observer<Scene>;

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
    onVehicleArtChange?: () => void,
  ) {
    this.root = new TransformNode('observed-draft-vehicles', scene);
    this.timber = createMaterial(scene, 'vehicle-oak', new Color3(0.39, 0.22, 0.095));
    this.darkTimber = createMaterial(scene, 'vehicle-dark-oak', new Color3(0.2, 0.105, 0.045));
    this.iron = createMaterial(scene, 'vehicle-iron', new Color3(0.12, 0.13, 0.13));
    this.cargo = createMaterial(scene, 'vehicle-cargo', new Color3(0.48, 0.39, 0.24));
    this.marker = createMaterial(scene, 'vehicle-last-seen', new Color3(0.76, 0.54, 0.23));
    this.marker.emissiveColor = new Color3(0.18, 0.1, 0.025);
    this.beforeRender = this.scene.onBeforeRenderObservable.add(() => {
      if (this.updateVehicleDetails()) onVehicleArtChange?.();
    });
  }

  hasFittedCart(vehicleId: string): boolean {
    return this.vehicles.get(vehicleId)?.fitted !== undefined;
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
        const horse = teams.get(contact.vehicleId);
        visual.contact = contact;
        visual.hitch = horse && { horse, bobMeters: horseBobMeters(horse.entityId) };
        this.poseVehicle(visual);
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
    this.scene.onBeforeRenderObservable.remove(this.beforeRender);
    this.assetRequest.abort();
    for (const id of [...this.vehicles.keys()]) this.removeVehicle(id);
    for (const id of [...this.lastSeen.keys()]) this.removeMarker(id);
    for (const asset of this.fittedAssets.values()) asset?.container.dispose();
    this.fittedAssets.clear();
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
      return { front, rear, side, anchor, parkedTip, origin: 0.5 };
    });
    return { root, meshes, wheelSpins, cargo, shafts, contact, wheelAngle: 0 };
  }

  private poseVehicle(visual: VehicleVisual): void {
    const { contact, hitch, fitted } = visual;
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
    for (const wheel of fitted?.wheels ?? []) wheel.rotation.x = visual.wheelAngle;
    const hasCargo = (contact.ownVehicleCondition?.cargoMassKilograms ?? 1) > 0;
    for (const mesh of visual.cargo) mesh.setEnabled(hasCargo);
    const intact = contact.status === 'intact';
    for (const mesh of visual.meshes) mesh.visibility = intact ? 1 : 0.58;
    for (const mesh of fitted?.meshes ?? []) mesh.visibility = intact ? 1 : 0.58;
    visual.root.rotation.z = intact ? 0 : 0.09;
    if (intact && hitch && coupleShafts(visual, contact, hitch.horse, hitch.bobMeters)) return;
    for (const { rear, front, anchor, parkedTip, origin } of fitted?.shafts ?? visual.shafts) {
      rear.setEnabled(false);
      poseShaftSection(front, anchor, parkedTip, origin);
    }
  }

  private async loadVehicle(path: string, art: FittedVehicleArt): Promise<void> {
    this.fittedAssets.set(path, undefined);
    const signal = this.assetRequest.signal;
    try {
      const response = await fetch(path, { signal });
      if (!response.ok) return;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (signal.aborted) return;
      const container = await loadWarriorContainer(bytes, this.scene);
      const meshes = container.meshes.filter((mesh) => mesh.getTotalVertices() > 0);
      const names = [art.body, ...art.wheels, ...SHAFT_NAMES];
      const parts = new Map<string, Mesh>();
      for (const name of names) {
        const mesh = meshes.find((part) => part.name === name);
        if (mesh instanceof Mesh && !mesh.skeleton) parts.set(name, mesh);
      }
      if (signal.aborted || meshes.length !== names.length || parts.size !== names.length) {
        container.dispose();
        return;
      }
      this.fittedAssets.set(path, { container, parts });
    } catch {
      // Keep stock or the other detail level when the request or GLB fails.
    }
  }

  private updateVehicleDetails(): boolean {
    const camera = this.scene.activeCamera;
    if (!camera) return false;
    let changed = false;
    let activated = false;
    for (const visual of this.vehicles.values()) {
      const art = FITTED_VEHICLES[visual.contact.profileId];
      const threshold =
        visual.fitted?.detail === 'high' ? VEHICLE_FORMATION_METERS : VEHICLE_INSPECTION_METERS;
      const preferred =
        Vector3.DistanceSquared(camera.globalPosition, visual.root.position) <= threshold ** 2
          ? 'high'
          : 'low';
      const preferredPath = vehicleAssetPath(art, preferred);
      if (!this.fittedAssets.has(preferredPath)) void this.loadVehicle(preferredPath, art);
      const alternate = preferred === 'high' ? 'low' : 'high';
      const preferredAsset = this.fittedAssets.get(preferredPath);
      const detail = preferredAsset ? preferred : alternate;
      const asset = preferredAsset ?? this.fittedAssets.get(vehicleAssetPath(art, alternate));
      if (asset && visual.fitted?.detail !== detail) {
        activated ||= visual.fitted === undefined;
        this.fitVehicle(visual, detail, asset, art);
        this.poseVehicle(visual);
        changed = true;
      }
    }
    if (changed) this.shadows.getShadowMap()?.resetRefreshCounter();
    return activated;
  }

  private fitVehicle(
    visual: VehicleVisual,
    detail: VehicleDetail,
    asset: LoadedVehicle,
    art: FittedVehicleArt,
  ): void {
    this.removeFittedVehicle(visual);
    const prefix = `vehicle-${visual.contact.vehicleId}-${art.meshTag}-${detail}-`;
    const parts = new Map<string, Mesh>();
    for (const [name, source] of asset.parts) {
      const mesh = source.clone(prefix + name, visual.root, true);
      mesh.rotationQuaternion = null;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.receiveShadows = true;
      this.shadows.addShadowCaster(mesh, false);
      parts.set(name, mesh);
    }
    // Keep the cargo and the short shaft section used when a hitch sits off-centre.
    for (const mesh of visual.meshes) {
      if (visual.cargo.includes(mesh) || visual.shafts.some(({ rear }) => rear === mesh)) continue;
      mesh.setEnabled(false);
      this.shadows.removeShadowCaster(mesh, false);
    }
    for (const [index, cargo] of visual.cargo.entries()) {
      const [x, z] = art.cargo[index];
      const { minimum } = cargo.getBoundingInfo().boundingBox;
      cargo.position.set(x, art.floorHeight - minimum.y, z);
    }
    const shafts = visual.shafts.map(({ rear, side }) => {
      const name = side === 1 ? 'Shaft.L' : 'Shaft.R';
      const source = asset.parts.get(name)!;
      // The GLB nodes give the parked pose. Each mesh starts at its local
      // origin and reaches the matching tug loop at local Z = 1.
      const parked = Matrix.Compose(
        source.scaling,
        source.rotationQuaternion ?? Quaternion.FromEulerVector(source.rotation),
        source.position,
      );
      return {
        front: parts.get(name)!,
        rear,
        side,
        anchor: source.position.clone(),
        parkedTip: Vector3.TransformCoordinates(new Vector3(0, 0, 1), parked),
        origin: 0,
      };
    });
    visual.fitted = {
      detail,
      meshes: [...parts.values()],
      wheels: art.wheels.map((name) => parts.get(name)!),
      shafts,
    };
  }

  private removeFittedVehicle(visual: VehicleVisual): void {
    for (const mesh of visual.fitted?.meshes ?? []) {
      this.shadows.removeShadowCaster(mesh, false);
      mesh.dispose(false, false);
    }
    visual.fitted = undefined;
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
    this.removeFittedVehicle(visual);
    for (const mesh of visual.meshes) {
      this.shadows.removeShadowCaster(mesh);
      // Stock materials are shared with other vehicles.
      mesh.dispose(false, false);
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
