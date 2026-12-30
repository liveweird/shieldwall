import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';

const HOUSE_PREFIX = 'cliff-hamlet-house-';
const TOWER_ID = 'cliff-hamlet-tower';
const WALL_PREFIX = 'cliff-hamlet-wall-';
const WALL_RECESS = 0.04;

type Point = readonly [number, number, number];
type Bounds = ArenaObstacle['boundsMeters'];

interface MeshData {
  positions: number[];
  indices: number[];
  colors: number[];
}

interface WallFace {
  width: number;
  point(u: number, y: number, recess: number): Point;
}

export interface CliffHamletMeshes {
  readonly colliders: readonly Mesh[];
  readonly decoration: readonly Mesh[];
}

export function isCliffHamletObstacle(obstacleId: string): boolean {
  return (
    obstacleId.startsWith(HOUSE_PREFIX) ||
    obstacleId === TOWER_ID ||
    obstacleId.startsWith(WALL_PREFIX)
  );
}

function meshData(): MeshData {
  return { positions: [], indices: [], colors: [] };
}

function tone(seed: number, row: number, column: number): number {
  const value = Math.imul(seed + row * 137 + column * 197, 0x45d9f3b);
  return ((value ^ (value >>> 16)) & 255) / 255;
}

function addQuad(data: MeshData, a: Point, b: Point, c: Point, d: Point, shade = 1): void {
  const first = data.positions.length / 3;
  data.positions.push(...a, ...b, ...c, ...d);
  data.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  data.colors.push(shade, shade, shade, 1, shade, shade, shade, 1);
  data.colors.push(shade, shade, shade, 1, shade, shade, shade, 1);
}

function wallFaces({ minX, maxX, minZ, maxZ }: Bounds): readonly WallFace[] {
  return [
    { width: maxX - minX, point: (u, y, recess) => [minX + u, y, minZ + recess] },
    { width: maxZ - minZ, point: (u, y, recess) => [maxX - recess, y, minZ + u] },
    { width: maxX - minX, point: (u, y, recess) => [maxX - u, y, maxZ - recess] },
    { width: maxZ - minZ, point: (u, y, recess) => [minX + recess, y, maxZ - u] },
  ];
}

function addPanel(
  data: MeshData,
  face: WallFace,
  left: number,
  right: number,
  bottom: number,
  top: number,
  recess: number,
  shade: number,
): void {
  addQuad(
    data,
    face.point(left, bottom, recess),
    face.point(right, bottom, recess),
    face.point(right, top, recess),
    face.point(left, top, recess),
    shade,
  );
}

function addHorizontal(
  data: MeshData,
  { minX, maxX, minZ, maxZ }: Bounds,
  y: number,
  shade: number,
): void {
  addQuad(data, [minX, y, minZ], [maxX, y, minZ], [maxX, y, maxZ], [minX, y, maxZ], shade);
}

function addBox(data: MeshData, bounds: Bounds, base: number, top: number, inset = 0): void {
  const inner = {
    minX: bounds.minX + inset,
    maxX: bounds.maxX - inset,
    minZ: bounds.minZ + inset,
    maxZ: bounds.maxZ - inset,
  };
  for (const face of wallFaces(inner)) addPanel(data, face, 0, face.width, base, top, 0, 1);
  addHorizontal(data, inner, top, 1);
  addQuad(
    data,
    [inner.minX, base, inner.maxZ],
    [inner.maxX, base, inner.maxZ],
    [inner.maxX, base, inner.minZ],
    [inner.minX, base, inner.minZ],
  );
}

function setGeometry(mesh: Mesh, data: MeshData): void {
  const normals: number[] = [];
  VertexData.ComputeNormals(data.positions, data.indices, normals);
  const geometry = new VertexData();
  geometry.positions = data.positions;
  geometry.indices = data.indices;
  geometry.normals = normals;
  geometry.colors = data.colors;
  geometry.applyToMesh(mesh);
}

function createBatch(
  scene: Scene,
  root: TransformNode,
  name: string,
  data: MeshData,
  color: Color3,
): Mesh | undefined {
  if (data.indices.length === 0) return undefined;
  const mesh = new Mesh(name, scene);
  setGeometry(mesh, data);
  const meshMaterial = new StandardMaterial(`${name}-material`, scene);
  meshMaterial.diffuseColor = color;
  meshMaterial.specularColor = new Color3(0.025, 0.025, 0.022);
  meshMaterial.roughness = 0.95;
  meshMaterial.backFaceCulling = false;
  mesh.material = meshMaterial;
  mesh.parent = root;
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  mesh.receiveShadows = true;
  return mesh;
}

