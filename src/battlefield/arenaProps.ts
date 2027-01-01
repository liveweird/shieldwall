import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  VertexData,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';

type Point = readonly [number, number, number];
type Bounds = ArenaObstacle['boundsMeters'];

export interface PropFace {
  readonly span: number;
  point(along: number, elevation: number, inset: number): Point;
}

export interface PropGeometry {
  readonly positions: number[];
  readonly indices: number[];
  readonly colors: number[];
}

export function propGeometry(): PropGeometry {
  return { positions: [], indices: [], colors: [] };
}

export function propFaces({ minX, maxX, minZ, maxZ }: Bounds): readonly PropFace[] {
  return [
    { span: maxX - minX, point: (u, y, inset) => [minX + u, y, minZ + inset] },
    { span: maxZ - minZ, point: (u, y, inset) => [maxX - inset, y, minZ + u] },
    { span: maxX - minX, point: (u, y, inset) => [maxX - u, y, maxZ - inset] },
    { span: maxZ - minZ, point: (u, y, inset) => [minX + inset, y, maxZ - u] },
  ];
}

export function addPropQuad(
  data: PropGeometry,
  a: Point,
  b: Point,
  c: Point,
  d: Point,
  color: Color3,
): void {
  const first = data.positions.length / 3;
  data.positions.push(...a, ...b, ...c, ...d);
  data.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  for (let vertex = 0; vertex < 4; vertex += 1) data.colors.push(color.r, color.g, color.b, 1);
}

export function addPropPanel(
  data: PropGeometry,
  face: PropFace,
  left: number,
  right: number,
  bottom: number,
  top: number,
  inset: number,
  color: Color3,
): void {
  addPropQuad(
    data,
    face.point(left, bottom, inset),
    face.point(right, bottom, inset),
    face.point(right, top, inset),
    face.point(left, top, inset),
    color,
  );
}

export function addPropTop(data: PropGeometry, bounds: Bounds, y: number, color: Color3) {
  const { minX, maxX, minZ, maxZ } = bounds;
  addPropQuad(data, [minX, y, minZ], [maxX, y, minZ], [maxX, y, maxZ], [minX, y, maxZ], color);
}

export function propShade(seed: number, row: number, column: number): number {
  const hash = Math.imul(seed + row * 137 + column * 197, 0x45d9f3b);
  return 0.76 + (((hash ^ (hash >>> 16)) & 255) / 255) * 0.35;
}

export function addStoneCourses(
  data: PropGeometry,
  face: PropFace,
  base: number,
  height: number,
  rows: number,
  inset: number,
  stone: Color3,
  seed: number,
): void {
  const joint = Math.min(0.018, height / (rows * 6));
  addPropPanel(data, face, 0, face.span, base, base + height, inset + 0.01, stone.scale(0.66));
  const columns = Math.max(2, Math.ceil(face.span / 0.53));
  for (let row = 0; row < rows; row += 1) {
    const bottom = base + (row * height) / rows;
    const top = base + ((row + 1) * height) / rows;
    for (let column = 0; column <= columns; column += 1) {
      const offset = (row % 2) * 0.45 - 0.45;
      const left = Math.max(0, ((column + offset) * face.span) / columns);
      const right = Math.min(face.span, ((column + 1 + offset) * face.span) / columns);
      if (right - left <= 2 * joint) continue;
      addPropPanel(
        data,
        face,
        left + joint,
        right - joint,
        bottom + joint * 0.45,
        top - joint * 0.45,
        inset,
        stone.scale(propShade(seed, row, column)),
      );
    }
  }
}

