import {
  Color3,
  Mesh,
  MeshBuilder,
  Node,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
  type Geometry,
  type Scene,
} from '@babylonjs/core';
import type { MeleeWeaponProfile } from '../../packages/contracts/src/index.js';
import norse from '../../packages/simulation/src/equipmentMeasurements.json';
import frankish from '../../packages/simulation/src/frankishEquipmentMeasurements.json';

interface FittedWarriorGear {
  rootNodes: readonly Node[];
  prefix: string;
  culture: 'norse' | 'frankish';
  faction: 'reed' | 'hill';
  weaponKind: MeleeWeaponProfile['kind'] | undefined;
  ranged: boolean;
  shield: boolean;
}

interface GearMaterials {
  wood: StandardMaterial;
  leather: StandardMaterial;
  iron: StandardMaterial;
  linen: StandardMaterial;
  reed: StandardMaterial;
  hill: StandardMaterial;
}

const gearMaterials = new WeakMap<Scene, GearMaterials>();
const frankishGeometry = new WeakMap<Geometry, Geometry>();
const stowedSpears = new WeakMap<Scene, Map<FittedWarriorGear['culture'], Mesh>>();
const weaponNodes = { axe: 'Axe', dagger: 'Dagger', spear: 'Spear', sword: 'Sword' } as const;

function materialsFor(scene: Scene): GearMaterials {
  const cached = gearMaterials.get(scene);
  if (cached) return cached;
  const make = (name: string, r: number, g: number, b: number, metal = false) => {
    const material = new StandardMaterial('warrior-gear-' + name, scene);
    material.diffuseColor = new Color3(r, g, b);
    material.specularColor.setAll(metal ? 0.25 : 0.055);
    material.specularPower = metal ? 24 : 8;
    return material;
  };
  const materials = {
    wood: make('wood', 0.35, 0.21, 0.11),
    leather: make('leather', 0.24, 0.13, 0.075),
    iron: make('iron', 0.38, 0.4, 0.39, true),
    linen: make('linen', 0.68, 0.62, 0.48),
    reed: make('reed', 0.26, 0.35, 0.23),
    hill: make('hill', 0.47, 0.18, 0.115),
  };
  gearMaterials.set(scene, materials);
  return materials;
}

type Point = [number, number, number];

function tube(
  parent: TransformNode,
  name: string,
  path: Point[],
  radius: number,
  material: StandardMaterial,
): void {
  const mesh = MeshBuilder.CreateTube(
    name,
    {
      path: path.map(([x, y, z]) => new Vector3(x, y, z)),
      radius,
      tessellation: 6,
      cap: Mesh.CAP_ALL,
    },
    parent.getScene(),
  );
  mesh.material = material;
  mesh.parent = parent;
}

function disc(
  parent: TransformNode,
  name: string,
  at: Point,
  height: number,
  diameter: number,
  material: StandardMaterial,
  diameterTop = diameter,
  facingForward = false,
): void {
  const mesh = MeshBuilder.CreateCylinder(
    name,
    { height, diameterBottom: diameter, diameterTop, tessellation: facingForward ? 24 : 8 },
    parent.getScene(),
  );
  mesh.position.set(...at);
  if (facingForward) mesh.rotation.x = Math.PI / 2;
  mesh.material = material;
  mesh.parent = parent;
}

function blade(
  parent: TransformNode,
  from: number,
  to: number,
  width: number,
  depth: number,
  material: StandardMaterial,
): void {
  // A flattened diamond holds its silhouette at the formation camera.
  const length = to - from;
  const mesa = from + length * 0.36;
  const positions = [
    0,
    from,
    0,
    -width / 2,
    mesa,
    0,
    0,
    mesa,
    -depth / 2,
    width / 2,
    mesa,
    0,
    0,
    mesa,
    depth / 2,
    0,
    to,
    0,
  ];
  const indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4];
  if (parent.getScene().useRightHandedSystem) indices.reverse();
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh('warrior-gear-blade', parent.getScene());
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = Array<number>((positions.length / 3) * 2).fill(0);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.parent = parent;
}

