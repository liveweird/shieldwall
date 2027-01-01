// Shared adapter for the owner's textured ComfyUI sculpts. Each input supplies
// its own measured landmarks, segmentation, weights and pose corrections.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { MeshoptSimplifier } from 'meshoptimizer';
import {
  BinaryStore,
  JOINTS,
  ellipsoid,
  emptyPrimitive,
  encodeGlb,
  encodePrimitive,
  makeAnimations,
} from './generate-warriors.mjs';

export function smooth(v) {
  const a = Math.max(0, Math.min(1, v));
  return a * a * (3 - 2 * a);
}

// Diffuse bone influences along welded cloth edges. Keep fixed neighbours
// in the average without changing their own rigid weights.
export function smoothCloth(cloth, passes) {
  for (let pass = 0; pass < passes; pass++) {
    const next = cloth.map(({ weights, neighbors }) => {
      const result = { ...weights };
      for (const n of neighbors)
        for (const [bone, w] of Object.entries(n.weights))
          if (w > 0.001) result[bone] = (result[bone] ?? 0) + w / neighbors.size;
      for (const bone of Object.keys(result)) result[bone] *= 0.5;
      return result;
    });
    cloth.forEach((v, i) => {
      v.weights = next[i];
    });
  }
}
export async function importSculpt({
  sha256,
  name,
  role,
  faction = 'reed',
  output,
  world,
  mirrorX = true,
  leveled,
  pivots,
  skinWeights,
  partAt,
  fitEquipment,
  fitClip,
  claspPoint,
  makeShield,
  extraGear,
  paint,
  hairMask,
  measure = ([, y]) => y,
  segment,
  prepare,
  joinEquipment = true,
  packTexture,
  jointPosition = world,
  equipment = { Spear: 'Hand.R', Shield: 'Hand.L' },
  finish,
}) {
  const source = await readFile(process.argv[2]);
  const sha = createHash('sha256').update(source).digest('hex');
  if (sha !== sha256)
    throw Error('Unexpected sculpt hash. Refit landmarks before importing a different mesh.');
  const length = source.readUInt32LE(12);
  const input = JSON.parse(source.toString('utf8', 20, 20 + length));
  const view = (index) => {
    const { byteOffset, byteLength } = input.bufferViews[index];
    const start = 28 + length + byteOffset;
    return source.subarray(start, start + byteLength);
  };
  function attribute(index, Type = Float32Array) {
    const accessor = input.accessors[index];
    const data = view(accessor.bufferView);
    return new Type(data.buffer, data.byteOffset, data.byteLength / Type.BYTES_PER_ELEMENT);
  }
  const primitive = input.meshes[0].primitives[0];
  const { POSITION, NORMAL, TEXCOORD_0, TANGENT } = primitive.attributes;
  const pos = attribute(POSITION),
    uv = attribute(TEXCOORD_0),
    normal = attribute(NORMAL),
    tangent = attribute(TANGENT);
  await MeshoptSimplifier.ready;
  const sourceIndices = attribute(primitive.indices, Uint32Array);
  const selected = prepare
    ? await prepare({
        pos,
        normal,
        tangent,
        uv,
        faces: sourceIndices,
        image: view(input.images[0].bufferView),
      })
    : sourceIndices;
  const [indices, error] = MeshoptSimplifier.simplifyWithAttributes(
    selected,
    pos,
    3,
    uv,
    2,
    [0.05, 0.05],
    null,
    Math.min(42000 * 3, selected.length),
    0.012,
    ['Prune'],
  );

  function point(i) {
    return leveled(pos[3 * i] * 1000, pos[3 * i + 1] * 1000, pos[3 * i + 2] * 1000);
  }

  const regions = segment?.(indices, point);
  const store = new BinaryStore();
  const nodes = [],
    nodeByJoint = new Map(),
    origins = new Map(),
    inverseBind = [];
  for (const [name, parent, offset] of JOINTS) {
    const base = origins.get(parent) ?? [0, 0, 0];
    const xyz = pivots[name] ? jointPosition(pivots[name]) : base.map((v, i) => v + offset[i]);
    origins.set(name, xyz);
    nodeByJoint.set(name, nodes.length);
    if (parent) (nodes[nodeByJoint.get(parent)].children ??= []).push(nodes.length);
    nodes.push({ name, translation: xyz.map((v, i) => v - base[i]), rotation: [0, 0, 0, 1] });
    inverseBind.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -xyz[0], -xyz[1], -xyz[2], 1);
  }

  const gear = Object.keys(equipment);
  const parts = new Map();
  for (const name of ['Body', ...gear.slice().reverse()]) {
    parts.set(name, { ...emptyPrimitive(0), remap: new Map(), tangents: [], points: [] });
  }
  function append(name, i) {
    const part = parts.get(name);
    if (part.remap.has(i)) return part.remap.get(i);
    const index = part.points.length;
    part.remap.set(i, index);
    const xyz = point(i);
    part.points.push(xyz);
    part.uvs.push(uv[i * 2], uv[i * 2 + 1]);
    const vector = (v, k) => leveled(mirrorX ? -v[k] : v[k], v[k + 1], v[k + 2]);
    part.normals.push(...vector(normal, i * 3));
    part.tangents.push(...vector(tangent, i * 4), (mirrorX ? -1 : 1) * tangent[i * 4 + 3]);
    const weights = name === 'Body' ? skinWeights(xyz, regions?.get(i)) : { [equipment[name]]: 1 };
    const pairs = Object.entries(weights)
      .filter(([, w]) => w > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const total = pairs.reduce((sum, [, w]) => sum + w, 0);
    for (let k = 0; k < 4; k++) {
      part.joints.push(pairs[k] ? nodeByJoint.get(pairs[k][0]) : 0);
      part.weights.push(pairs[k] ? pairs[k][1] / total : 0);
    }
    return index;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      d = indices[i + 2];
    const A = point(a),
      B = point(b),
      D = point(d);
    const name = partAt(
      A.map((v, k) => (v + B[k] + D[k]) / 3),
      regions?.get(a),
    );
    if (!name) continue;
    parts
      .get(name)
      .indices.push(append(name, a), append(name, mirrorX ? d : b), append(name, mirrorX ? b : d));
  }
  // UV islands can split one physical point into several indices. Give both sides of
  // each equipment cut the exact same fitted position and rigid hand influence.
  const seams = new Map();
  for (const name of [...gear, 'Body']) {
    const part = parts.get(name);
    const heights = part.points.map((xyz) => measure(xyz, name)),
      lo = Math.min(...heights),
      hi = Math.max(...heights);
    console.log(name, part.indices.length / 3, part.points.length, lo, hi);
    for (const [i, xyz] of part.points.entries()) {
      const [x, y, z] = xyz;
      const key = xyz.join(',');
      const seam = seams.get(key);
      if (joinEquipment && name === 'Body' && seam) {
        part.positions.push(...seam.position);
        part.joints.splice(4 * i, 4, seam.bone, 0, 0, 0);
        part.weights.splice(4 * i, 4, 1, 0, 0, 0);
        continue;
      }
      const p = world([x, y, z]);
      if (name !== 'Body') fitEquipment?.(name, p, xyz, lo, hi);
      if (name !== 'Body') seams.set(key, { position: p, bone: part.joints[4 * i] });
      part.positions.push(...p);
    }
  }

  finish?.({ parts, origins, nodeByJoint });
  const cloth = {
    name: name.replaceAll(' ', ''),
    doubleSided: true,
    pbrMetallicRoughness: {
      metallicFactor: 0.62,
      baseColorTexture: { index: 0 },
      metallicRoughnessTexture: { index: 1 },
    },
    normalTexture: { index: 2, scale: 0.75 },
    occlusionTexture: { index: 1, strength: 0.6 },
  };

  const { data: albedo, info } = await sharp(view(input.images[0].bufferView))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const body = parts.get('Body');

  const strands = hairMask(body, albedo, info);
  const surfaces = await paint?.({
    albedo,
    info,
    uv,
    point,
    indices,
    regions,
    faces: attribute(primitive.indices, Uint32Array),
  });
  console.log('Hair vertices', strands.length);
  const images = [];
  for (let i = 0; i < 3; i++) {
    const painted = i === 0 && paint ? albedo : surfaces?.[i];
    const layer = (
      painted
        ? sharp(painted, { raw: { width: info.width, height: info.height, channels: 3 } })
        : sharp(view(input.images[i].bufferView))
    ).resize(i === 0 ? 2048 : 1024);
    const texture = await (packTexture ? await packTexture(layer, i) : layer)
      .jpeg({ quality: i === 0 ? 92 : 87, chromaSubsampling: '4:4:4' })
      .toBuffer();
    images.push({ bufferView: store.add(texture), mimeType: 'image/jpeg' });
  }
  const materials = [
    cloth,
    {
      name: 'LeaderGold',
      pbrMetallicRoughness: {
        baseColorFactor: [0.87, 0.49, 0.11, 1],
        metallicFactor: 0.45,
        roughnessFactor: 0.48,
      },
    },
  ];
  if (makeShield || extraGear) {
    materials.push({
      name: makeShield ? (faction === 'hill' ? 'HillShield' : 'ReedShield') : 'ArcherGear',
      doubleSided: true,
      pbrMetallicRoughness: { metallicFactor: 0.13, roughnessFactor: 0.64 },
    });
    if (makeShield) parts.set('Shield', makeShield(origins.get('Hand.L')));
    if (extraGear)
      for (const [name, part] of Object.entries(extraGear(nodeByJoint, origins)))
        parts.set(name, part);
  }
  // Overlay a gilt boss on the cloak clasp for the observed leader only.
  const clasp = emptyPrimitive(1);
  const [cx, cy, cz] = world(claspPoint);
  ellipsoid(clasp, [cx, cy, cz], [0.082, 0.071, 0.023], 'Chest', 24, 10);
  ellipsoid(clasp, [cx, cy, cz + 0.019], [0.043, 0.038, 0.019], 'Chest', 20, 8);
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    ellipsoid(
      clasp,
      [cx + 0.06 * Math.cos(a), cy + 0.05 * Math.sin(a), cz + 0.016],
      [0.008, 0.008, 0.007],
      'Chest',
      8,
      5,
    );
  }
  parts.set('LeaderCloak', clasp);
  const meshes = [],
    sceneNodes = [0];
  for (const [name, part] of parts) {
    const encoded = encodePrimitive(store, part);
    if (part.tangents)
      encoded.attributes.TANGENT = store.accessor(
        new Float32Array(part.tangents),
        5126,
        'VEC4',
        34962,
      );
    sceneNodes.push(nodes.length);
    nodes.push({
      name,
      skin: 0,
      mesh: meshes.length,
      extras: {
        role: name.toLowerCase(),
        defaultVisible: name === 'Body',
        ...(name === 'Body' ? { strands } : {}),
      },
    });
    meshes.push({ name, primitives: [encoded] });
  }
  const skin = {
    name: 'WarriorRig',
    inverseBindMatrices: store.accessor(new Float32Array(inverseBind), 5126, 'MAT4'),
    skeleton: 0,
    joints: [...nodeByJoint.values()],
  };
  const animations = makeAnimations(store, nodeByJoint, (clip) => fitClip(clip, origins));
  const binary = store.finish();
  const model = encodeGlb(
    {
      asset: { version: '2.0', generator: 'Shieldwall ' + name + ' adapter' },
      scene: 0,
      scenes: [{ nodes: sceneNodes }],
      nodes,
      meshes,
      skins: [skin],
      materials,
      images,
      textures: images.map((_, source) => ({ source, sampler: 0 })),
      samplers: input.samplers,
      animations,
      accessors: store.accessors,
      bufferViews: store.bufferViews,
      buffers: [{ byteLength: binary.length }],
      extras: {
        shieldwall: {
          sourceSha256: sha,
          faction,
          culture: 'norse',
          quality: 'high',
          role,
        },
      },
    },
    binary,
  );
  await writeFile(new URL('../../public/assets/' + output, import.meta.url), model);
  console.log('Simplification error', error, 'bytes', model.length);
}