export function createPropMesh(
  scene: Scene,
  root: TransformNode,
  name: string,
  data: PropGeometry,
): Mesh {
  const mesh = new Mesh(name, scene);
  const normals: number[] = [];
  VertexData.ComputeNormals(data.positions, data.indices, normals);
  const geometry = new VertexData();
  geometry.positions = data.positions;
  geometry.indices = data.indices;
  geometry.normals = normals;
  geometry.colors = data.colors;
  geometry.applyToMesh(mesh);
  const material = new StandardMaterial(`${name}-material`, scene);
  material.diffuseColor = Color3.White();
  material.specularColor = new Color3(0.025, 0.023, 0.018);
  material.roughness = 0.96;
  material.backFaceCulling = false;
  mesh.parent = root;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  mesh.receiveShadows = true;
  return mesh;
}

export function createPropCollider(
  scene: Scene,
  root: TransformNode,
  obstacle: ArenaObstacle,
): Mesh {
  const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const height = obstacle.heightMeters;
  const mesh = MeshBuilder.CreateBox(
    `obstacle-${obstacle.obstacleId}`,
    { width, depth, height },
    scene,
  );
  mesh.position.set(
    (minX + maxX) / 2,
    (obstacle.baseElevationMeters ?? 0) + height / 2,
    (minZ + maxZ) / 2,
  );
  mesh.parent = root;
  mesh.visibility = 0;
  mesh.isPickable = true;
  mesh.checkCollisions = true;
  return mesh;
}

function addPalisadeFace(
  data: PropGeometry,
  face: PropFace,
  base: number,
  height: number,
  seed: number,
): void {
  const oak = new Color3(0.44, 0.34, 0.23);
  const seam = new Color3(0.26, 0.2, 0.14);
  const boards = Math.max(1, Math.ceil(face.span / 0.52));
  const railBottom = base + height * 0.66;
  const railTop = base + height * 0.72;
  addPropPanel(data, face, 0, face.span, railBottom, railTop, 0, oak.scale(0.78));
  for (let column = 0; column < boards; column += 1) {
    const left = (column * face.span) / boards;
    const right = ((column + 1) * face.span) / boards;
    const joint = Math.min(0.026, (right - left) * 0.09);
    const post = column === 0 || column === boards - 1 || column % 7 === 0;
    const color = oak.scale(propShade(seed, 0, column) * (post ? 0.84 : 1));
    addPropPanel(data, face, left, left + joint, base, railBottom, 0, seam);
    addPropPanel(data, face, left + joint, right, base, railBottom, 0, color);
    addPropPanel(data, face, left, left + joint, railTop, base + height, 0, seam);
    addPropPanel(data, face, left + joint, right, railTop, base + height, 0, color.scale(1.08));
  }
}

/** Closed, plank-faced timber volumes retain the full movement and projectile cover envelope. */
export function createTimberBarrierArt(
  scene: Scene,
  root: TransformNode,
  obstacle: ArenaObstacle,
  variant: 'fence' | 'barricade' | 'gate' | 'palisade' = 'fence',
): Mesh {
  const data = propGeometry();
  const base = obstacle.baseElevationMeters ?? 0;
  const height = obstacle.heightMeters;
  const oak = new Color3(0.41, 0.29, 0.17);
  const seam = new Color3(0.23, 0.15, 0.09);
  const iron = new Color3(0.16, 0.16, 0.14);
  const { minX, minZ } = obstacle.boundsMeters;
  const seed = Math.round(minX * 100) * 31 + Math.round(minZ * 100) * 53;
  for (const [side, face] of propFaces(obstacle.boundsMeters).entries()) {
    if (variant === 'palisade') {
      addPalisadeFace(data, face, base, height, seed + side);
      continue;
    }
    const boards = Math.max(1, Math.ceil(face.span / 0.32));
    const rows = 12;
    for (let column = 0; column < boards; column += 1) {
      const left = (column * face.span) / boards;
      const right = ((column + 1) * face.span) / boards;
      const edge = Math.min(0.017, (right - left) * 0.12);
      for (let row = 0; row < rows; row += 1) {
        const bottom = base + (row * height) / rows;
        const top = base + ((row + 1) * height) / rows;
        const rail = row === 2 || row === 8;
        const post =
          column === 0 || column === boards - 1 || (variant === 'fence' && column % 7 === 0);
        const panelX = ((column + 0.5) / boards) * 2 - 1;
        const panelY = ((row + 0.5) / rows) * 2 - 1;
        const brace = variant !== 'fence' && Math.abs(Math.abs(panelX) - Math.abs(panelY)) < 0.15;
        const board = oak.scale(propShade(column + side * 3, 0, 0) * (0.79 + row * 0.022));
        const band = variant === 'gate' && rail && (column < 3 || column >= boards - 3);
        const color = band ? iron : brace || post || rail ? oak.scale(0.72) : board;
        addPropPanel(data, face, left, left + edge, bottom, top, 0, rail || post ? color : seam);
        addPropPanel(data, face, left + edge, right, bottom, top, 0, color);
      }
    }
  }
  addPropTop(
    data,
    obstacle.boundsMeters,
    base + height,
    oak.scale(variant === 'palisade' ? 0.91 : 1.05),
  );
  addPropTop(data, obstacle.boundsMeters, base, seam);
  const mesh = createPropMesh(scene, root, `obstacle-${obstacle.obstacleId}`, data);
  mesh.isPickable = true;
  mesh.checkCollisions = true;
  return mesh;
}

