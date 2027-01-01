import { VertexBuffer, type AssetContainer, type Geometry, type Mesh } from '@babylonjs/core';

type Tint = readonly [number, number, number];
type Role = 'infantry' | 'axe' | 'archer';
// Linear colors. A close crop, a broad squared beard and a long forked beard
// need different profiles even when two men have the same hair color.
const profiles = [
  { hair: [0.58, 0.301, 0.099], length: 1, beard: 1, taper: 0.1, jaw: 1 },
  {
    hair: [0.071, 0.039, 0.026],
    length: 0.36,
    beard: 0.53,
    taper: 0,
    jaw: 1.13,
  },
  {
    hair: [0.52, 0.119, 0.04],
    length: 0.77,
    beard: 0,
    taper: 0,
    jaw: 0.96,
  },
  {
    hair: [0.41, 0.347, 0.279],
    length: 0.51,
    beard: 1.36,
    taper: 0.39,
    jaw: 1.05,
  },
  {
    hair: [0.193, 0.064, 0.022],
    length: 1.09,
    beard: 0.72,
    taper: 0.57,
    jaw: 0.92,
  },
  {
    hair: [0.74, 0.487, 0.219],
    length: 0.48,
    beard: 0.36,
    taper: 0.07,
    jaw: 1.1,
  },
  {
    hair: [0.094, 0.052, 0.032],
    length: 1.13,
    beard: 1.24,
    taper: 0.65,
    jaw: 0.95,
  },
  {
    hair: [0.297, 0.13, 0.061],
    length: 0.64,
    beard: 0.77,
    taper: 0.02,
    jaw: 1.1,
  },
  { hair: [0.12, 0.076, 0.049], length: 0.38, beard: 0, taper: 0, jaw: 1.08 },
  {
    hair: [0.62, 0.31, 0.12],
    length: 0.94,
    beard: 1.27,
    taper: 0.49,
    jaw: 0.98,
  },
  {
    hair: [0.33, 0.089, 0.032],
    length: 0.57,
    beard: 0.58,
    taper: 0.14,
    jaw: 1.14,
  },
  {
    hair: [0.182, 0.148, 0.119],
    length: 0.83,
    beard: 0.99,
    taper: 0.25,
    jaw: 0.95,
  },
] as const;

// Numbered formations walk the whole set before repeating. The prefix sets
// the starting point, independent of selection, load order and battle time.
export function warriorAppearanceIndex(entityId: string): number {
  const suffix = entityId.match(/\d+$/)?.[0] ?? '';
  let hash = 0;
  for (const c of entityId.slice(0, entityId.length - suffix.length))
    hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return (hash + 7 + Number(suffix.slice(-8))) % profiles.length;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));

// The imported head is a continuous surface. Blend the jaw and beard into
// the neck without removing triangles, and tint only the mapped strands.
function fittedSculpt(
  source: Geometry,
  strands: readonly number[],
  index: number,
  axe: boolean,
  material: string,
) {
  const profile = profiles[index];
  const positions = new Float32Array(source.getVerticesData(VertexBuffer.PositionKind)!);
  const sourceColors = source.getVerticesData(VertexBuffer.ColorKind);
  const stride = source.getVertexBuffer(VertexBuffer.ColorKind)?.getSize() ?? 4;
  const colors = sourceColors
    ? new Float32Array(sourceColors)
    : new Float32Array((positions.length / 3) * stride).fill(1);
  // Match each profile to the sculpt's own base shade, once per cached variant.
  // The fitted Hill warriors share a chestnut hair and beard base in sRGB.
  const chestnutHair =
    material === 'RedPike' ||
    material === 'RedAxe' ||
    material === 'RedBow' ||
    material === 'RedSword';
  const baseHair: Tint = chestnutHair
    ? [0.127, 0.053, 0.024]
    : axe
      ? [0.21, 0.095, 0.046]
      : profiles[0].hair;
  const tint = profile.hair.map((value, c) => {
    const ratio = value / baseHair[c];
    // The full beard on Red Sword shares its edge with the cheek.
    // Keep the lighter variants close to the warm base in the concept.
    if (material === 'RedSword' && ratio > 1) return Math.pow(ratio, 0.44);
    if (chestnutHair) return Math.pow(ratio, 0.73);
    return axe ? Math.min(3.2, Math.pow(ratio, 0.72)) : Math.min(1.75, ratio);
  });
  for (const vertex of strands) {
    for (let channel = 0; channel < tint.length; channel++)
      colors[vertex * stride + channel] *= tint[channel];
  }
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] - (axe ? 0.041 : 0.012),
      y = positions[i + 1] - (axe ? 0.049 : 0),
      z = positions[i + 2] - (axe ? 0.09 : 0);
    if (y < 1.46 || y > 1.72 || Math.abs(x) > 0.235) continue;
    // The head is turned in the bind pose. Work along its own forward axis.
    const forward = 0.84 * z - 0.54 * x;
    const side = 0.84 * x + 0.54 * z;
    const jaw =
      clamp((1.7 - y) / 0.12) * clamp((y - 1.46) / 0.045) * clamp((forward + 0.02) / 0.11);
    const width = jaw * side * (profile.jaw - 1 - profile.taper * 0.15);
    positions[i] += 0.84 * width;
    positions[i + 2] += 0.54 * width;
    const chin = clamp((forward - 0.08) / 0.08) * clamp((1.61 - y) / 0.1);
    const hair = clamp((-forward - 0.055) / 0.07) * clamp((1.64 - y) / 0.14);
    positions[i + 1] +=
      jaw * chin * (1 - profile.beard) * 0.05 +
      hair * (1 - profile.length) * 0.033 * clamp((y - 1.46) / 0.045);
  }
  const copy = source.copy(source.id + '-' + material + '-' + index);
  copy.setVerticesData(VertexBuffer.PositionKind, positions, false, 3);
  copy.setVerticesData(VertexBuffer.ColorKind, colors, false, stride);
  return copy;
}

const variants = new WeakMap<Geometry, Map<string, Geometry>>();

export function applyWarriorAppearance(
  container: AssetContainer,
  meshes: readonly Mesh[],
  entityId: string,
  role: Role = 'infantry',
): void {
  const body =
    container.transformNodes.find((node) => node.name === 'Body') ??
    container.meshes.find((node) => node.name === 'Body');
  const strands: number[] | undefined = body?.metadata?.gltf?.extras?.strands;
  if (!strands) return;
  const index = warriorAppearanceIndex(entityId);
  for (const mesh of meshes) {
    const source = mesh.geometry;
    const material = mesh.material?.name;
    if (!source || !material || !mesh.name.endsWith('Body')) continue;
    const key = role + index;
    let cache = variants.get(source);
    if (!cache) variants.set(source, (cache = new Map()));
    let geometry = cache.get(key);
    if (!geometry || geometry.isDisposed()) {
      geometry = fittedSculpt(source, strands, index, role === 'axe', material);
      cache.set(key, geometry);
    }
    geometry.applyToMesh(mesh);
  }
}
