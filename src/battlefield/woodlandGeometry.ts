import { Color3 } from '@babylonjs/core';
import type { PositionMeters } from '../../packages/contracts/src/index.js';
import type { TerrainModel } from '../../packages/simulation/src/terrain.js';

interface Surface {
  positions: number[];
  indices: number[];
  colors: number[];
}

type Ring = readonly [elevation: number, radius: number, shade: number];

const BARK: readonly Ring[] = [
  [0, 1, 0.63],
  [0.23, 0.84, 0.83],
  [0.58, 0.67, 1.03],
  [1, 0.34, 0.88],
];
const BIRCH_TRUNK: readonly Ring[] = [
  [0, 1, 0.62],
  [0.19, 0.87, 0.94],
  [0.26, 0.83, 0.6],
  [0.52, 0.68, 1.06],
  [0.61, 0.65, 0.72],
  [1, 0.34, 0.98],
];
const ROUND_CANOPY: readonly Ring[] = [
  [0, 0.44, 0.57],
  [0.28, 1, 0.82],
  [0.67, 0.77, 1.02],
  [1, 0.24, 1.09],
];
const NEEDLE_TIER: readonly Ring[] = [
  [0, 0.52, 0.63],
  [0.12, 1, 0.8],
  [0.54, 0.59, 0.98],
  [1, 0.08, 1.12],
];

const DARK_BARK = new Color3(0.27, 0.19, 0.12);
const BIRCH_BARK = new Color3(0.61, 0.57, 0.44);
const OAK_LEAF = new Color3(0.3, 0.43, 0.16);
const BIRCH_LEAF = new Color3(0.43, 0.49, 0.21);
const PINE_LEAF = new Color3(0.13, 0.31, 0.23);
const SHRUB_LEAVES = [
  new Color3(0.29, 0.43, 0.18),
  new Color3(0.43, 0.41, 0.2),
  new Color3(0.22, 0.37, 0.23),
];
const VERGE = new Color3(0.5, 0.5, 0.25);

function grain(seed: number, channel: number): number {
  const mixed = Math.imul(seed + channel * 977, 0x45d9f3b);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
}

function vertex(data: Surface, x: number, y: number, z: number, tint: Color3, shade: number) {
  data.positions.push(x, y, z);
  data.colors.push(tint.r * shade, tint.g * shade, tint.b * shade, 1);
}

function rings(
  data: Surface,
  base: PositionMeters,
  shape: readonly Ring[],
  radius: number,
  height: number,
  tint: Color3,
  seed: number,
  lean: number,
) {
  const sides = 6;
  const start = data.positions.length / 3;
  const rotation = grain(seed, 1) * Math.PI * 2;
  for (const [level, [elevation, width, shade]] of shape.entries()) {
    for (let side = 0; side < sides; side += 1) {
      const angle = rotation + (side * Math.PI * 2) / sides;
      const edge = radius * width * (0.8 + 0.38 * grain(seed, side + 3));
      vertex(
        data,
        base.x + Math.cos(angle) * edge + Math.sin(rotation) * elevation * lean,
        base.y + height * elevation,
        base.z + Math.sin(angle) * edge,
        tint,
        shade * (0.8 + 0.35 * grain(seed, level * sides + side + 11)),
      );
    }
  }
  for (let level = 1; level < shape.length; level += 1) {
    const lower = start + (level - 1) * sides;
    const upper = lower + sides;
    for (let side = 0; side < sides; side += 1) {
      const next = (side + 1) % sides;
      data.indices.push(lower + side, lower + next, upper + next);
      data.indices.push(lower + side, upper + next, upper + side);
    }
  }
  const top = start + (shape.length - 1) * sides;
  for (let side = 1; side < sides - 1; side += 1) {
    data.indices.push(start, start + side + 1, start + side);
    data.indices.push(top, top + side, top + side + 1);
  }
}

/** Use three contrasting profiles on cells already observed as woodland. */
export function growWoodlandTree(
  bark: Surface,
  canopy: Surface,
  base: PositionMeters,
  seed: number,
): void {
  const species = Math.floor(grain(seed, 41) * 3);
  const size = 0.84 + 0.33 * grain(seed, 61);
  const lean = 0.24 + 0.2 * grain(seed, 62);
  const birch = species === 1;

  rings(
    bark,
    base,
    birch ? BIRCH_TRUNK : BARK,
    (birch ? 0.13 : 0.23) * size,
    (birch ? 3.55 : 3.07) * size,
    birch ? BIRCH_BARK : DARK_BARK,
    seed,
    lean,
  );
  if (species === 2) {
    for (let tier = 0; tier < 3; tier += 1) {
      rings(
        canopy,
        { ...base, y: base.y + (0.95 + tier * 0.7) * size },
        NEEDLE_TIER,
        (1.04 - tier * 0.21) * size,
        1.34 * size,
        PINE_LEAF,
        seed + tier * 37,
        lean * 0.35,
      );
    }
    return;
  }

  const radius = (birch ? 0.85 : 1.32) * size;
  const tint = birch ? BIRCH_LEAF : OAK_LEAF;
  const offset = (grain(seed, 43) - 0.5) * 1.5 * size;
  rings(
    canopy,
    { x: base.x + offset, y: base.y + (birch ? 2.12 : 1.5) * size, z: base.z },
    ROUND_CANOPY,
    radius,
    (birch ? 1.55 : 2.07) * size,
    tint,
    seed + 13,
    lean,
  );
  rings(
    canopy,
    { x: base.x - offset, y: base.y + (birch ? 1.72 : 1.96) * size, z: base.z + radius * 0.58 },
    ROUND_CANOPY,
    radius * 0.75,
    (birch ? 1.59 : 1.61) * size,
    tint,
    seed + 67,
    -lean,
  );
}

/** Keep shrub foliage and low verge grass in one batch around each scrub sample. */
export function growScrubCluster(
  data: Surface,
  model: TerrainModel,
  base: PositionMeters,
  seed: number,
): void {
  const size = 0.77 + 0.35 * grain(seed, 23);
  const tint = SHRUB_LEAVES[seed % SHRUB_LEAVES.length];
  for (let branch = 0; branch < 3; branch += 1) {
    const angle = grain(seed, 26) * Math.PI * 2 + branch * 2.4;
    const spread = 0.13 + 0.2 * grain(seed, 29 + branch);
    const x = base.x + Math.cos(angle) * spread;
    const z = base.z + Math.sin(angle) * spread;
    const y = model.sample({ x, z })?.heightMeters;
    if (y === undefined) continue;
    rings(
      data,
      { x, y, z },
      ROUND_CANOPY,
      (0.39 + branch * 0.055) * size,
      (0.62 + branch * 0.135) * size,
      tint,
      seed + branch * 73,
      0.24 * size,
    );
  }

  for (let blade = 0; blade < 5; blade += 1) {
    const angle = grain(seed, 38 + blade) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const x = base.x + dx * (0.38 + blade * 0.045);
    const z = base.z + dz * (0.38 + blade * 0.045);
    const y = model.sample({ x, z })?.heightMeters;
    if (y === undefined) continue;
    const length = (0.15 + 0.32 * grain(seed, 47 + blade)) * size;
    const start = data.positions.length / 3;
    vertex(data, x - dz * 0.026, y, z + dx * 0.026, VERGE, 0.55);
    vertex(data, x + dz * 0.026, y, z - dx * 0.026, VERGE, 0.61);
    vertex(data, x + dx * 0.12, y + length, z + dz * 0.12, VERGE, 1.08);
    data.indices.push(start, start + 1, start + 2);
  }
}
