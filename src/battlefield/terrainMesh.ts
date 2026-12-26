import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type {
  GroundPointMeters,
  PositionMeters,
  Terrain,
} from '../../packages/contracts/src/index.js';
import type { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  ARENA_ART_DETAIL_BUDGET,
  arenaAppearance,
  type ArenaAppearance,
  type ArenaArtKind,
} from './arenaArt.js';
export {
  ARENA_APPEARANCES,
  ARENA_ART_DETAIL_BUDGET,
  arenaAppearance,
  type ArenaArtKind,
} from './arenaArt.js';
// Babylon's left-handed mesh winding gives these faces upward-pointing normals.
const CELL_TRIANGLES = [
  [0, 1, 3],
  [0, 3, 2],
] as const;

interface MeshData {
  positions: number[];
  indices: number[];
  colors: number[];
}

export interface TerrainMeshes {
  readonly ground: Mesh;
  readonly vegetation: readonly Mesh[];
  readonly waterTriangles: number;
}

export interface TerrainMeshOptions {
  readonly suppressedVegetationPoints?: readonly GroundPointMeters[];
}

function material(scene: Scene, name: string, color: Color3): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = color;
  value.specularColor = new Color3(0.035, 0.035, 0.03);
  value.backFaceCulling = false;
  return value;
}

function vertex(data: MeshData, point: PositionMeters, color: Color3): number {
  const index = data.positions.length / 3;
  data.positions.push(point.x, point.y, point.z);
  data.colors.push(color.r, color.g, color.b, 1);
  return index;
}

function createMesh(name: string, scene: Scene, root: TransformNode, data: MeshData): Mesh {
  const mesh = new Mesh(name, scene);
  const normals: number[] = [];
  VertexData.ComputeNormals(data.positions, data.indices, normals);
  const geometry = new VertexData();
  geometry.positions = data.positions;
  geometry.indices = data.indices;
  geometry.normals = normals;
  geometry.colors = data.colors;
  geometry.applyToMesh(mesh);
  mesh.parent = root;
  return mesh;
}

function whiteVertex(data: MeshData, x: number, y: number, z: number): number {
  return vertex(data, { x, y, z }, Color3.White());
}

function addCrossedQuads(
  data: MeshData,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  rotation: number,
): void {
  for (const angle of [rotation, rotation + Math.PI / 2]) {
    const dx = (Math.cos(angle) * width) / 2;
    const dz = (Math.sin(angle) * width) / 2;
    const indices = [
      whiteVertex(data, x - dx, y, z - dz),
      whiteVertex(data, x + dx, y, z + dz),
      whiteVertex(data, x + dx, y + height, z + dz),
      whiteVertex(data, x - dx, y + height, z - dz),
    ];
    data.indices.push(indices[0], indices[1], indices[2], indices[0], indices[2], indices[3]);
  }
}

function addPrism(
  data: MeshData,
  x: number,
  y: number,
  z: number,
  bottomRadius: number,
  topRadius: number,
  height: number,
  sides: number,
  rotation: number,
): void {
  const bottom: number[] = [];
  const top: number[] = [];
  for (let side = 0; side < sides; side += 1) {
    const angle = rotation + (side * Math.PI * 2) / sides;
    bottom.push(
      whiteVertex(data, x + Math.cos(angle) * bottomRadius, y, z + Math.sin(angle) * bottomRadius),
    );
    top.push(
      whiteVertex(
        data,
        x + Math.cos(angle) * topRadius,
        y + height,
        z + Math.sin(angle) * topRadius,
      ),
    );
  }
  for (let side = 0; side < sides; side += 1) {
    const next = (side + 1) % sides;
    data.indices.push(bottom[side], bottom[next], top[next], bottom[side], top[next], top[side]);
  }
  const bottomCenter = whiteVertex(data, x, y, z);
  const topCenter = whiteVertex(data, x, y + height, z);
  for (let side = 0; side < sides; side += 1) {
    const next = (side + 1) % sides;
    data.indices.push(bottomCenter, bottom[next], bottom[side], topCenter, top[side], top[next]);
  }
}

