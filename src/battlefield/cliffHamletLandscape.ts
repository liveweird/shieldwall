import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexBuffer,
  VertexData,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { arenaAppearance } from './arenaArt.js';
import {
  createHamletGroundGrain,
  hamletGroundColor,
  hillsideGroundShade,
} from './cliffHamletGround.js';

interface Surface {
  positions: number[];
  indices: number[];
  colors: number[];
}

interface Ring {
  x: number;
  y: number;
  z: number;
  radius: number;
  color: Color3;
}

const APRON_OFFSETS = [1, 2.5, 4.5, 7, 10, 14, 19, 25, 32, 41, 52, 68, 94, 130];
const TREE_CAP = 94;
const appearance = arenaAppearance('cliff-hamlet');
type HamletLandscapeArt = 'cliff-hamlet' | 'cliff-hamlet-hillside';

function surface(): Surface {
  return { positions: [], indices: [], colors: [] };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smooth(value: number): number {
  const clamped = clamp(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

function variation(seed: number, offset: number): number {
  const mixed = Math.imul(seed + offset * 1327, 0x45d9f3b);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
}

function vertex(data: Surface, x: number, y: number, z: number, color: Color3): number {
  const index = data.positions.length / 3;
  data.positions.push(x, y, z);
  data.colors.push(color.r, color.g, color.b, 1);
  return index;
}

function mesh(scene: Scene, root: TransformNode, name: string, data: Surface): Mesh {
  const result = new Mesh(name, scene);
  const geometry = new VertexData();
  const normals: number[] = [];
  VertexData.ComputeNormals(data.positions, data.indices, normals);
  geometry.positions = data.positions;
  geometry.indices = data.indices;
  geometry.colors = data.colors;
  geometry.normals = normals;
  geometry.applyToMesh(result);
  const material = new StandardMaterial(`${name}-material`, scene);
  material.diffuseColor = Color3.White();
  material.specularColor = new Color3(0.018, 0.019, 0.014);
  material.emissiveColor = appearance.groundEmissive;
  material.backFaceCulling = false;
  result.material = material;
  result.parent = root;
  result.isPickable = false;
  result.checkCollisions = false;
  result.receiveShadows = true;
  return result;
}

function axis(minimum: number, maximum: number, cells: number): number[] {
  return [
    ...[...APRON_OFFSETS].reverse().map((offset) => minimum - offset),
    ...Array.from(
      { length: cells + 1 },
      (_, index) => minimum + ((maximum - minimum) * index) / cells,
    ),
    ...APRON_OFFSETS.map((offset) => maximum + offset),
  ];
}

function laneX(distance: number): number {
  return -1 - distance * 0.14 - 1.8 * Math.sin(distance * 0.105);
}

function createApron(
  scene: Scene,
  root: TransformNode,
  terrain: TerrainModel,
  art: HamletLandscapeArt,
) {
  const hillside = art === 'cliff-hamlet-hillside';
  const palette = arenaAppearance(art);
  const { minX, maxX, minZ, maxZ } = terrain.bounds;
  const xs = axis(minX, maxX, terrain.cellsX);
  const zs = axis(minZ, maxZ, terrain.cellsZ);
  const data = surface();
  const meadow = palette.ground.grass;
  const shadedMeadow = new Color3(0.22, 0.31, 0.13);
  const dryMeadow = new Color3(0.43, 0.43, 0.22);
  for (const z of zs) {
    for (const x of xs) {
      const edgeX = clamp(x, minX, maxX);
      const edgeZ = clamp(z, minZ, maxZ);
      const distance = Math.hypot(x - edgeX, z - edgeZ);
      const edge = terrain.sample({ x: edgeX, z: edgeZ })!;
      const broad = 0.5 + 0.5 * Math.sin(x * 0.085 - z * 0.072);
      const near = 0.5 + 0.5 * Math.sin(x * 0.35 + z * 0.24);
      const hill = (1.2 + 3.8 * broad + 0.6 * Math.cos(z * 0.18)) * smooth(distance / 23);
      const far = smooth(distance / 95);
      // Match the authored edge exactly before easing into rolling country.
      const height =
        edge.heightMeters * (1 - 0.45 * far) + hill + (near - 0.5) * smooth(distance / 7);
      const variation = Color3.Lerp(shadedMeadow, dryMeadow, broad * 0.72 + near * 0.28);
      const distanceSouth = Math.max(0, minZ - z);
      const roadWeight = smooth((2 - Math.abs(x - laneX(distanceSouth))) / 1.65);
      const roadside = hillside
        ? variation
        : Color3.Lerp(variation, palette.ground.earth, roadWeight * smooth(distanceSouth / 6));
      const edgePoint = { x: edgeX, z: edgeZ };
      const edgeSurface = palette.ground[edge.surface];
      const edgeColor = hillside
        ? edgeSurface.scale(hillsideGroundShade(edgePoint))
        : hamletGroundColor(Color3.Lerp(meadow, edgeSurface, 0.9), edgePoint);
      vertex(data, x, height, z, Color3.Lerp(edgeColor, roadside, smooth(distance / 8)));
    }
  }
  for (let row = 0; row < zs.length - 1; row += 1) {
    for (let column = 0; column < xs.length - 1; column += 1) {
      if (xs[column] >= minX && xs[column + 1] <= maxX && zs[row] >= minZ && zs[row + 1] <= maxZ)
        continue;
      const index = row * xs.length + column;
      data.indices.push(
        index,
        index + 1,
        index + xs.length + 1,
        index,
        index + xs.length + 1,
        index + xs.length,
      );
    }
  }
  const ground = mesh(scene, root, `${art}-landscape-ground`, data);
  const uv = new Float32Array((data.positions.length / 3) * 2);
  for (let index = 0; index < data.positions.length / 3; index += 1) {
    uv[index * 2] = data.positions[index * 3] / 3.2;
    uv[index * 2 + 1] =
      (data.positions[index * 3 + 2] + data.positions[index * 3 + 1] * 0.42) / 3.2;
  }
  ground.setVerticesData(VertexBuffer.UVKind, uv, false, 2);
  const groundMaterial = ground.material as StandardMaterial;
  if (hillside) {
    groundMaterial.specularColor.set(0.035, 0.035, 0.03);
    groundMaterial.emissiveColor = palette.groundEmissive;
  }
  groundMaterial.diffuseTexture = createHamletGroundGrain(scene, hillside);

  // Place every trunk and clump on the rendered triangle, including across the coarse outer grid.
  return (x: number, z: number) => {
    const column = xs.findIndex((value) => value > x) - 1;
    const row = zs.findIndex((value) => value > z) - 1;
    const u = (x - xs[column]) / (xs[column + 1] - xs[column]);
    const v = (z - zs[row]) / (zs[row + 1] - zs[row]);
    const index = row * xs.length + column;
    const a = data.positions[index * 3 + 1];
    const b = data.positions[(index + (u > v ? 1 : xs.length)) * 3 + 1];
    const c = data.positions[(index + xs.length + 1) * 3 + 1];
    return a + (b - a) * Math.abs(u - v) + (c - a) * Math.min(u, v);
  };
}

function addRings(data: Surface, rings: readonly Ring[], sides: number, seed: number): void {
  const start = data.positions.length / 3;
  const phase = variation(seed, 0) * Math.PI * 2;
  for (const [level, ring] of rings.entries()) {
    for (let side = 0; side < sides; side += 1) {
      const angle = phase + (side * Math.PI * 2) / sides;
      const radius = ring.radius * (0.8 + 0.36 * variation(seed, side + 1));
      const tint = ring.color.scale(0.87 + 0.24 * variation(seed, level * sides + side + 9));
      vertex(
        data,
        ring.x + Math.cos(angle) * radius,
        ring.y,
        ring.z + Math.sin(angle) * radius,
        tint,
      );
    }
    if (level === 0) continue;
    const bottom = start + (level - 1) * sides;
    const top = bottom + sides;
    for (let side = 0; side < sides; side += 1) {
      const next = (side + 1) % sides;
      data.indices.push(
        bottom + side,
        bottom + next,
        top + next,
        bottom + side,
        top + next,
        top + side,
      );
    }
  }
}

function addCrown(
  data: Surface,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  color: Color3,
  seed: number,
): void {
  addRings(
    data,
    [
      { x, y, z, radius: radius * 0.35, color: color.scale(0.56) },
      { x, y: y + height * 0.23, z, radius, color: color.scale(0.83) },
      { x: x + radius * 0.1, y: y + height * 0.68, z, radius: radius * 0.79, color },
      { x: x + radius * 0.17, y: y + height, z, radius: radius * 0.08, color: color.scale(1.13) },
    ],
    7,
    seed,
  );
}

function addTree(data: Surface, x: number, y: number, z: number, seed: number): void {
  const species = seed % 3;
  const height =
    (species === 0 ? 4.8 : species === 1 ? 4.1 : 5.3) * (0.76 + 0.43 * variation(seed, 77));
  const shift = (variation(seed, 78) - 0.5) * height * 0.21;
  const radius = height * (species === 0 ? 0.045 : species === 1 ? 0.024 : 0.033);
  const bark = species === 1 ? new Color3(0.65, 0.65, 0.53) : appearance.bark;
  addRings(
    data,
    [
      { x, y: y - 0.09, z, radius: radius * 1.2, color: bark.scale(0.76) },
      { x: x + shift * 0.28, y: y + height * 0.3, z, radius: radius * 0.69, color: bark },
      { x: x + shift, y: y + height * 0.82, z, radius: radius * 0.21, color: bark.scale(1.08) },
    ],
    6,
    seed,
  );
  if (species === 2) {
    const needles = new Color3(0.16, 0.29, 0.22).scale(0.85 + variation(seed, 79) * 0.35);
    for (let tier = 0; tier < 4; tier += 1) {
      const base = y + height * (0.21 + 0.164 * tier);
      const spread = height * (0.25 - tier * 0.045);
      addRings(
        data,
        [
          { x, y: base, z, radius: spread * 0.72, color: needles.scale(0.65) },
          { x, y: base + height * 0.043, z, radius: spread, color: needles },
          {
            x: x + shift * 0.65,
            y: base + height * 0.3,
            z,
            radius: 0.018,
            color: needles.scale(1.12),
          },
        ],
        7,
        seed + tier * 23,
      );
    }
    return;
  }
  const leaves = species === 0 ? new Color3(0.25, 0.36, 0.15) : new Color3(0.48, 0.53, 0.21);
  const crown = leaves.scale(0.78 + variation(seed, 80) * 0.46);
  const width = height * (species === 0 ? 0.28 : 0.19);
  addCrown(data, x + shift, y + height * 0.49, z, width, height * 0.49, crown, seed);
  for (let branch = 0; branch < 3; branch += 1) {
    const angle = (branch * Math.PI * 2) / 3 + variation(seed, 79);
    const rise = species === 0 ? 0.4 : 0.48 + 0.055 * branch;
    addCrown(
      data,
      x + shift + Math.cos(angle) * width * 0.61,
      y + height * rise,
      z + Math.sin(angle) * width * 0.8,
      width * 0.77,
      height * 0.35,
      crown.scale(0.82 + branch * 0.09),
      seed + branch * 29,
    );
  }
}

/** Static scenery beyond the authored heightfield. Only nearby woodland extends the shadow map. */
export function createCliffHamletLandscape(
  scene: Scene,
  root: TransformNode,
  terrain: TerrainModel,
  art: HamletLandscapeArt = 'cliff-hamlet',
): Mesh[] {
  const groundHeight = createApron(scene, root, terrain, art);
  const woodland = surface();
  const distantWoodland = surface();
  const verge = surface();
  const { minX, maxX, minZ, maxZ } = terrain.bounds;
  let trees = 0;
  for (let row = -7; row < 20; row += 1) {
    for (let column = -7; column < 18; column += 1) {
      const seed = (row + 8) * 199 + (column + 8) * 31;
      const x = minX + (column + variation(seed, 1)) * 5;
      const z = minZ + (row + variation(seed, 2)) * 5;
      const edgeDistance = Math.hypot(x - clamp(x, minX, maxX), z - clamp(z, minZ, maxZ));
      const distanceSouth = Math.max(0, minZ - z);
      if (
        edgeDistance < 2.1 ||
        edgeDistance > 38 ||
        (art === 'cliff-hamlet' && z < minZ && Math.abs(x - laneX(distanceSouth)) < 5.5)
      )
        continue;
      const belt = Math.sin(x * 0.13 + z * 0.09) * 0.16 + Math.cos(z * 0.21 - x * 0.08) * 0.13;
      const opening = distanceSouth > 0 && Math.abs(x) < 15 ? 0.28 : 0;
      const grove = variation(seed, 5) + belt - opening;
      const y = groundHeight(x, z);
      const foliage = edgeDistance < 9 ? woodland : distantWoodland;
      if (grove > 0.75 && edgeDistance >= 3.6 && trees < TREE_CAP) {
        addTree(foliage, x, y, z, seed);
        trees += 1;
      } else if (grove > 0.48 && edgeDistance < 16) {
        const bush = new Color3(0.31, 0.37, 0.16).scale(0.72 + 0.46 * variation(seed, 6));
        addCrown(
          foliage,
          x,
          y - 0.08,
          z,
          0.51 + variation(seed, 7) * 0.32,
          0.48 + variation(seed, 8) * 0.34,
          bush,
          seed,
        );
      }
      if (edgeDistance > 11 || variation(seed, 13) < 0.25) continue;
      const height = 0.13 + 0.44 * variation(seed, 15);
      const leaf = new Color3(0.46, 0.45, 0.2).scale(0.69 + variation(seed, 16) * 0.4);
      for (let blade = 0; blade < 5; blade += 1) {
        const angle = variation(seed, blade + 17) * Math.PI * 2;
        const dx = Math.cos(angle);
        const dz = Math.sin(angle);
        const baseX = x + dx * 0.17;
        const baseZ = z + dz * 0.17;
        const base = groundHeight(baseX, baseZ) - 0.015;
        const first = vertex(verge, baseX - dz * 0.044, base, baseZ + dx * 0.044, leaf.scale(0.61));
        vertex(verge, baseX + dz * 0.044, base, baseZ - dx * 0.044, leaf.scale(0.71));
        vertex(
          verge,
          baseX + dx * height * 0.37,
          base + height * (0.64 + 0.1 * blade),
          baseZ + dz * height * 0.37,
          leaf,
        );
        verge.indices.push(first, first + 1, first + 2);
      }
    }
  }
  if (verge.indices.length) mesh(scene, root, `${art}-landscape-verge`, verge);
  if (distantWoodland.indices.length) {
    const distant = mesh(scene, root, `${art}-landscape-distant-woodland`, distantWoodland);
    distant.receiveShadows = false;
  }
  return woodland.indices.length ? [mesh(scene, root, `${art}-landscape-woodland`, woodland)] : [];
}
