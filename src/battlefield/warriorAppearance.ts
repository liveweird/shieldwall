import { VertexBuffer, type AssetContainer, type Geometry, type Mesh } from '@babylonjs/core';

type Tint = readonly [number, number, number];
type Role = 'infantry' | 'axe' | 'archer';
interface Region {
  name:
    | 'face'
    | 'mouth'
    | 'brow'
    | 'locks'
    | 'shade'
    | 'crown'
    | 'cap'
    | 'band'
    | 'forelock'
    | 'tail'
    | 'tie'
    | 'beard'
    | 'moustache'
    | 'helmet'
    | 'mantle'
    | 'strap';
  start: number;
  count: number;
  tint: Tint;
}
interface Appearance {
  faction: 'reed' | 'hill';
  culture: 'norse' | 'frankish';
  surfaces: Record<string, Region[]>;
}

// Linear colors. A close crop, a broad squared beard and a long forked beard
// need different profiles even when two men have the same hair color.
const profiles = [
  { hair: [0.58, 0.301, 0.099], length: 1, beard: 1, taper: 0.1, jaw: 1, nose: 1, brow: 0 },
  {
    hair: [0.071, 0.039, 0.026],
    length: 0.36,
    beard: 0.53,
    taper: 0,
    jaw: 1.13,
    nose: 0.78,
    brow: 0.003,
  },
  {
    hair: [0.52, 0.119, 0.04],
    length: 0.77,
    beard: 0,
    taper: 0,
    jaw: 0.96,
    nose: 1.09,
    brow: -0.002,
  },
  {
    hair: [0.41, 0.347, 0.279],
    length: 0.51,
    beard: 1.36,
    taper: 0.39,
    jaw: 1.05,
    nose: 1.04,
    brow: 0.005,
  },
  {
    hair: [0.193, 0.064, 0.022],
    length: 1.09,
    beard: 0.72,
    taper: 0.57,
    jaw: 0.92,
    nose: 0.92,
    brow: 0.001,
  },
  {
    hair: [0.74, 0.487, 0.219],
    length: 0.48,
    beard: 0.36,
    taper: 0.07,
    jaw: 1.1,
    nose: 0.81,
    brow: 0.004,
  },
  {
    hair: [0.094, 0.052, 0.032],
    length: 1.13,
    beard: 1.24,
    taper: 0.65,
    jaw: 0.95,
    nose: 1.08,
    brow: -0.002,
  },
  {
    hair: [0.297, 0.13, 0.061],
    length: 0.64,
    beard: 0.77,
    taper: 0.02,
    jaw: 1.1,
    nose: 0.96,
    brow: 0.002,
  },
  { hair: [0.12, 0.076, 0.049], length: 0.38, beard: 0, taper: 0, jaw: 1.08, nose: 0.85, brow: 0 },
  {
    hair: [0.62, 0.31, 0.12],
    length: 0.94,
    beard: 1.27,
    taper: 0.49,
    jaw: 0.98,
    nose: 1.04,
    brow: 0.003,
  },
  {
    hair: [0.33, 0.089, 0.032],
    length: 0.57,
    beard: 0.58,
    taper: 0.14,
    jaw: 1.14,
    nose: 0.88,
    brow: -0.001,
  },
  {
    hair: [0.182, 0.148, 0.119],
    length: 0.83,
    beard: 0.99,
    taper: 0.25,
    jaw: 0.95,
    nose: 1.09,
    brow: 0.004,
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

function fittedGeometry(
  source: Geometry,
  appearance: Appearance,
  regions: Region[],
  role: Role,
  index: number,
  low: boolean,
) {
  const profile = profiles[index];
  const archer = role === 'archer';
  const tied = role === 'axe' && index % 2 === 0;
  const beard = tied
    ? 1
    : archer
      ? index % 3 === 0
        ? 0
        : 0.22 + profile.beard * 0.19
      : role === 'axe'
        ? Math.max(0.65, profile.beard)
        : profile.beard;
  const whiskers = beard === 0 ? (archer || index === 8 ? 0 : 1.24) : Math.min(1.13, beard + 0.18);
  const length = archer ? 0.35 + profile.length * 0.42 : profile.length;
  const p = new Float32Array(source.getVerticesData(VertexBuffer.PositionKind)!);
  const colors = new Float32Array(source.getVerticesData(VertexBuffer.ColorKind)!);
  const stride = colors.length / (p.length / 3);
  const hidden = new Uint8Array(p.length / 3);
  let omit = false;
  for (const { name, start, count, tint } of regions) {
    if (
      (name === 'helmet' && role !== 'infantry') ||
      (name === 'crown' && (role === 'infantry' || (!low && archer))) ||
      ((name === 'cap' || name === 'band') && !archer) ||
      (name === 'forelock' && role !== 'axe') ||
      ((name === 'tail' || name === 'tie') && !tied) ||
      (name === 'mantle' && archer) ||
      (name === 'strap' && !archer) ||
      (name === 'beard' && beard === 0) ||
      (name === 'moustache' && whiskers === 0)
    ) {
      hidden.fill(1, start, start + count);
      omit = true;
      continue;
    }
    if (name === 'helmet' || name === 'strap' || (name === 'mantle' && role !== 'axe')) continue;
    for (let i = start; i < start + count; i++) {
      const j = 3 * i;
      const x = p[j],
        y = p[j + 1],
        z = p[j + 2];
      const side = Math.abs(x);
      const bottom = clamp((1.643 - y) / 0.17);
      const shade = name === 'shade' ? 0.5 : name === 'brow' ? 0.32 : 1;
      if (name === 'mantle') {
        // Draw the axe fighter's wool up over the weapon shoulder.
        p[j + 1] += x * 0.16 * clamp((1.56 - y) / 0.31);
        continue;
      }
      if (name === 'cap' || name === 'band' || name === 'tie' || (name === 'crown' && archer)) {
        const wool = appearance.faction === 'reed' ? [0.042, 0.122, 0.13] : [0.19, 0.19, 0.087];
        const gold = appearance.faction === 'reed' ? [0.87, 0.51, 0.15] : [0.72, 0.55, 0.32];
        const band = name === 'band' || name === 'tie' || (low && y > 1.757 && y < 1.791);
        const dye = band ? gold : wool;
        const weave = name === 'band' ? 0.94 + 0.21 * Math.sin((i - start) * Math.PI * 0.5) : 1;
        for (let c = 0; c < 3; c++)
          colors[i * stride + c] = dye[c] * weave * (0.94 + 0.06 * Math.sin(i * 3));
        continue;
      }
      if (name === 'face') {
        const jaw = clamp((1.693 - y) / 0.1);
        const bridge =
          clamp((z - 0.177) / 0.064) *
          clamp(1 - side / 0.04) *
          clamp(1 - Math.abs(1.676 - y) / 0.066);
        p[j] *= 1 + (profile.jaw - 1) * jaw;
        p[j + 2] +=
          bridge * (profile.nose - 1) * 0.064 +
          jaw * clamp((z - 0.12) / 0.07) * (profile.jaw - 1) * 0.04;
        const stubble = clamp((1.638 + side * 0.29 - y) * 24);
        for (let c = 0; c < 3; c++)
          colors[i * stride + c] *= 1 - stubble * (beard === 0 ? 0.36 : 0.12);
        continue;
      }
      if (name === 'mouth') {
        p[j] *= profile.jaw;
        p[j + 2] -= 0.034 * clamp(1 - beard * 2);
        continue;
      }
      if (name === 'beard') {
        p[j] *= profile.jaw * (1 - profile.taper * bottom);
        p[j + 1] = 1.62 + (y - 1.62) * (y < 1.62 ? beard : 1);
        if (index === 3 || index === 9) p[j + 1] += 0.043 * bottom ** 2 * clamp(1 - side / 0.041);
        p[j + 2] += bottom * (beard - 1) * 0.068;
      } else if (name === 'moustache') {
        p[j] *= profile.jaw * (0.74 + 0.26 * whiskers);
        p[j + 1] = 1.64 + (y - 1.64) * whiskers;
        p[j + 2] -= 0.022 * clamp(1 - beard * 1.72);
      } else if (name === 'brow') {
        p[j + 1] += profile.brow * (1.35 - side * 15);
      } else if (name === 'locks' || name === 'shade') {
        const weight = clamp((1.747 - y) / 0.2);
        // Keep the roots clear of the woven band and the temples cropped
        // close beneath the combed crest on the shorter axe cuts.
        const roots = clamp((y - 1.687) / 0.07);
        p[j] *= 1 - roots * (archer ? 0.21 : role === 'axe' ? 0.16 : 0.08);
        if (archer) p[j + 2] = 0.061 + (z - 0.061) * (1 - roots * 0.16);
        if (role === 'axe' && length < 0.7) p[j] *= 1 - clamp((z - 0.01) / 0.1) * 0.18;
        p[j + 1] += weight * 0.177 * (1 - length);
        p[j] *= 1 + weight * (length - 1) * 0.35;
        p[j + 2] -= weight * (length - 1) * 0.06;
      } else if (name === 'forelock' || name === 'crown') {
        const t = clamp((y - 1.74) / 0.19);
        const sweep = (index % 3) - 1;
        p[j] += sweep * 0.047 * t * t;
        p[j + 1] +=
          (profile.length - 0.65) * 0.055 * t + sweep * x * 0.175 * clamp((z - 0.05) / 0.13);
        p[j + 1] -= 0.024 * clamp((z - 0.124) / 0.06) * clamp(1 - side / 0.048) * (1 - t);
        p[j + 2] -= 0.024 * (1 - profile.length) * t;
      }
      for (let c = 0; c < 3; c++) {
        const at = i * stride + c;
        const baked = colors[at] / tint[c];
        const light = name === 'forelock' ? baked * (1.24 + 0.15 * Math.cos(i * 0.07)) : baked;
        const silver = (index === 3 || index === 11) && name === 'beard' ? 0.22 * bottom : 0;
        colors[at] = light * shade * (profile.hair[c] + silver);
      }
    }
  }
  const copy = source.copy(source.id + '-' + role + '-' + index);
  copy.setVerticesData(VertexBuffer.PositionKind, p, false, 3);
  copy.setVerticesData(VertexBuffer.ColorKind, colors, false, stride);
  if (omit) {
    // Sculpt regions contain complete disconnected surfaces. Removing whole
    // triangles keeps an archer's shoulder wrap out of the depth/shadow passes.
    const indices = source.getIndices()!;
    const kept: number[] = [];
    for (let i = 0; i < indices.length; i += 3)
      if (!hidden[indices[i]]) kept.push(indices[i], indices[i + 1], indices[i + 2]);
    copy.setIndices(kept);
  }
  return copy;
}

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
  const appearance: Appearance | undefined = body?.metadata?.gltf?.extras?.appearance;
  const strands: number[] | undefined = body?.metadata?.gltf?.extras?.strands;
  if (!appearance && !strands) return;
  const index =
    (warriorAppearanceIndex(entityId) + (appearance?.culture === 'frankish' ? 4 : 0)) %
    profiles.length;
  for (const mesh of meshes) {
    const source = mesh.geometry;
    const material = mesh.material?.name;
    if (!source || !material) continue;
    const regions =
      appearance?.surfaces[material] ?? (strands && mesh.name.endsWith('Body') ? [] : undefined);
    if (!regions) continue;
    const personal = Boolean(strands) || material === 'Complexion' || material === 'LowBodyPalette';
    if (
      !personal &&
      !regions.some(
        ({ name }) =>
          (name === 'strap' && role !== 'archer') ||
          (name === 'mantle' && role !== 'infantry') ||
          (name === 'helmet' && role !== 'infantry'),
      )
    )
      continue;
    const key = role + (personal ? index : '');
    let cache = variants.get(source);
    if (!cache) variants.set(source, (cache = new Map()));
    let geometry = cache.get(key);
    if (!geometry || geometry.isDisposed()) {
      geometry = strands
        ? fittedSculpt(source, strands, index, role === 'axe', material)
        : fittedGeometry(source, appearance!, regions, role, index, material === 'LowBodyPalette');
      cache.set(key, geometry);
    }
    geometry.applyToMesh(mesh);
  }
}
