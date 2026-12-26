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

interface MeshData {
  positions: number[];
  indices: number[];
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

function addQuad(
  data: MeshData,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  d: readonly [number, number, number],
): void {
  const first = data.positions.length / 3;
  data.positions.push(...a, ...b, ...c, ...d);
  data.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
}

function addBox(
  data: MeshData,
  centerX: number,
  centerY: number,
  centerZ: number,
  width: number,
  height: number,
  depth: number,
): void {
  const x0 = centerX - width / 2;
  const x1 = centerX + width / 2;
  const y0 = centerY - height / 2;
  const y1 = centerY + height / 2;
  const z0 = centerZ - depth / 2;
  const z1 = centerZ + depth / 2;
  addQuad(data, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
  addQuad(data, [x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]);
  addQuad(data, [x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]);
  addQuad(data, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);
  addQuad(data, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
  addQuad(data, [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]);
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
  const normals: number[] = [];
  VertexData.ComputeNormals(data.positions, data.indices, normals);
  const geometry = new VertexData();
  geometry.positions = data.positions;
  geometry.indices = data.indices;
  geometry.normals = normals;
  geometry.applyToMesh(mesh);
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

function addHouse(
  obstacle: ArenaObstacle,
  plaster: MeshData,
  timber: MeshData,
  roof: MeshData,
  dark: MeshData,
): void {
  const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const base = obstacle.baseElevationMeters ?? 0;
  const top = base + obstacle.heightMeters;
  const capHeight = Math.min(0.38, obstacle.heightMeters * 0.12);
  const wallTop = top - capHeight;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  addBox(plaster, centerX, (base + wallTop) / 2, centerZ, width, wallTop - base, depth);
  addBox(roof, centerX, top - capHeight / 2, centerZ, width, capHeight, depth);

  const beam = Math.min(0.13, Math.min(width, depth) * 0.045);
  const facadeDepth = 0.006;
  const timberZ = minZ - 0.001;
  addBox(timber, minX + beam / 2, (base + wallTop) / 2, timberZ, beam, wallTop - base, facadeDepth);
  addBox(timber, maxX - beam / 2, (base + wallTop) / 2, timberZ, beam, wallTop - base, facadeDepth);
  addBox(timber, centerX, base + (wallTop - base) * 0.52, timberZ, width, beam, facadeDepth);
  addBox(timber, centerX, wallTop - beam / 2, timberZ, width, beam, facadeDepth);

  const doorWidth = Math.min(0.9, width * 0.25);
  const doorHeight = Math.min(1.75, (wallTop - base) * 0.72);
  addBox(
    dark,
    centerX,
    base + doorHeight / 2 + 0.015,
    minZ - 0.005,
    doorWidth,
    doorHeight,
    facadeDepth,
  );
  const windowSize = Math.min(0.38, width * 0.09);
  for (const direction of [-1, 1]) {
    addBox(
      dark,
      centerX + direction * width * 0.3,
      base + (wallTop - base) * 0.57,
      minZ - 0.005,
      windowSize,
      windowSize * 0.72,
      facadeDepth,
    );
  }
}

function addTower(
  obstacle: ArenaObstacle,
  stone: MeshData,
  stoneAccent: MeshData,
  timber: MeshData,
  dark: MeshData,
): void {
  const { minX, maxX, minZ, maxZ } = obstacle.boundsMeters;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const base = obstacle.baseElevationMeters ?? 0;
  const top = base + obstacle.heightMeters;
  const capHeight = Math.min(0.52, obstacle.heightMeters * 0.08);
  const wallTop = top - capHeight;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  addBox(stone, centerX, (base + wallTop) / 2, centerZ, width, wallTop - base, depth);
  addBox(timber, centerX, top - capHeight / 2, centerZ, width, capHeight, depth);

  const courseHeight = Math.min(0.13, obstacle.heightMeters * 0.025);
  for (let course = 1; course < 5; course += 1) {
    addBox(
      stoneAccent,
      centerX,
      base + ((wallTop - base) * course) / 5,
      minZ - 0.002,
      width,
      courseHeight,
      0.008,
    );
  }
  const quoinWidth = Math.min(0.38, width * 0.08);
  for (const x of [minX + quoinWidth / 2, maxX - quoinWidth / 2]) {
    addBox(stoneAccent, x, (base + wallTop) / 2, minZ - 0.003, quoinWidth, wallTop - base, 0.008);
  }
  const openingDepth = 0.008;
  const openingZ = minZ - 0.008;
  addBox(dark, centerX, base + 1.05, openingZ, 1.05, 2.1, openingDepth);
  addBox(timber, centerX, base + 1.05, openingZ - 0.005, 0.82, 1.9, openingDepth);
  for (const heightFraction of [0.48, 0.7]) {
    addBox(
      dark,
      centerX,
      base + (wallTop - base) * heightFraction,
      openingZ,
      0.34,
      0.72,
      openingDepth,
    );
  }
}

/** Build the observed hamlet as exact obstacle colliders plus five shared material batches. */
export function createCliffHamletArt(
  scene: Scene,
  root: TransformNode,
  obstacles: readonly ArenaObstacle[],
): CliffHamletMeshes {
  const plaster: MeshData = { positions: [], indices: [] };
  const timber: MeshData = { positions: [], indices: [] };
  const roof: MeshData = { positions: [], indices: [] };
  const stone: MeshData = { positions: [], indices: [] };
  const stoneAccent: MeshData = { positions: [], indices: [] };
  const dark: MeshData = { positions: [], indices: [] };
  const colliders: Mesh[] = [];

  for (const obstacle of obstacles.filter(({ obstacleId }) => isCliffHamletObstacle(obstacleId))) {
    const width = obstacle.boundsMeters.maxX - obstacle.boundsMeters.minX;
    const depth = obstacle.boundsMeters.maxZ - obstacle.boundsMeters.minZ;
    const centerX = (obstacle.boundsMeters.minX + obstacle.boundsMeters.maxX) / 2;
    const centerZ = (obstacle.boundsMeters.minZ + obstacle.boundsMeters.maxZ) / 2;
    const base = obstacle.baseElevationMeters ?? 0;
    if (obstacle.obstacleId.startsWith(HOUSE_PREFIX)) {
      addHouse(obstacle, plaster, timber, roof, dark);
    } else if (obstacle.obstacleId === TOWER_ID) {
      addTower(obstacle, stone, stoneAccent, timber, dark);
    } else {
      addBox(
        stone,
        centerX,
        base + obstacle.heightMeters / 2,
        centerZ,
        width,
        obstacle.heightMeters,
        depth,
      );
    }

    const collider = new Mesh(`obstacle-${obstacle.obstacleId}`, scene);
    const colliderData: MeshData = { positions: [], indices: [] };
    addBox(
      colliderData,
      centerX,
      base + obstacle.heightMeters / 2,
      centerZ,
      width,
      obstacle.heightMeters,
      depth,
    );
    const normals: number[] = [];
    VertexData.ComputeNormals(colliderData.positions, colliderData.indices, normals);
    const geometry = new VertexData();
    geometry.positions = colliderData.positions;
    geometry.indices = colliderData.indices;
    geometry.normals = normals;
    geometry.applyToMesh(collider);
    collider.parent = root;
    collider.visibility = 0;
    collider.isPickable = true;
    collider.checkCollisions = true;
    colliders.push(collider);
  }

  const decoration = [
    createBatch(scene, root, 'cliff-hamlet-limewash', plaster, new Color3(0.57, 0.53, 0.42)),
    createBatch(scene, root, 'cliff-hamlet-oak', timber, new Color3(0.25, 0.15, 0.075)),
    createBatch(scene, root, 'cliff-hamlet-thatch', roof, new Color3(0.34, 0.25, 0.12)),
    createBatch(scene, root, 'cliff-hamlet-masonry', stone, new Color3(0.43, 0.44, 0.41)),
    createBatch(
      scene,
      root,
      'cliff-hamlet-dressed-stone',
      stoneAccent,
      new Color3(0.56, 0.55, 0.49),
    ),
    createBatch(scene, root, 'cliff-hamlet-openings', dark, new Color3(0.075, 0.055, 0.04)),
  ].filter((mesh): mesh is Mesh => mesh !== undefined);
  return { colliders, decoration };
}