function addMeleeWeapon(
  anchor: TransformNode,
  kind: MeleeWeaponProfile['kind'],
  culture: FittedWarriorGear['culture'],
  materials: GearMaterials,
): void {
  const kit = culture === 'frankish' ? { ...norse, ...frankish } : norse;
  const shape = kit[kind];
  const tip = shape.reachMeters;
  const butt = tip - shape.lengthMeters;
  const heel = tip - shape.headLengthMeters;
  const { iron, wood, leather } = materials;

  if (kind === 'spear') {
    tube(
      anchor,
      'warrior-gear-shaft',
      [
        [0, butt, 0],
        [0, heel + 0.03, 0],
      ],
      0.017,
      wood,
    );
    disc(anchor, 'warrior-gear-socket', [0, heel + 0.02, 0], 0.055, 0.05, iron, 0.037);
    blade(anchor, heel, tip, 0.092, 0.031, iron);
  } else if (kind === 'axe') {
    tube(
      anchor,
      'warrior-gear-haft',
      [
        [0, butt, 0],
        [0, tip, 0],
      ],
      0.024,
      wood,
    );
    const head = MeshBuilder.CreateBox(
      'warrior-gear-axe-head',
      { width: shape.headLengthMeters, height: 0.16, depth: 0.043 },
      anchor.getScene(),
    );
    head.position.set(shape.headLengthMeters * 0.35, tip - 0.09, 0);
    head.rotation.z = -0.16;
    head.material = iron;
    head.parent = anchor;
  } else {
    const dagger = kind === 'dagger';
    const width = dagger ? 0.054 : 0.063;
    const point = Math.min(0.13, shape.headLengthMeters * 0.4);
    if (!dagger) {
      const strip = MeshBuilder.CreateBox(
        'warrior-gear-blade-body',
        { width, height: shape.headLengthMeters - point, depth: 0.021 },
        anchor.getScene(),
      );
      strip.position.y = (heel + tip - point) / 2;
      strip.material = iron;
      strip.parent = anchor;
    }
    blade(anchor, dagger ? heel : tip - point * 1.15, tip, width, 0.024, iron);
    tube(
      anchor,
      'warrior-gear-hilt',
      [
        [0, butt + 0.014, 0],
        [0, heel, 0],
      ],
      0.022,
      leather,
    );
    tube(
      anchor,
      'warrior-gear-crossguard',
      [
        [-width, heel, 0],
        [width, heel, 0],
      ],
      0.014,
      iron,
    );
    disc(anchor, 'warrior-gear-pommel', [0, butt + 0.014, 0], 0.028, 0.057, iron);
  }
}

function addShield(
  anchor: TransformNode,
  culture: FittedWarriorGear['culture'],
  faction: FittedWarriorGear['faction'],
  { iron, [faction]: paint }: GearMaterials,
): void {
  const { diameterMeters: diameter, boardThicknessMeters: thickness } = (
    culture === 'frankish' ? frankish : norse
  ).roundShield;
  disc(
    anchor,
    'warrior-gear-shield-rim',
    [0, 0, 0.082],
    thickness * 2,
    diameter,
    iron,
    diameter,
    true,
  );
  disc(
    anchor,
    'warrior-gear-shield-board',
    [0, 0, 0.087],
    thickness,
    diameter - 0.028,
    paint,
    diameter - 0.028,
    true,
  );
  disc(anchor, 'warrior-gear-shield-boss', [0, 0, 0.109], 0.049, 0.18, iron, 0.12, true);
}

