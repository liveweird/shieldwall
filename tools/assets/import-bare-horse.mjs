import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { BinaryStore, emptyPrimitive, encodeGlb, encodePrimitive } from './generate-warriors.mjs';
import { aligned, fit, pivots, weights } from './horse-fit.mjs';
import { paintSurface } from './paint-surface.mjs';

const bytes = await readFile(process.argv[2]);
const sha = createHash('sha256').update(bytes).digest('hex');
if (sha !== '3de7c0dff0c1284ef453a516d9965cd58d655832db3881e792c237b30baeba8f')
  throw Error('Unexpected bare horse sculpt. Refit the measured landmarks for this file.');
const length = bytes.readUInt32LE(12);
const input = JSON.parse(bytes.toString('utf8', 20, 20 + length));
function view(index) {
  const { byteOffset, byteLength } = input.bufferViews[index];
  const start = length + 28 + byteOffset;
  return bytes.subarray(start, start + byteLength);
}
function attribute(index, Type = Float32Array) {
  const data = view(input.accessors[index].bufferView);
  return new Type(data.buffer, data.byteOffset, data.length / Type.BYTES_PER_ELEMENT);
}

const source = input.meshes[0].primitives[0];
const { POSITION, NORMAL, TEXCOORD_0, TANGENT } = source.attributes;
const pos = attribute(POSITION),
  uv = attribute(TEXCOORD_0),
  normal = attribute(NORMAL),
  tangent = attribute(TANGENT);
await MeshoptSimplifier.ready;
const [indices, error] = MeshoptSimplifier.simplifyWithAttributes(
  attribute(source.indices, Uint32Array),
  pos,
  3,
  uv,
  2,
  [0.05, 0.05],
  null,
  42000 * 3,
  0.012,
  ['Prune'],
);
const store = new BinaryStore();
const nodes = [],
  inverseBind = [];
const names = Object.keys(pivots);
for (const [name, [parent, x, y, z]] of Object.entries(pivots)) {
  const parentIndex = names.indexOf(parent);
  const translation = [x, y, z].map((v, i) => v - (parent ? pivots[parent][i + 1] : 0));
  if (parent) (nodes[parentIndex].children ??= []).push(nodes.length);
  nodes.push({ name, translation, rotation: [0, 0, 0, 1] });
  inverseBind.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1);
}
const skin = {
  name: 'HorseRig',
  skeleton: 0,
  joints: names.map((_, i) => i),
  inverseBindMatrices: store.accessor(new Float32Array(inverseBind), 5126, 'MAT4'),
};
const part = emptyPrimitive(0);
const tangents = [],
  remap = new Map();
const unit = (v) => {
  const m = Math.hypot(...v);
  return v.map((n) => n / m);
};
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
for (const i of indices) {
  if (!remap.has(i)) {
    remap.set(i, remap.size);
    const original = pos.subarray(3 * i, 3 * i + 3);
    const p = aligned(...original),
      world = fit(p);
    part.positions.push(...world);
    part.uvs.push(uv[i * 2], uv[i * 2 + 1]);
    // Transform the original tangent plane through the local deformation.
    // On a flattened sole the normal is vertical and the tangent stays horizontal.
    function direction(v) {
      const offset = fit(aligned(...original.map((a, k) => a + 0.0001 * v[k])));
      return offset.map((a, k) => a - world[k]);
    }
    const t = tangent.subarray(i * 4, i * 4 + 3),
      n = normal.subarray(i * 3, i * 3 + 3);
    const tangentVector = direction(t);
    const normalVector = cross(tangentVector, direction(cross(n, t)));
    if (Math.hypot(...normalVector) < 1e-12) {
      part.normals.push(0, -1, 0);
      tangents.push(1, 0, 0, tangent[i * 4 + 3]);
    } else {
      part.normals.push(...unit(normalVector));
      tangents.push(...unit(tangentVector), tangent[i * 4 + 3]);
    }
    const influences = Object.entries(weights(world, p)).filter(([, w]) => w > 0);
    for (let k = 0; k < 4; k++) {
      const [bone, w] = influences[k] ?? ['Root', 0];
      part.joints.push(names.indexOf(bone));
      part.weights.push(w);
    }
  }
  part.indices.push(remap.get(i));
}
const primitive = encodePrimitive(store, part);
primitive.attributes.TANGENT = store.accessor(new Float32Array(tangents), 5126, 'VEC4', 34962);
const body = nodes.length;
nodes.push({ name: 'HorseBody', mesh: 0, skin: 0 });