function addGroundMark(
  data: MeshData,
  x: number,
  y: number,
  z: number,
  length: number,
  width: number,
  rotation: number,
): void {
  const alongX = (Math.cos(rotation) * length) / 2;
  const alongZ = (Math.sin(rotation) * length) / 2;
  const acrossX = (-Math.sin(rotation) * width) / 2;
  const acrossZ = (Math.cos(rotation) * width) / 2;
  const corners = [
    whiteVertex(data, x - alongX - acrossX, y, z - alongZ - acrossZ),
    whiteVertex(data, x + alongX - acrossX, y, z + alongZ - acrossZ),
    whiteVertex(data, x + alongX + acrossX, y, z + alongZ + acrossZ),
    whiteVertex(data, x - alongX + acrossX, y, z - alongZ + acrossZ),
  ];
  data.indices.push(corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]);
}

/** Clip a bank triangle to its wet side and keep the original bed elevation for color. */
function wetPolygon(points: readonly PositionMeters[], surface: number): PositionMeters[] {
  const result: PositionMeters[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const from = points[index];
    const to = points[(index + 1) % points.length];
    const fromWet = from.y < surface;
    const toWet = to.y < surface;
    if (fromWet) result.push(from);
    if (fromWet !== toWet) {
      const fraction = (surface - from.y) / (to.y - from.y);
      result.push({
        x: from.x + (to.x - from.x) * fraction,
        y: surface,
        z: from.z + (to.z - from.z) * fraction,
      });
    }
  }
  return result;
}

function buildVegetation(
  scene: Scene,
  root: TransformNode,
  model: TerrainModel,
  specification: Terrain,
  appearance: ArenaAppearance,
  suppressedCellIndices: ReadonlySet<number>,
): Mesh[] {
  const meshes: Mesh[] = [];
  const bark = material(scene, 'woodland-bark', appearance.bark);
  const canopy = material(scene, 'woodland-canopy', appearance.canopy);
  const scrub = material(scene, 'scrub-leaf', appearance.scrub);
  const trunkData: MeshData = { positions: [], indices: [], colors: [] };
  const crownData: MeshData = { positions: [], indices: [], colors: [] };
  const scrubData: MeshData = { positions: [], indices: [], colors: [] };
  const candidates = specification.cells.flatMap((cell, index) =>
    cell.vegetation && !suppressedCellIndices.has(index) ? [{ cell, index }] : [],
  );
  const stride = Math.max(1, Math.ceil(candidates.length / 100));
  for (let ordinal = 0; ordinal < candidates.length; ordinal += stride) {
    const { cell, index } = candidates[ordinal];
    const column = index % model.cellsX;
    const row = Math.floor(index / model.cellsX);
    const x =
      model.bounds.minX + (column + 0.34 + (0.32 * ((index * 17) % 13)) / 12) * model.spacingX;
    const z = model.bounds.minZ + (row + 0.34 + (0.32 * ((index * 11) % 19)) / 18) * model.spacingZ;
    const sample = model.sample({ x, z });
    if (!sample) continue;
    const height = sample.heightMeters;
    const size = 0.8 + ((index * 19) % 17) / 40;
    if (cell.vegetation === 'scrub') {
      addPrism(scrubData, x, height, z, 0.6 * size, 0.14 * size, 0.95 * size, 6, index * 0.31);
    } else {
      addPrism(trunkData, x, height, z, 0.13 * size, 0.06 * size, 2 * size, 6, index * 0.23);
      addPrism(
        crownData,
        x,
        height + 0.85 * size,
        z,
        1.225 * size,
        0.14 * size,
        2.75 * size,
        7,
        index * 0.43,
      );
    }
  }
  for (const [name, data, meshMaterial] of [
    ['woodland-trunk', trunkData, bark],
    ['woodland-crown', crownData, canopy],
    ['scrub-cluster', scrubData, scrub],
  ] as const) {
    if (data.indices.length === 0) continue;
    const mesh = createMesh(name, scene, root, data);
    mesh.material = meshMaterial;
    meshes.push(mesh);
  }
  for (const mesh of meshes) {
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = true;
  }
  return meshes;
}