function addStonework(
  stone: MeshData,
  faces: readonly WallFace[],
  bottom: number,
  top: number,
  courses: number,
  seed: number,
): void {
  const rise = (top - bottom) / courses;
  for (const [side, face] of faces.entries()) {
    for (let row = 0; row < courses; row += 1) {
      const lower = bottom + row * rise;
      for (let left = 0, column = 0; left < face.width; column += 1) {
        const sample = tone(seed + side, row, column);
        const length = column === 0 && row % 2 !== 0 ? 0.35 : 0.53 + 0.43 * sample;
        const right = Math.min(face.width, left + length);
        if (right - left > 0.04) {
          const seam = Math.min(0.03, rise * 0.08, (right - left) * 0.2);
          const floor = lower + seam;
          const cap = lower + rise - seam;
          const tilt = seam * (sample - 0.5);
          addQuad(
            stone,
            face.point(left + seam, floor + tilt, 0.032),
            face.point(right - seam, floor - tilt, 0.032),
            face.point(right - seam, cap - tilt, 0.032),
            face.point(left + seam, cap + tilt, 0.032),
            (0.68 + sample * 0.32) * (row === 0 ? 0.72 : 1),
          );
        }
        left = right;
      }
    }
  }
}

function addThatch(
  roof: MeshData,
  bounds: Bounds,
  faces: readonly WallFace[],
  eaves: number,
  top: number,
  seed: number,
): void {
  const { minX, maxX, minZ, maxZ } = bounds;
  const ridgeAlongX = maxX - minX > maxZ - minZ;
  const length = ridgeAlongX ? maxX - minX : maxZ - minZ;
  const width = ridgeAlongX ? maxZ - minZ : maxX - minX;
  const bands = 20;
  for (let band = 0; band < bands; band += 1) {
    const crossFrom = (band * width) / bands;
    const crossTo = ((band + 1) * width) / bands;
    const ridge = band === bands / 2 || band === bands / 2 - 1;
    const rake = band === 0 || band === bands - 1;
    for (let from = 0, bundle = 0; from < length; bundle += 1) {
      const sample = tone(seed, band, bundle);
      const to = Math.min(length, from + 0.23 + sample * 0.3);
      const strip = ridgeAlongX
        ? { minX: minX + from, maxX: minX + to, minZ: minZ + crossFrom, maxZ: minZ + crossTo }
        : { minX: minX + crossFrom, maxX: minX + crossTo, minZ: minZ + from, maxZ: minZ + to };
      const shade = ridge ? 0.9 + sample * 0.1 : rake ? 0.57 + sample * 0.2 : 0.72 + sample * 0.2;
      addHorizontal(roof, strip, top, shade * (band < bands / 2 ? 0.83 : 1));
      from = to;
    }
  }
  for (const [side, face] of faces.entries()) {
    for (let left = 0, bundle = 0; left < face.width; bundle += 1) {
      const sample = tone(seed + side, 22, bundle);
      const right = Math.min(face.width, left + 0.16 + sample * 0.15);
      addPanel(roof, face, left, right, eaves, top, 0, 0.47 + sample * 0.36);
      left = right;
    }
  }
}

function addDoor(timber: MeshData, dark: MeshData, face: WallFace, base: number, height: number) {
  const center = face.width * 0.48;
  const width = Math.min(1.18, face.width * 0.25);
  const left = center - width / 2;
  const right = center + width / 2;
  addPanel(dark, face, left - 0.075, right + 0.075, base + 0.035, base + height + 0.09, 0.018, 1);
  for (let plank = 0; plank < 6; plank += 1) {
    const from = left + (width * plank) / 6;
    const to = left + (width * (plank + 1)) / 6;
    addPanel(
      timber,
      face,
      from,
      to - 0.014,
      base + 0.08,
      base + height,
      0.013,
      0.6 + (plank % 3) * 0.14,
    );
  }
  for (const y of [base + height * 0.3, base + height * 0.72]) {
    addPanel(dark, face, left + 0.03, center, y, y + 0.046, 0.006, 0.74);
  }
  addPanel(
    timber,
    face,
    left - 0.12,
    right + 0.12,
    base + height,
    base + height + 0.14,
    0.007,
    0.68,
  );
  addPanel(
    dark,
    face,
    right - 0.2,
    right - 0.13,
    base + height * 0.48,
    base + height * 0.48 + 0.08,
    0.004,
    0.78,
  );
}

