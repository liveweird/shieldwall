import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BinaryStore, emptyPrimitive, encodeGlb, encodePrimitive } from './generate-warriors.mjs';
import { pivots } from './horse-fit.mjs';
import { surface, width, height } from './riding-surface.mjs';
import { fitTack } from './riding-tack.mjs';

const bytes = await readFile(process.argv[2]);
const sha = createHash('sha256').update(bytes).digest('hex');
if (sha !== 'd9d38d2bf894359e0dbf2386a5f8be35f7be2b3372ffcb850907b70111dc1bd3')
  throw Error('This tack fit needs the measured saddled_horse.glb.');
const length = bytes.readUInt32LE(12);
const input = JSON.parse(bytes.toString('utf8', 20, 20 + length));
function view(index) {
  const { byteOffset = 0, byteLength } = input.bufferViews[index];
  const start = length + 28 + byteOffset;
  return bytes.subarray(start, start + byteLength);
}
function attribute(index, Type = Float32Array) {
  const data = view(input.accessors[index].bufferView);
  return new Type(data.buffer, data.byteOffset, data.length / Type.BYTES_PER_ELEMENT);
}
const source = input.meshes[0].primitives[0],
  faces = attribute(source.indices, Uint32Array);
const { atlas, points, depthAt } = await surface({
  positions: attribute(source.attributes.POSITION),
  faces,
  uv: attribute(source.attributes.TEXCOORD_0),
  image: view(input.images[0].bufferView),
});
const store = new BinaryStore();
const nodes = [],
  inverseBind = [];
const bind = {
  ...pivots,
  'Iron.L': ['Root', 0.303, 0.665, -0.05],
  'Iron.R': ['Root', -0.303, 0.665, -0.05],
  Rein: ['Root', 0, 1.355, 0.124],
  Crest: ['Root', 0, 1.4, 0.21],
};
const names = Object.keys(bind);
for (const [name, [parent, x, y, z]] of Object.entries(bind)) {
  const parentIndex = names.indexOf(parent);
  const translation = [x, y, z].map((v, i) => v - (parent ? bind[parent][i + 1] : 0));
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
function vertex(position, [u, v], joint = 'Root', influence = 0, lift = 0) {
  const index = part.positions.length / 3;
  part.positions.push(...position);
  part.uvs.push((u + 0.5) / width, (v + 0.5) / height);
  part.normals.push(0, 0, 0);
  part.joints.push(influence ? names.indexOf(joint) : 0, lift ? names.indexOf('Crest') : 0, 0, 0);
  part.weights.push(influence, lift, Math.max(0, 1 - influence - lift), 0);
  return index;
}
function triangle(a, b, c, flip = false) {
  if (flip) [a, b] = [b, a];
  const p = part.positions;
  const ab = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]),
    ac = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
  const n = ab.map((_, i) => ab[(i + 1) % 3] * ac[(i + 2) % 3] - ac[(i + 1) % 3] * ab[(i + 2) % 3]);
  if (Math.hypot(...n) < 1e-12) return;
  for (const i of [a, b, c]) for (let k = 0; k < 3; k++) part.normals[3 * i + k] += n[k];
  part.indices.push(a, b, c);
}
// The generator omitted the offside stirrup. Isolate the entire near iron
// below its leather loop, flatten its skewed tread and reflect the casting.
const ironFaces = [];
const inside = ([x, y, z]) => x > 39 && y < -48 && z > -68 && z < 19;
for (let i = 0; i < faces.length; i += 3) {
  if (inside(points[faces[i]]) && inside(points[faces[i + 1]]) && inside(points[faces[i + 2]]))
    ironFaces.push(faces[i], faces[i + 1], faces[i + 2]);
}
await MeshoptSimplifier.ready;
const [iron] = MeshoptSimplifier.simplify(
  new Uint32Array(ironFaces),
  new Float32Array(points.flat()),
  3,
  3 * 950,
  0.01,
  ['Prune'],
);
for (const side of [1, -1]) {
  const remap = new Map();
  const ironJoint = side === 1 ? 'Iron.L' : 'Iron.R';
  for (let i = 0; i < iron.length; i += 3) {
    const tri = iron.subarray(i, i + 3);
    for (const id of tri)
      if (!remap.has(id)) {
        const [x, y, z] = points[id];
        const p = [
          side * (0.303 + 0.002 * (x - 57.5)),
          0.665 + 0.00235 * (y + 114),
          -0.05 + 0.00325 * (z + 22.5),
        ];
        remap.set(id, vertex(p, [70 - 3 * z, 955 - 3 * y], ironJoint, 1));
      }
    triangle(remap.get(tri[0]), remap.get(tri[1]), remap.get(tri[2]), side < 0);
  }
}
fitTack({ depthAt, triangle, vertex });
for (let i = 0; i < part.normals.length; i += 3) {
  const n = part.normals.slice(i, i + 3),
    d = Math.hypot(...n);
  if (d < 1e-12) throw Error('Degenerate tack vertex ' + i / 3);
  for (let j = 0; j < 3; j++) part.normals[i + j] /= d;
}
const primitive = encodePrimitive(store, part);
const body = nodes.length;
nodes.push({ name: 'RidingTack', mesh: 0, skin: 0 });
const images = [{ bufferView: store.add(atlas), mimeType: 'image/jpeg' }];
const binary = store.finish();
const model = encodeGlb(
  {
    asset: { version: '2.0', generator: 'Shieldwall riding tack adapter' },
    scene: 0,
    scenes: [{ nodes: [0, body] }],
    nodes,
    meshes: [{ name: 'RidingTack', primitives: [primitive] }],
    skins: [skin],
    materials: [
      {
        name: 'TooledLeather',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0.085,
          roughnessFactor: 0.72,
        },
      },
    ],
    images,
    textures: [{ source: 0 }],
    accessors: store.accessors,
    bufferViews: store.bufferViews,
    buffers: [{ byteLength: binary.length }],
    extras: { shieldwall: { quality: 'high', role: 'riding-tack', sourceSha256: sha } },
  },
  binary,
);
await writeFile(new URL('../../public/assets/riding-tack.glb', import.meta.url), model);
console.log({
  triangles: part.indices.length / 3,
  vertices: part.positions.length / 3,
  ironTriangles: iron.length / 3,
  bytes: model.length,
});