function cellPoint(model: TerrainModel, index: number, salt: number): { x: number; z: number } {
  const column = index % model.cellsX;
  const row = Math.floor(index / model.cellsX);
  const xOffset = 0.24 + (((index * 37 + salt * 17) % 53) / 52) * 0.52;
  const zOffset = 0.24 + (((index * 29 + salt * 23) % 47) / 46) * 0.52;
  return {
    x: model.bounds.minX + (column + xOffset) * model.spacingX,
    z: model.bounds.minZ + (row + zOffset) * model.spacingZ,
  };
}

function buildArtDetails(
  scene: Scene,
  root: TransformNode,
  model: TerrainModel,
  specification: Terrain,
  art: ArenaArtKind,
  appearance: ArenaAppearance,
): Mesh[] {
  const organic: MeshData = { positions: [], indices: [], colors: [] };
  const mineral: MeshData = { positions: [], indices: [], colors: [] };
  const marks: MeshData = { positions: [], indices: [], colors: [] };
  let organicClusters = 0;
  let mineralClusters = 0;
  let groundMarks = 0;
  for (let index = 0; index < specification.cells.length; index += 1) {
    const cell = specification.cells[index];
    const hash = (index * 73 + 19) % 101;
    const point = cellPoint(model, index, art === 'meadow' ? 3 : art === 'ford' ? 7 : 11);
    const sample = model.sample(point);
    if (!sample) continue;
    if (
      art === 'meadow' &&
      organicClusters < ARENA_ART_DETAIL_BUDGET.organicClusters &&
      cell.surface === 'grass' &&
      !cell.vegetation &&
      hash < 19
    ) {
      const size = 0.75 + (hash % 7) * 0.045;
      addCrossedQuads(
        organic,
        point.x,
        sample.heightMeters + 0.008,
        point.z,
        0.22 * size,
        0.26 * size,
        index * 0.57,
      );
      organicClusters += 1;
    }
    if (art === 'ford') {
      if (
        organicClusters < ARENA_ART_DETAIL_BUDGET.organicClusters &&
        cell.waterSurfaceMeters !== undefined &&
        hash < 42
      ) {
        const base = Math.max(sample.heightMeters, cell.waterSurfaceMeters - 0.035);
        for (let reed = 0; reed < 3; reed += 1) {
          addCrossedQuads(
            organic,
            point.x + reed * 0.11 - 0.11,
            base,
            point.z + ((reed * 2) % 3) * 0.07,
            0.055,
            0.32 + reed * 0.065,
            index * 0.41 + reed,
          );
        }
        organicClusters += 1;
      } else if (
        mineralClusters < ARENA_ART_DETAIL_BUDGET.mineralClusters &&
        cell.surface === 'stone' &&
        hash < 30
      ) {
        addPrism(
          mineral,
          point.x,
          sample.heightMeters + 0.008,
          point.z,
          0.13 + (hash % 4) * 0.025,
          0.09,
          0.075,
          6,
          index * 0.33,
        );
        mineralClusters += 1;
      }
    }
    if (art === 'timber') {
      if (
        groundMarks < ARENA_ART_DETAIL_BUDGET.groundMarks &&
        (cell.surface === 'earth' || cell.surface === 'mud') &&
        hash < 34
      ) {
        addGroundMark(
          marks,
          point.x,
          sample.heightMeters + 0.012,
          point.z,
          0.48 + (hash % 5) * 0.08,
          0.055,
          (index % 7) * 0.17,
        );
        groundMarks += 1;
      }
      const column = index % model.cellsX;
      const row = Math.floor(index / model.cellsX);
      const nearBackdrop =
        row < 2 || row >= model.cellsZ - 2 || column < 2 || column >= model.cellsX - 2;
      if (
        mineralClusters < ARENA_ART_DETAIL_BUDGET.mineralClusters &&
        nearBackdrop &&
        !cell.vegetation &&
        hash < 22
      ) {
        addPrism(
          mineral,
          point.x,
          sample.heightMeters + 0.008,
          point.z,
          0.14 + (hash % 3) * 0.035,
          0.1,
          0.1,
          6,
          index * 0.29,
        );
        mineralClusters += 1;
      }
    }
  }
  const result: Mesh[] = [];
  for (const [name, data, color] of [
    [`${art}-organic-detail`, organic, appearance.detail],
    [`${art}-stone-detail`, mineral, appearance.stoneDetail],
    [`${art}-ground-scars`, marks, appearance.detail],
  ] as const) {
    if (data.indices.length === 0) continue;
    const mesh = createMesh(name, scene, root, data);
    mesh.material = material(scene, `${name}-material`, color);
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = true;
    result.push(mesh);
  }
  return result;
}