function addBow(anchor: TransformNode, { wood, linen }: GearMaterials): void {
  const half = norse.selfBow.lengthMeters / 2;
  tube(
    anchor,
    'warrior-gear-stave',
    [
      [0.2, -half, 0],
      [0.07, -half * 0.65, 0],
      [0, 0, 0],
      [0.07, half * 0.65, 0],
      [0.2, half, 0],
    ],
    0.017,
    wood,
  );
  tube(
    anchor,
    'warrior-gear-string',
    [
      [0.2, -half, 0],
      [0.2, half, 0],
    ],
    0.003,
    linen,
  );
}

function addQuiver(anchor: TransformNode, { leather, wood }: GearMaterials): void {
  anchor.position.set(0.25, -0.12, -0.23);
  anchor.rotation.z = -0.39;
  disc(anchor, 'warrior-gear-quiver-case', [0, 0, 0], 0.63, 0.12, leather, 0.15);
  for (const x of [-0.037, 0, 0.039]) {
    const tip = 0.45 + x * 1.25;
    tube(
      anchor,
      'warrior-gear-quiver-arrow',
      [
        [x, -0.22, 0],
        [x, tip, 0],
      ],
      0.004,
      wood,
    );
  }
}

export function createStowedSpear(
  root: TransformNode,
  culture: FittedWarriorGear['culture'],
): Mesh {
  const scene = root.getScene();
  let templates = stowedSpears.get(scene);
  if (!templates) {
    templates = new Map();
    stowedSpears.set(scene, templates);
  }
  let template = templates.get(culture);
  if (!template) {
    const anchor = new TransformNode('stowed-spear-anchor', scene);
    // The butt sits to the right of the hip, clear of the stowed shield.
    anchor.position.set(0.23, 0.65, -0.49);
    anchor.rotation.z = 0.46;
    addMeleeWeapon(anchor, 'spear', culture, materialsFor(scene));
    const pieces = anchor.getChildMeshes().filter((mesh): mesh is Mesh => mesh instanceof Mesh);
    const merged = Mesh.MergeMeshes(pieces, true, true, undefined, false, true);
    anchor.dispose();
    if (!merged) throw new Error('Unable to build stowed spear');
    template = merged;
    template.setEnabled(false);
    templates.set(culture, template);
  }
  const spear = template.clone('stowed-spear', root);
  spear.setEnabled(true);
  return spear;
}

function resizeFittedItem(
  items: readonly Node[],
  grip: TransformNode,
  factor: number,
  spear = false,
): void {
  const meshes = new Set(items.flatMap((item) => [item, ...item.getDescendants(false)]));
  for (const asset of meshes) {
    if (!(asset instanceof Mesh) || !asset.geometry) continue;
    const geometry = asset.geometry;
    const cached = frankishGeometry.get(geometry);
    if (cached && !cached.isDisposed()) {
      if (cached !== geometry) cached.applyToMesh(asset);
      continue;
    }
    const source = geometry.getVerticesData(VertexBuffer.PositionKind);
    if (!source) continue;
    grip.computeWorldMatrix(true);
    const transform = asset.computeWorldMatrix(true).clone().invert();
    const pivot = Vector3.TransformCoordinates(grip.getAbsolutePosition(), transform);
    const positions = Float32Array.from(source);
    // Fitted pikes are vertical in their bind pose. Keep the shaft diameter
    // and retain the hand's grip while fitting the shorter Frankish head.
    let refitHeight = (height: number) => height;
    if (spear) {
      let tip = -Infinity;
      let butt = Infinity;
      for (let i = 1; i < positions.length; i += 3) {
        tip = Math.max(tip, positions[i]);
        butt = Math.min(butt, positions[i]);
      }
      const heel = tip - norse.spear.headLengthMeters;
      // The supplied sculptures carry the shaft near its midpoint. Frankish
      // reach is measured from the hand, so fit each side of the grip separately.
      const fittedTip = pivot.y + frankish.spear.reachMeters;
      const fittedHeel = fittedTip - frankish.spear.headLengthMeters;
      // The shaft ends above and below the palm meet the sculpted fist.
      // Keep that entire band fixed, including the reduced meshes' seam rings.
      const upper = pivot.y + 0.18;
      const lower = pivot.y - 0.18;
      const shaftScale = (fittedHeel - upper) / (heel - upper);
      const buttScale = (lower - (fittedTip - frankish.spear.lengthMeters)) / (lower - butt);
      const headScale = frankish.spear.headLengthMeters / norse.spear.headLengthMeters;
      refitHeight = (height) => {
        if (height >= heel) return fittedTip + (height - tip) * headScale;
        if (height > upper) return upper + (height - upper) * shaftScale;
        if (height < lower) return lower + (height - lower) * buttScale;
        return height;
      };
    }
    for (let i = 0; i < positions.length; i += 3) {
      if (spear) {
        positions[i + 1] = refitHeight(positions[i + 1]);
      } else {
        const x = positions[i] - pivot.x;
        const y = positions[i + 1] - pivot.y;
        const z = positions[i + 2] - pivot.z;
        // Keep the sword hilt and the back of the shield joined to the fingers.
        const blend = Math.min(1, Math.max(0, (Math.hypot(x, y, z) - 0.15) / 0.15));
        const scale = 1 + (factor - 1) * blend;
        positions[i] = pivot.x + x * scale;
        positions[i + 1] = pivot.y + y * scale;
        positions[i + 2] = pivot.z + z * scale;
      }
    }
    const variant = geometry.copy(geometry.id + '-frankish');
    variant.setVerticesData(VertexBuffer.PositionKind, positions);
    frankishGeometry.set(geometry, variant);
    frankishGeometry.set(variant, variant);
    variant.applyToMesh(asset);
  }
}

