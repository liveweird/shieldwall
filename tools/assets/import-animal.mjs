import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { BinaryStore, emptyPrimitive, encodeGlb, encodePrimitive } from './generate-warriors.mjs';

/** Fit a measured single-mesh sculpt and preserve its original tangent space and UVs. */
export async function importAnimal({
  role,
  sha256,
  rig,
  mesh,
  coat,
  aligned,
  fit,
  pivots,
  weights,
  preserveJoints = false,
  paint,
}) {
  const bytes = await readFile(process.argv[2]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha !== sha256)
    throw Error(`Unexpected bare ${role} sculpt. Refit the measured landmarks for this file.`);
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
  const names = Object.keys(pivots);
  const stride = preserveJoints ? 2 + names.length : 2;
  const attributes = preserveJoints ? new Float32Array((pos.length / 3) * stride) : uv;
  const positions = preserveJoints ? new Float32Array(pos.length) : pos;
  const costs = [0.05, 0.05];
  if (preserveJoints) {
    // Measure error on the fitted silhouette. A triangle across the elbow or
    // haunch can be flat at rest but stretch considerably during a stride.
    for (const name of names) costs.push(name === 'Root' ? 0.09 : 0.055);
    for (let i = 0; i < pos.length / 3; i++) {
      const p = aligned(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
      const world = fit(p);
      positions.set(world, 3 * i);
      attributes[i * stride] = uv[2 * i];
      attributes[i * stride + 1] = uv[2 * i + 1];
      for (const [bone, weight] of Object.entries(weights(world, p)))
        attributes[i * stride + 2 + names.indexOf(bone)] = weight;
    }
  }
  const [indices, error] = MeshoptSimplifier.simplifyWithAttributes(
    attribute(source.indices, Uint32Array),
    positions,
    3,
    attributes,
    stride,
    costs,
    null,
    42000 * 3,
    0.012,
    ['Prune'],
  );
  const store = new BinaryStore();
  const nodes = [],
    inverseBind = [];
  for (const [name, [parent, x, y, z]] of Object.entries(pivots)) {
    const parentIndex = names.indexOf(parent);
    const translation = [x, y, z].map((v, i) => v - (parent ? pivots[parent][i + 1] : 0));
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
      // Use a vertical normal when flattening a sole collapses its tangent plane.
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
      if (influences.length > 4) throw Error(`Too many joints at vertex ${i}.`);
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
  nodes.push({ name: mesh, mesh: 0, skin: 0 });

  const { data, info } = await sharp(view(input.images[0].bufferView))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  paint(data, {
    info,
    uv,
    faces: attribute(source.indices, Uint32Array),
    point: (i) => aligned(...pos.subarray(3 * i, 3 * i + 3)),
  });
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
    name: coat,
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
      asset: { version: '2.0', generator: `Shieldwall bare ${role} adapter` },
      scene: 0,
      scenes: [{ nodes: [0, body] }],
      nodes,
      meshes: [{ name: mesh, primitives: [primitive] }],
      skins: [skin],
      materials: [material],
      images,
      textures: images.map((_, source) => ({ source, sampler: 0 })),
      samplers: input.samplers,
      accessors: store.accessors,
      bufferViews: store.bufferViews,
      buffers: [{ byteLength: binary.length }],
      extras: { shieldwall: { quality: 'high', role, sourceSha256: sha } },
    },
    binary,
  );
  await writeFile(new URL(`../../public/assets/bare-${role}.glb`, import.meta.url), model);
  console.log({ triangles: indices.length / 3, vertices: remap.size, error, bytes: model.length });
}