function addShutters(timber: MeshData, dark: MeshData, face: WallFace, u: number, y: number) {
  const width = Math.min(0.64, face.width * 0.12);
  addPanel(dark, face, u - width / 2, u + width / 2, y, y + 0.47, 0.014, 0.94);
  addPanel(timber, face, u - width / 2 - 0.12, u - width / 2, y, y + 0.47, 0.01, 0.81);
  addPanel(timber, face, u + width / 2, u + width / 2 + 0.12, y, y + 0.47, 0.01, 0.71);
  addPanel(timber, face, u - width / 2 - 0.16, u + width / 2 + 0.16, y - 0.08, y, 0.004, 0.64);
}

function addHouse(
  obstacle: ArenaObstacle,
  plaster: MeshData,
  timber: MeshData,
  roof: MeshData,
  stone: MeshData,
  dark: MeshData,
): void {
  const bounds = obstacle.boundsMeters;
  const faces = wallFaces(bounds);
  const base = obstacle.baseElevationMeters ?? 0;
  const top = base + obstacle.heightMeters;
  const eaves = top - Math.min(0.95, obstacle.heightMeters * 0.24);
  const seed = Number(obstacle.obstacleId.slice(HOUSE_PREFIX.length)) || 1;
  const utilityShed = seed === 4;
  const frontSide = bounds.maxX < 0 ? 1 : 3;
  const plinth = 0.37 + (seed % 2) * 0.17;
  addBox(dark, bounds, base, eaves, WALL_RECESS);
  addStonework(stone, faces, base, base + plinth, 2, seed);
  addThatch(roof, bounds, faces, eaves, top, seed);

  for (const [side, face] of faces.entries()) {
    const panelWidth = face.width / 3;
    const posts = [0.12, panelWidth, panelWidth * 2, face.width - 0.12];
    for (let bay = 0; bay < 3; bay += 1) {
      const left = bay * panelWidth + 0.11;
      const right = (bay + 1) * panelWidth - 0.11;
      const start = base + plinth;
      const shade = 0.67 + seed * 0.04 + tone(seed, side, bay) * 0.15;
      if (utilityShed) {
        const boards = 7;
        const boardWidth = (right - left) / boards;
        for (let board = 0; board < boards; board += 1) {
          const from = left + boardWidth * board;
          const to = from + boardWidth - 0.015;
          const grain = shade * (0.65 + tone(bay + seed, side, board) * 0.35);
          addPanel(timber, face, from, to, start, eaves, 0.028, grain);
        }
      } else {
        addPanel(plaster, face, left, right, start, start + 0.48, 0.028, shade * 0.8);
        addPanel(plaster, face, left, right, start + 0.48, eaves, 0.028, shade);
      }
    }
    for (const center of posts) {
      addPanel(timber, face, center - 0.1, center + 0.1, base + plinth, eaves, 0.022, 0.88);
    }
    addPanel(timber, face, 0, face.width, eaves - 0.25, eaves - 0.04, 0.011, 0.77);
    addPanel(timber, face, 0, face.width, base + plinth, base + plinth + 0.12, 0.012, 0.86);
    if (side === frontSide) {
      addDoor(timber, dark, face, base, Math.min(1.78, (eaves - base) * 0.7));
      addShutters(timber, dark, face, face.width * 0.78, base + 1.25);
    } else if (side === 0 || side === 2) {
      const u = face.width * 0.49;
      addShutters(timber, dark, face, u, base + 1.4);
      addQuad(
        timber,
        face.point(0.19, base + plinth + 0.1, 0.011),
        face.point(0.32, base + plinth + 0.1, 0.011),
        face.point(panelWidth, eaves - 0.24, 0.011),
        face.point(panelWidth - 0.16, eaves - 0.24, 0.011),
        0.73,
      );
    }
  }
}