export function adaptFittedWarriorGear({
  rootNodes,
  prefix,
  culture,
  faction,
  weaponKind,
  ranged,
  shield,
}: FittedWarriorGear): void {
  const nodes = rootNodes.flatMap((node) => [node, ...node.getDescendants(false)]);
  const named = new Map<string, Node[]>();
  for (const node of nodes) {
    const name = node.name.slice(prefix.length);
    const matches = named.get(name);
    if (matches) matches.push(node);
    else named.set(name, [node]);
  }
  const joint = (name: string) =>
    named.get(name)?.find((node): node is TransformNode => node instanceof TransformNode);
  const right = joint('Hand.R');
  const left = joint('Hand.L');
  const chest = joint('Chest');

  const ensure = (
    name: string,
    parent: TransformNode | undefined,
    build: (anchor: TransformNode, materials: GearMaterials) => void,
    frankishScale = 1,
  ) => {
    if (!parent) return;
    const existing = named.get(name);
    if (existing) {
      if (culture === 'frankish' && frankishScale !== 1)
        resizeFittedItem(existing, parent, frankishScale, name === 'Spear');
      return;
    }
    const scene = parent.getScene();
    const anchor = new TransformNode(prefix + name, scene);
    anchor.parent = parent;
    build(anchor, materialsFor(scene));
  };

  if (weaponKind) {
    const scale =
      weaponKind === 'spear' || weaponKind === 'sword'
        ? frankish[weaponKind].lengthMeters / norse[weaponKind].lengthMeters
        : 1;
    ensure(
      weaponNodes[weaponKind],
      right,
      (anchor, materials) => addMeleeWeapon(anchor, weaponKind, culture, materials),
      scale,
    );
  }

  if (shield) {
    const scale = frankish.roundShield.diameterMeters / norse.roundShield.diameterMeters;
    ensure(
      'Shield',
      left,
      (anchor, materials) => addShield(anchor, culture, faction, materials),
      scale,
    );
    // A fitted back shield is weighted to the chest. For a
    // body without one the scene provides measured stowed equipment.
    const stowed = named.get('StowedShield');
    if (culture === 'frankish' && stowed && chest) resizeFittedItem(stowed, chest, scale);
  }
  if (ranged) {
    ensure('Bow', left, addBow);
    ensure('Quiver', chest, addQuiver);
  }
}
