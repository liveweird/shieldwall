import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  VertexData,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type { PositionMeters, Terrain, TerrainCell } from '../../packages/contracts/src/index.js';
import type { TerrainModel } from '../../packages/simulation/src/terrain.js';

const GROUND_COLORS: Readonly<Record<TerrainCell['surface'], Color3>> = {
  grass: new Color3(0.35, 0.44, 0.22),
  earth: new Color3(0.47, 0.37, 0.25),
  mud: new Color3(0.3, 0.24, 0.18),
  stone: new Color3(0.49, 0.46, 0.39),
};
const SHALLOW_WATER = new Color3(0.35, 0.57, 0.53);
const DEEP_WATER = new Color3(0.14, 0.37, 0.45);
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
): Mesh[] {
  const meshes: Mesh[] = [];
  const bark = material(scene, 'woodland-bark', new Color3(0.35, 0.25, 0.15));
  const canopy = material(scene, 'woodland-canopy', new Color3(0.19, 0.31, 0.18));
  const scrub = material(scene, 'scrub-leaf', new Color3(0.31, 0.39, 0.21));
  const candidates = specification.cells.flatMap((cell, index) =>
    cell.vegetation ? [{ cell, index }] : [],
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
      const leaves = MeshBuilder.CreateSphere(
        'scrub-cluster',
        { diameterX: 1.05 * size, diameterY: 0.8 * size, diameterZ: 1.2 * size, segments: 4 },
        scene,
      );
      leaves.position.set(x, height + 0.34 * size, z);
      leaves.material = scrub;
      meshes.push(leaves);
    } else {
      const trunk = MeshBuilder.CreateCylinder(
        'woodland-trunk',
        {
          diameterTop: 0.12 * size,
          diameterBottom: 0.26 * size,
          height: 2 * size,
          tessellation: 6,
        },
        scene,
      );
      trunk.position.set(x, height + size, z);
      trunk.material = bark;
      const crown = MeshBuilder.CreateCylinder(
        'woodland-crown',
        {
          diameterTop: 0.28 * size,
          diameterBottom: 2.45 * size,
          height: 2.75 * size,
          tessellation: 7,
        },
        scene,
      );
      crown.position.set(x, height + 2.32 * size, z);
      crown.rotation.y = index * 0.43;
      crown.material = canopy;
      meshes.push(trunk, crown);
    }
  }
  for (const mesh of meshes) {
    mesh.parent = root;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = true;
  }
  return meshes;
}

/** Build the same two triangles per cell used for movement and line of sight. */
export function createTerrainMeshes(
  scene: Scene,
  root: TransformNode,
  model: TerrainModel,
  specification: Terrain,
): TerrainMeshes {
  const groundData: MeshData = { positions: [], indices: [], colors: [] };
  const waterData: MeshData = { positions: [], indices: [], colors: [] };
  for (let z = 0; z < model.cellsZ; z += 1) {
    for (let x = 0; x < model.cellsX; x += 1) {
      const cell = specification.cells[z * model.cellsX + x];
      const corners = model.cellCorners(x, z);
      const groundColor = GROUND_COLORS[cell.surface];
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
            Color3.Lerp(SHALLOW_WATER, DEEP_WATER, Math.min(1, (surface - point.y) / 1.25)),
          ),
        );
        for (let index = 1; index < waterIndices.length - 1; index += 1) {
          waterData.indices.push(waterIndices[0], waterIndices[index], waterIndices[index + 1]);
        }
      }
    }
  }
  const ground = createMesh('heightfield-ground', scene, root, groundData);
  ground.material = material(scene, 'terrain-surface', Color3.White());
  ground.isPickable = true;
  ground.checkCollisions = true;
  ground.receiveShadows = true;

  if (waterData.indices.length > 0) {
    const water = createMesh('ford-water-surface', scene, root, waterData);
    const waterMaterial = material(scene, 'river-water', Color3.White());
    waterMaterial.emissiveColor = new Color3(0.025, 0.055, 0.06);
    waterMaterial.specularColor = new Color3(0.28, 0.36, 0.38);
    waterMaterial.alpha = 0.84;
    waterMaterial.needDepthPrePass = true;
    water.material = waterMaterial;
    water.isPickable = false;
    water.receiveShadows = true;
  }
  return {
    ground,
    vegetation: buildVegetation(scene, root, model, specification),
    waterTriangles: waterData.indices.length / 3,
  };
}