/** Build the same two triangles per cell used for movement and line of sight. */
export function createTerrainMeshes(
  scene: Scene,
  root: TransformNode,
  model: TerrainModel,
  specification: Terrain,
  art: ArenaArtKind = 'meadow',
  options: TerrainMeshOptions = {},
): TerrainMeshes {
  const appearance = arenaAppearance(art);
  const groundData: MeshData = { positions: [], indices: [], colors: [] };
  const waterData: MeshData = { positions: [], indices: [], colors: [] };
  for (let z = 0; z < model.cellsZ; z += 1) {
    for (let x = 0; x < model.cellsX; x += 1) {
      const cell = specification.cells[z * model.cellsX + x];
      const corners = model.cellCorners(x, z);
      const groundColor = appearance.ground[cell.surface];
      const groundIndices = corners.map((corner) => {
        const shade =
          0.94 +
          0.065 * Math.sin(corner.x * 0.64 + corner.z * 0.39) +
          0.04 * Math.cos(corner.x * 1.3 - corner.z * 0.76);
        return vertex(groundData, corner, groundColor.scale(shade));
      });
      for (const triangle of CELL_TRIANGLES) {
        groundData.indices.push(...triangle.map((index) => groundIndices[index]));
        if (cell.waterSurfaceMeters === undefined) continue;
        const surface = cell.waterSurfaceMeters;
        const wet = wetPolygon(
          triangle.map((index) => corners[index]),
          surface,
        );
        if (wet.length < 3) continue;
        const waterIndices = wet.map((point) =>
          vertex(
            waterData,
            { x: point.x, y: surface, z: point.z },
            Color3.Lerp(
              appearance.shallowWater,
              appearance.deepWater,
              Math.min(1, (surface - point.y) / 1.25),
            ),
          ),
        );
        for (let index = 1; index < waterIndices.length - 1; index += 1) {
          waterData.indices.push(waterIndices[0], waterIndices[index], waterIndices[index + 1]);
        }
      }
    }
  }
  const ground = createMesh('heightfield-ground', scene, root, groundData);
  const groundMaterial = material(scene, `terrain-surface-${art}`, Color3.White());
  groundMaterial.emissiveColor = appearance.groundEmissive;
  ground.material = groundMaterial;
  ground.isPickable = true;
  ground.checkCollisions = true;
  ground.receiveShadows = true;

  if (waterData.indices.length > 0) {
    const water = createMesh('ford-water-surface', scene, root, waterData);
    const waterMaterial = material(scene, `river-water-${art}`, Color3.White());
    waterMaterial.emissiveColor = appearance.waterEmissive;
    waterMaterial.specularColor = new Color3(0.28, 0.36, 0.38);
    waterMaterial.alpha = 0.84;
    waterMaterial.needDepthPrePass = true;
    water.material = waterMaterial;
    water.isPickable = false;
    water.receiveShadows = true;
  }
  const suppressedCellIndices = new Set(
    options.suppressedVegetationPoints?.flatMap((point) => {
      const column = Math.floor((point.x - model.bounds.minX) / model.spacingX);
      const row = Math.floor((point.z - model.bounds.minZ) / model.spacingZ);
      return column >= 0 && column < model.cellsX && row >= 0 && row < model.cellsZ
        ? [row * model.cellsX + column]
        : [];
    }),
  );
  return {
    ground,
    vegetation: [
      ...buildVegetation(scene, root, model, specification, appearance, suppressedCellIndices),
      ...buildArtDetails(scene, root, model, specification, art, appearance),
    ],
    waterTriangles: waterData.indices.length / 3,
  };
}