// Retain the bay coat, dark points, mane and forehead star. Lift the darkest
// values and neutralise the spurious yellow cast on the inner thighs.
const { data, info } = await sharp(view(input.images[0].bufferView))
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += 3) {
  const r = data[i],
    g = data[i + 1],
    b = data[i + 2];
  const yellow = Math.max(0, g - 0.55 * r) * Math.min(1, Math.max(0, (r - b - 28) / 50));
  data[i] = Math.min(255, r * 1.03 + 6);
  data[i + 1] = Math.min(255, g * 1.04 + 7 - 0.95 * yellow);
  data[i + 2] = Math.min(255, b * 1.04 + 7);
}
// The single-view bake closed both eyelids. Project iris, pupil and a small
// catchlight across the UV islands on each measured eye socket.
paintSurface(
  {
    info,
    uv,
    faces: attribute(source.indices, Uint32Array),
    point: (i) => fit(aligned(...pos.subarray(3 * i, 3 * i + 3))),
  },
  (x, y, z) => y > 1.47 && y < 1.63 && z > 0.78 && z < 1.02 && Math.abs(x) > 0.035,
  (i, x, y, z) => {
    const left = x > 0;
    const d = Math.abs(x) - (left ? 0.112 : 0.084);
    const f = z - 0.904;
    const u = (f * 0.86 - d * 0.51) / 0.037;
    const v = (y - 1.544 + 0.01 * u) / 0.021;
    const r = u * u + v * v + 0.32 * Math.abs(u * v);
    if (r > 1.2 || Math.abs(d) > 0.046) return;
    const light = Math.max(0, 0.62 - v);
    let color = [27, 17, 14];
    if (r < 0.71) color = [53 + 32 * light, 27 + 19 * light, 14 + 10 * light];
    if (((u - 0.09) / 0.51) ** 2 + ((v - 0.02) / 0.49) ** 2 < 1) color = [15, 11, 10];
    if ((u - 0.24) ** 2 + ((v - 0.3) * 0.62) ** 2 < 0.018) color = [249, 231, 199];
    const opacity = Math.min(1, (1.2 - r) * 3.2);
    for (let k = 0; k < 3; k++) data[i + k] += opacity * (color[k] - data[i + k]);
  },
);
const images = [];
for (const i of [0, 1, 2]) {
  const texture = i === 0 ? sharp(data, { raw: info }) : sharp(view(input.images[i].bufferView));
  const image = await texture
    .resize(i === 0 ? 2048 : 1024)
    .jpeg({ quality: i === 0 ? 93 : 87, chromaSubsampling: '4:4:4' })
    .toBuffer();
  images.push({ bufferView: store.add(image), mimeType: 'image/jpeg' });
}
const material = {
  name: 'BayCoat',
  pbrMetallicRoughness: {
    baseColorTexture: { index: 0 },
    metallicFactor: 0,
    roughnessFactor: 0.94,
    metallicRoughnessTexture: { index: 1 },
  },
  normalTexture: { index: 2, scale: 0.55 },
  occlusionTexture: { index: 1, strength: 0.44 },
};
const binary = store.finish();
const model = encodeGlb(
  {
    asset: { version: '2.0', generator: 'Shieldwall bare horse adapter' },
    scene: 0,
    scenes: [{ nodes: [0, body] }],
    nodes,
    meshes: [{ name: 'HorseBody', primitives: [primitive] }],
    skins: [skin],
    materials: [material],
    images,
    textures: images.map((_, source) => ({ source, sampler: 0 })),
    samplers: input.samplers,
    accessors: store.accessors,
    bufferViews: store.bufferViews,
    buffers: [{ byteLength: binary.length }],
    extras: { shieldwall: { quality: 'high', role: 'horse', sourceSha256: sha } },
  },
  binary,
);
await writeFile(new URL('../../public/assets/bare-horse.glb', import.meta.url), model);
console.log({ triangles: indices.length / 3, vertices: remap.size, error, bytes: model.length });