/** Square stone curb, shaft and cover boards fitted within an observed well obstacle. */
export function createStoneWellArt(
  scene: Scene,
  root: TransformNode,
  obstacle: ArenaObstacle,
  cover: 'open' | 'closed' = 'open',
): { collider: Mesh; decoration: Mesh } {
  const data = propGeometry();
  const outer = obstacle.boundsMeters;
  const base = obstacle.baseElevationMeters ?? 0;
  const height = obstacle.heightMeters;
  const stone = new Color3(0.46, 0.43, 0.37);
  const rim = Math.min(outer.maxX - outer.minX, outer.maxZ - outer.minZ) * 0.24;
  const inner = {
    minX: outer.minX + rim,
    maxX: outer.maxX - rim,
    minZ: outer.minZ + rim,
    maxZ: outer.maxZ - rim,
  };
  for (const [side, face] of propFaces(outer).entries()) {
    addStoneCourses(data, face, base, height, 4, 0, stone, side + 31);
  }
  if (cover === 'open') {
    for (const face of propFaces(inner)) {
      addPropPanel(data, face, 0, face.span, base, base + height, 0, stone.scale(0.49));
    }
    addPropTop(data, inner, base + height * 0.27, new Color3(0.065, 0.11, 0.12));
  }
  const cap = base + height;
  const capstones = [
    { ...outer, maxZ: inner.minZ },
    { ...outer, minZ: inner.maxZ },
    { minX: outer.minX, maxX: inner.minX, minZ: inner.minZ, maxZ: inner.maxZ },
    { minX: inner.maxX, maxX: outer.maxX, minZ: inner.minZ, maxZ: inner.maxZ },
  ];
  for (const [index, section] of capstones.entries()) {
    addPropTop(data, section, cap, stone.scale(1.08 * propShade(31, 5, index)));
  }
  const boardDepth = (inner.maxZ - inner.minZ) / 7;
  const boardCount = cover === 'closed' ? 7 : 3;
  for (let board = 0; board < boardCount; board += 1) {
    addPropTop(
      data,
      {
        ...inner,
        minZ: inner.minZ + board * boardDepth,
        maxZ: inner.minZ + (board + (cover === 'closed' ? 1 : 0.9)) * boardDepth,
      },
      cap,
      new Color3(0.31, 0.21, 0.12).scale(propShade(13, 0, board)),
    );
  }
  return {
    collider: createPropCollider(scene, root, obstacle),
    decoration: createPropMesh(scene, root, `stone-well-${obstacle.obstacleId}`, data),
  };
}