function addTower(
  obstacle: ArenaObstacle,
  stone: MeshData,
  stoneAccent: MeshData,
  timber: MeshData,
  dark: MeshData,
): void {
  const bounds = obstacle.boundsMeters;
  const faces = wallFaces(bounds);
  const base = obstacle.baseElevationMeters ?? 0;
  const top = base + obstacle.heightMeters;
  const crown = top - 0.85;
  addBox(dark, bounds, base, top - 0.02, WALL_RECESS);
  addStonework(stone, faces, base, crown, Math.ceil((crown - base) / 0.48), 19);
  addHorizontal(stone, bounds, top, 0.82);

  for (const face of faces) {
    addPanel(stoneAccent, face, 0, face.width, base + 0.22, base + 0.38, 0.015, 0.71);
    addPanel(stoneAccent, face, 0, face.width, crown, crown + 0.12, 0.01, 0.78);
    addPanel(stoneAccent, face, 0, face.width, top - 0.21, top, 0, 0.98);
    const merlons = Math.max(3, Math.round(face.width / 1.27));
    const stride = face.width / merlons;
    for (let index = 0; index < merlons; index += 1) {
      const left = index * stride;
      addPanel(
        stone,
        face,
        left,
        left + stride * 0.7,
        crown + 0.12,
        top - 0.21,
        0.01,
        0.75 + (index % 2) * 0.13,
      );
      addPanel(
        stoneAccent,
        face,
        left + 0.2,
        left + stride * 0.6,
        crown - 0.23,
        crown,
        0.017,
        0.82,
      );
    }
    for (const heightFraction of [0.46, 0.68]) {
      const y = base + (crown - base) * heightFraction;
      const x = face.width / 2 + (heightFraction - 0.56) * face.width;
      addPanel(stoneAccent, face, x - 0.24, x + 0.24, y - 0.11, y + 0.86, 0.019, 0.86);
      addPanel(dark, face, x - 0.1, x + 0.1, y + 0.02, y + 0.77, 0.012, 1);
    }
  }
  addDoor(timber, dark, faces[0], base, 2.12);
}

function addWall(obstacle: ArenaObstacle, stone: MeshData, stoneAccent: MeshData, dark: MeshData) {
  const bounds = obstacle.boundsMeters;
  const base = obstacle.baseElevationMeters ?? 0;
  const top = base + obstacle.heightMeters;
  const cap = Math.min(0.17, obstacle.heightMeters * 0.18);
  addBox(dark, bounds, base, top - 0.02, WALL_RECESS);
  const faces = wallFaces(bounds);
  addStonework(stone, faces, base, top - cap, Math.ceil(obstacle.heightMeters / 0.42), 41);
  for (const face of faces) addPanel(stoneAccent, face, 0, face.width, top - cap, top, 0, 0.78);
  addHorizontal(stoneAccent, bounds, top, 0.85);
}

/** Build exact obstacle colliders and share the materials across the settlement. */
export function createCliffHamletArt(
  scene: Scene,
  root: TransformNode,
  obstacles: readonly ArenaObstacle[],
): CliffHamletMeshes {
  const plaster = meshData();
  const timber = meshData();
  const roof = meshData();
  const stone = meshData();
  const stoneAccent = meshData();
  const dark = meshData();
  const colliders: Mesh[] = [];

  for (const obstacle of obstacles.filter(({ obstacleId }) => isCliffHamletObstacle(obstacleId))) {
    const base = obstacle.baseElevationMeters ?? 0;
    if (obstacle.obstacleId.startsWith(HOUSE_PREFIX)) {
      addHouse(obstacle, plaster, timber, roof, stone, dark);
    } else if (obstacle.obstacleId === TOWER_ID) {
      addTower(obstacle, stone, stoneAccent, timber, dark);
    } else {
      addWall(obstacle, stone, stoneAccent, dark);
    }

    const collider = new Mesh(`obstacle-${obstacle.obstacleId}`, scene);
    const colliderData = meshData();
    addBox(colliderData, obstacle.boundsMeters, base, base + obstacle.heightMeters);
    setGeometry(collider, colliderData);
    collider.parent = root;
    collider.visibility = 0;
    collider.isPickable = true;
    collider.checkCollisions = true;
    colliders.push(collider);
  }

  const decoration = [
    createBatch(scene, root, 'cliff-hamlet-limewash', plaster, new Color3(0.62, 0.57, 0.46)),
    createBatch(scene, root, 'cliff-hamlet-oak', timber, new Color3(0.31, 0.21, 0.13)),
    createBatch(scene, root, 'cliff-hamlet-thatch', roof, new Color3(0.62, 0.48, 0.27)),
    createBatch(scene, root, 'cliff-hamlet-masonry', stone, new Color3(0.47, 0.46, 0.43)),
    createBatch(
      scene,
      root,
      'cliff-hamlet-dressed-stone',
      stoneAccent,
      new Color3(0.56, 0.55, 0.49),
    ),
    createBatch(scene, root, 'cliff-hamlet-openings', dark, new Color3(0.16, 0.13, 0.105)),
  ].filter((mesh): mesh is Mesh => mesh !== undefined);
  return { colliders, decoration };
}
