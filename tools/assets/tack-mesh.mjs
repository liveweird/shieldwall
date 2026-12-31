import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { BinaryStore, emptyPrimitive, encodeGlb, encodePrimitive } from './generate-warriors.mjs';
import { pivots as horsePivots } from './horse-fit.mjs';

export async function readTack(path, expectedHash) {
  const bytes = await readFile(path);
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha !== expectedHash)
    throw Error('This tack fit needs the measured source GLB with SHA-256 ' + expectedHash);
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
  return {
    sha,
    positions: attribute(source.attributes.POSITION),
    faces,
    uv: attribute(source.attributes.TEXCOORD_0),
    image: view(input.images[0].bufferView),
  };
}
export function createTack({
  sha,
  atlas,
  role,
  mesh,
  width,
  height,
  extraJoints = {},
  formation,
  pivots = horsePivots,
  rig = 'HorseRig',
  secondaryJoint = 'Crest',
}) {
  const store = new BinaryStore();
  const nodes = [],
    inverseBind = [];
  const bind = { ...pivots, ...extraJoints };
  const names = Object.keys(bind);
  for (const [name, [parent, x, y, z]] of Object.entries(bind)) {
    const parentIndex = names.indexOf(parent);
    const translation = [x, y, z].map((v, i) => v - (parent ? bind[parent][i + 1] : 0));
    if (parent) (nodes[parentIndex].children ??= []).push(nodes.length);
    nodes.push({ name, translation, rotation: [0, 0, 0, 1] });
    inverseBind.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1);
  }
  const skin = {
    name: rig,
    skeleton: 0,
    joints: names.map((_, i) => i),
    inverseBindMatrices: store.accessor(new Float32Array(inverseBind), 5126, 'MAT4'),
  };
  const part = emptyPrimitive(0);
  if (formation) part.colors = [];
  function vertex(position, [u, v], joint = 'Root', influence = 0, lift = 0) {
    const index = part.positions.length / 3;
    part.positions.push(...position);
    part.uvs.push((u + 0.5) / width, (v + 0.5) / height);
    if (formation) {
      const texel = 3 * (Math.round(v) * width + Math.round(u));
      for (let i = 0; i < 3; i++) {
        const s = formation.pixels[texel + i] / 255;
        part.colors.push(s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
      }
    }
    part.normals.push(0, 0, 0);
    part.joints.push(
      influence ? names.indexOf(joint) : 0,
      lift ? names.indexOf(secondaryJoint) : 0,
      0,
      0,
    );
    part.weights.push(influence, lift, Math.max(0, 1 - influence - lift), 0);
    return index;
  }
  function triangle(a, b, c, flip = false) {
    if (flip) [a, b] = [b, a];
    const p = part.positions;
    const ab = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]),
      ac = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
    const n = ab.map(
      (_, i) => ab[(i + 1) % 3] * ac[(i + 2) % 3] - ac[(i + 1) % 3] * ab[(i + 2) % 3],
    );
    if (Math.hypot(...n) < 1e-12) return;
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) part.normals[3 * i + k] += n[k];
    part.indices.push(a, b, c);
  }

  async function save() {
    for (let i = 0; i < part.normals.length; i += 3) {
      const n = part.normals.slice(i, i + 3),
        d = Math.hypot(...n);
      if (d < 1e-12) throw Error('Degenerate tack vertex ' + i / 3);
      for (let j = 0; j < 3; j++) part.normals[i + j] /= d;
    }
    const primitive = encodePrimitive(store, part);
    const body = nodes.length;
    nodes.push({ name: mesh, mesh: 0, skin: 0 });
    const images = formation
      ? undefined
      : [{ bufferView: store.add(atlas), mimeType: 'image/jpeg' }];
    const binary = store.finish();
    const model = encodeGlb(
      {
        asset: { version: '2.0', generator: 'Shieldwall ' + role.replace('-', ' ') + ' adapter' },
        scene: 0,
        scenes: [{ nodes: [0, body] }],
        nodes,
        meshes: [{ name: mesh, primitives: [primitive] }],
        skins: [skin],
        materials: [
          {
            name: 'TooledLeather',
            doubleSided: true,
            pbrMetallicRoughness: {
              baseColorTexture: formation ? undefined : { index: 0 },
              metallicFactor: 0.085,
              roughnessFactor: 0.72,
            },
          },
        ],
        images,
        textures: formation ? undefined : [{ source: 0 }],
        accessors: store.accessors,
        bufferViews: store.bufferViews,
        buffers: [{ byteLength: binary.length }],
        extras: {
          shieldwall: {
            quality: formation ? 'low' : 'high',
            role,
            sourceSha256: sha,
            fittedSourceSha256: formation?.fittedSourceSha256,
          },
        },
      },
      binary,
    );

    await writeFile(
      new URL('../../public/assets/' + role + (formation ? '-low' : '') + '.glb', import.meta.url),
      model,
    );
    console.log({
      triangles: part.indices.length / 3,
      vertices: part.positions.length / 3,
      bytes: model.length,
    });
    return createHash('sha256').update(model).digest('hex');
  }
  return { vertex, triangle, save, formation: !!formation };
}
