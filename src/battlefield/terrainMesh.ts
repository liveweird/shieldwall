import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexBuffer,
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
import { snowCoverFraction } from '../../packages/simulation/src/environment.js';
import {
  ARENA_ART_DETAIL_BUDGET,
  arenaAppearance,
  type ArenaAppearance,
  type ArenaArtKind,
} from './arenaArt.js';
import {
  createHamletGroundGrain,
  hamletGroundColor,
  hamletRoadWear,
  hillsideGroundShade,
} from './cliffHamletGround.js';
import { createCliffHamletLandscape } from './cliffHamletLandscape.js';
import { growScrubCluster, growWoodlandTree } from './woodlandGeometry.js';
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
  updateSnowCover(snowDepthMillimeters: number | undefined): number;
}

export interface TerrainMeshOptions {
  readonly suppressedVegetationPoints?: readonly GroundPointMeters[];
}

export const SNOW_GROUND_COLOR = new Color3(0.86, 0.89, 0.9);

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

const HAMLET_GRASS_COLORS = [
  new Color3(0.33, 0.41, 0.16),
  new Color3(0.42, 0.45, 0.2),
  new Color3(0.48, 0.44, 0.21),
  new Color3(0.27, 0.34, 0.14),
];

function addHamletGrass(
  data: MeshData,
  model: TerrainModel,
  point: GroundPointMeters,
  seed: number,
  height: number,
): void {
  for (let blade = 0; blade < 5; blade += 1) {
    const angle = seed * 0.71 + blade * 2.4;
    const spread = 0.06 + ((seed * 3 + blade * 13) % 17) * 0.009;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const x = point.x + dx * spread;
    const z = point.z + dz * spread;
    const y = model.sample({ x, z })?.heightMeters;
    if (y === undefined) continue;
    const length = height * (0.53 + ((seed + blade * 7) % 20) / 32);
    const width = 0.017 + length * 0.058;
    const color = HAMLET_GRASS_COLORS[(seed + blade * 7) % HAMLET_GRASS_COLORS.length];
    const footA = vertex(data, { x: x - dz * width, y, z: z + dx * width }, color.scale(0.61));
    const footB = vertex(data, { x: x + dz * width, y, z: z - dx * width }, color.scale(0.66));
    const bend = vertex(data, { x: x + dx * 0.05, y: y + length * 0.57, z: z + dz * 0.05 }, color);
    const tip = vertex(
      data,
      { x: x + dx * 0.15, y: y + length, z: z + dz * 0.15 },
      color.scale(1.13),
    );
    data.indices.push(footA, footB, bend, footA, bend, tip);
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
  art: ArenaArtKind,
  appearance: ArenaAppearance,
  suppressedCellIndices: ReadonlySet<number>,
): Mesh[] {
  const meshes: Mesh[] = [];
  const variedWoodland =
    art === 'wooded-gorge' ||
    art === 'frankish-estate' ||
    art === 'marsh' ||
    art === 'abandoned-village' ||
    art === 'old-cemetery' ||
    art === 'inhabited-village' ||
    art === 'cliff-hamlet-hillside';
  const bark = material(scene, 'woodland-bark', variedWoodland ? Color3.White() : appearance.bark);
  const canopy = material(
    scene,
    'woodland-canopy',
    variedWoodland ? Color3.White() : appearance.canopy,
  );
  const scrub = material(scene, 'scrub-leaf', variedWoodland ? Color3.White() : appearance.scrub);
  const trunkData: MeshData = { positions: [], indices: [], colors: [] };
  const crownData: MeshData = { positions: [], indices: [], colors: [] };
  const scrubData: MeshData = { positions: [], indices: [], colors: [] };
  const candidates = specification.cells.flatMap((cell, index) =>
    cell.vegetation && !suppressedCellIndices.has(index) ? [{ cell, index }] : [],
  );
  const stride = Math.max(1, Math.ceil(candidates.length / 100));
  for (let ordinal = 0; ordinal < candidates.length; ordinal += stride) {
    const { cell, index } = candidates[ordinal];
    const placementHash = (index * 47 + 31) % 101;
    if (art === 'cliff-hamlet' && placementHash < 37) continue;
    const column = index % model.cellsX;
    const row = Math.floor(index / model.cellsX);
    const spread = art === 'cliff-hamlet' ? 0.76 : art === 'barricade-trial' ? 0.64 : 0.32;
    const inset = (1 - spread) / 2;
    const x =
      model.bounds.minX + (column + inset + (spread * ((index * 17) % 13)) / 12) * model.spacingX;
    const z =
      model.bounds.minZ + (row + inset + (spread * ((index * 11) % 19)) / 18) * model.spacingZ;
    const sample = model.sample({ x, z });
    if (!sample) continue;
    const height = sample.heightMeters;
    if (variedWoodland) {
      const base = { x, y: height, z };
      if (cell.vegetation === 'scrub') growScrubCluster(scrubData, model, base, index);
      else growWoodlandTree(trunkData, crownData, base, index);
      continue;
    }
    const size =
      art === 'cliff-hamlet' ? 0.68 + ((index * 19) % 23) / 25 : 0.8 + ((index * 19) % 17) / 40;
    if (cell.vegetation === 'scrub') {
      // Keep one batched prism per occupied cell, but vary the trial's hedgerow-like profile.
      const barricadeSilhouette = placementHash % 3;
      const bottomRadius = art === 'barricade-trial' ? [0.4, 0.48, 0.34][barricadeSilhouette] : 0.6;
      const topRadius = art === 'barricade-trial' ? [0.09, 0.12, 0.075][barricadeSilhouette] : 0.14;
      const silhouetteHeight =
        art === 'barricade-trial' ? [1.05, 0.92, 1.28][barricadeSilhouette] : 0.95;
      const rotation =
        art === 'barricade-trial' ? index * 0.31 + placementHash * 0.07 : index * 0.31;
      addPrism(
        scrubData,
        x,
        height,
        z,
        bottomRadius * size,
        topRadius * size,
        silhouetteHeight * size,
        6,
        rotation,
      );
      if (art === 'cliff-hamlet' && placementHash > 76) {
        addPrism(
          scrubData,
          x + model.spacingX * 0.24,
          height,
          z - model.spacingZ * 0.16,
          0.42 * size,
          0.1 * size,
          0.7 * size,
          6,
          index * 0.31 + 0.8,
        );
      }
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

function blendedCornerColor(
  specification: Terrain,
  appearance: ArenaAppearance,
  cellX: number,
  cellZ: number,
  corner: number,
  centerWeight = 1.75,
): Color3 {
  const gridX = cellX + (corner === 1 || corner === 3 ? 1 : 0);
  const gridZ = cellZ + (corner >= 2 ? 1 : 0);
  let red = 0;
  let green = 0;
  let blue = 0;
  let weight = 0;
  for (const neighborZ of [gridZ - 1, gridZ]) {
    if (neighborZ < 0 || neighborZ >= specification.cellsZ) continue;
    for (const neighborX of [gridX - 1, gridX]) {
      if (neighborX < 0 || neighborX >= specification.cellsX) continue;
      const color =
        appearance.ground[
          specification.cells[neighborZ * specification.cellsX + neighborX].surface
        ];
      const neighborWeight = neighborX === cellX && neighborZ === cellZ ? centerWeight : 1;
      red += color.r * neighborWeight;
      green += color.g * neighborWeight;
      blue += color.b * neighborWeight;
      weight += neighborWeight;
    }
  }
  return new Color3(red / weight, green / weight, blue / weight);
}

function midpoint(a: PositionMeters, b: PositionMeters): PositionMeters {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

function addStratifiedCliffFace(
  data: MeshData,
  a: PositionMeters,
  b: PositionMeters,
  c: PositionMeters,
  appearance: ArenaAppearance,
  depth = 3,
): void {
  if (depth > 0) {
    const ab = midpoint(a, b);
    const bc = midpoint(b, c);
    const ca = midpoint(c, a);
    addStratifiedCliffFace(data, a, ab, ca, appearance, depth - 1);
    addStratifiedCliffFace(data, ab, b, bc, appearance, depth - 1);
    addStratifiedCliffFace(data, ca, bc, c, appearance, depth - 1);
    addStratifiedCliffFace(data, ab, bc, ca, appearance, depth - 1);
    return;
  }
  const centerY = (a.y + b.y + c.y) / 3;
  const centerX = (a.x + b.x + c.x) / 3;
  const centerZ = (a.z + b.z + c.z) / 3;
  const band = Math.floor((centerY + 0.25) / 0.9);
  const bandShade = [0.71, 0.84, 0.76, 0.9][Math.abs(band) % 4];
  const broadVariation = 0.04 * Math.sin(centerX * 0.21 + centerZ * 0.14);
  const color = appearance.ground.stone.scale(bandShade + broadVariation);
  const indices = [a, b, c].map((point) => vertex(data, point, color));
  data.indices.push(...indices);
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
  const marsh = art === 'marsh';
  const hillside = art === 'cliff-hamlet-hillside';
  for (let index = 0; index < specification.cells.length; index += 1) {
    const cell = specification.cells[index];
    const hash = (index * 73 + 19) % 101;
    // Barricade Trial inherits Meadow's detail population and placement seed.
    const point = cellPoint(
      model,
      index,
      art === 'meadow' || art === 'barricade-trial' ? 3 : art === 'ford' || marsh ? 7 : 11,
    );
    const sample = model.sample(point);
    if (!sample) continue;
    if (
      (art === 'meadow' || art === 'barricade-trial') &&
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
    if (art === 'ford' || marsh) {
      if (
        organicClusters < ARENA_ART_DETAIL_BUDGET.organicClusters &&
        cell.waterSurfaceMeters !== undefined &&
        hash < (marsh ? 23 : 42) &&
        (!marsh || (sample.waterDepthMeters > 0.01 && sample.waterDepthMeters < 0.13))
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
    if (art === 'cliff-hamlet' || hillside) {
      const verge = 0.52 + 0.3 * Math.sin(point.x * 0.7 - point.z * 0.42);
      if (
        organicClusters < 320 &&
        cell.surface === 'grass' &&
        !cell.vegetation &&
        hash < 16 + 30 * verge &&
        (hillside || hamletRoadWear(point) < 0.28)
      ) {
        addHamletGrass(organic, model, point, index, 0.11 + 0.34 * verge + (hash % 5) * 0.055);
        organicClusters += 1;
      }
      if (
        mineralClusters < ARENA_ART_DETAIL_BUDGET.mineralClusters &&
        cell.surface === 'stone' &&
        hash < 32
      ) {
        addPrism(
          mineral,
          point.x,
          sample.heightMeters + 0.006,
          point.z,
          0.12 + (hash % 5) * 0.035,
          0.08,
          0.08 + (hash % 3) * 0.035,
          6,
          index * 0.37,
        );
        mineralClusters += 1;
      }
    }
  }
  const result: Mesh[] = [];
  for (const [name, data, color] of [
    [
      `${art}-organic-detail`,
      organic,
      art === 'cliff-hamlet' || hillside ? Color3.White() : appearance.detail,
    ],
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
  const hillside = art === 'cliff-hamlet-hillside';
  const groundData: MeshData = { positions: [], indices: [], colors: [] };
  const waterData: MeshData = { positions: [], indices: [], colors: [] };
  for (let z = 0; z < model.cellsZ; z += 1) {
    for (let x = 0; x < model.cellsX; x += 1) {
      const cell = specification.cells[z * model.cellsX + x];
      const corners = model.cellCorners(x, z);
      const groundColor = appearance.ground[cell.surface];
      const shadeAt = (corner: PositionMeters) => {
        if (hillside) return hillsideGroundShade(corner);
        if (art === 'barricade-trial') {
          return (
            0.96 +
            0.045 * Math.sin(corner.x * 0.22 + corner.z * 0.16) +
            0.025 * Math.cos(corner.x * 0.37 - corner.z * 0.28)
          );
        }
        return (
          0.94 +
          0.065 * Math.sin(corner.x * 0.64 + corner.z * 0.39) +
          0.04 * Math.cos(corner.x * 1.3 - corner.z * 0.76)
        );
      };
      const groundIndices =
        art === 'cliff-hamlet'
          ? undefined
          : corners.map((corner, cornerIndex) =>
              vertex(
                groundData,
                corner,
                (art === 'barricade-trial' || hillside
                  ? blendedCornerColor(
                      specification,
                      appearance,
                      x,
                      z,
                      cornerIndex,
                      hillside ? 1 : undefined,
                    )
                  : groundColor
                ).scale(shadeAt(corner)),
              ),
            );
      for (const triangle of CELL_TRIANGLES) {
        if (art === 'cliff-hamlet') {
          const [a, b, c] = triangle.map((index) => corners[index]) as [
            PositionMeters,
            PositionMeters,
            PositionMeters,
          ];
          const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
          const ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
          const normalX = ab.y * ac.z - ab.z * ac.y;
          const normalY = ab.z * ac.x - ab.x * ac.z;
          const normalZ = ab.x * ac.y - ab.y * ac.x;
          const normalLength = Math.hypot(normalX, normalY, normalZ);
          const upward = normalLength > 0 ? Math.abs(normalY) / normalLength : 1;
          if (upward < 0.72) {
            addStratifiedCliffFace(groundData, a, b, c, appearance);
          } else {
            const triangleIndices = triangle.map((cornerIndex) => {
              const corner = corners[cornerIndex];
              const color = blendedCornerColor(specification, appearance, x, z, cornerIndex);
              return vertex(groundData, corner, hamletGroundColor(color, corner));
            });
            groundData.indices.push(...triangleIndices);
          }
        } else {
          groundData.indices.push(...triangle.map((index) => groundIndices![index]));
        }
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
  if (art === 'cliff-hamlet' || hillside) {
    const uv = new Float32Array((groundData.positions.length / 3) * 2);
    for (let index = 0; index < groundData.positions.length / 3; index += 1) {
      uv[index * 2] = groundData.positions[index * 3] / 3.2;
      uv[index * 2 + 1] =
        (groundData.positions[index * 3 + 2] + groundData.positions[index * 3 + 1] * 0.42) / 3.2;
    }
    ground.setVerticesData(VertexBuffer.UVKind, uv, false, 2);
    groundMaterial.diffuseTexture = createHamletGroundGrain(scene, hillside);
  }
  ground.material = groundMaterial;
  const groundBaseColors = Float32Array.from(groundData.colors);
  const groundSnowColors = Float32Array.from(groundData.colors);
  const snowEligible = Array.from({ length: groundData.positions.length / 3 }, (_, index) => {
    const sample = model.sample({
      x: groundData.positions[index * 3],
      z: groundData.positions[index * 3 + 2],
    });
    return sample === undefined || sample.waterDepthMeters <= 0.001;
  });
  const snowBuckets = 20;
  let snowBucket = -1;
  ground.setVerticesData(VertexBuffer.ColorKind, groundSnowColors, true, 4);
  const updateSnowCover = (snowDepthMillimeters: number | undefined) => {
    const cover = snowCoverFraction(snowDepthMillimeters);
    const nextBucket = Math.round(cover * snowBuckets);
    if (nextBucket === snowBucket) return nextBucket / snowBuckets;
    snowBucket = nextBucket;
    const blend = nextBucket / snowBuckets;
    for (let index = 0; index < snowEligible.length; index += 1) {
      const offset = index * 4;
      const vertexBlend = snowEligible[index] ? blend : 0;
      groundSnowColors[offset] =
        groundBaseColors[offset] + (SNOW_GROUND_COLOR.r - groundBaseColors[offset]) * vertexBlend;
      groundSnowColors[offset + 1] =
        groundBaseColors[offset + 1] +
        (SNOW_GROUND_COLOR.g - groundBaseColors[offset + 1]) * vertexBlend;
      groundSnowColors[offset + 2] =
        groundBaseColors[offset + 2] +
        (SNOW_GROUND_COLOR.b - groundBaseColors[offset + 2]) * vertexBlend;
    }
    ground.updateVerticesData(VertexBuffer.ColorKind, groundSnowColors, false, false);
    return blend;
  };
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
      ...buildVegetation(scene, root, model, specification, art, appearance, suppressedCellIndices),
      ...buildArtDetails(scene, root, model, specification, art, appearance),
      ...(art === 'cliff-hamlet' || hillside
        ? createCliffHamletLandscape(scene, root, model, art)
        : []),
    ],
    waterTriangles: waterData.indices.length / 3,
    updateSnowCover,
  };
}
