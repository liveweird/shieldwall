import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { redFormationShield } from './mounted-pike-gear.mjs';
import { BinaryStore, encodeGlb } from './generate-warriors.mjs';

const assets = new URL('../../public/assets/', import.meta.url);
const sourceAssets = {
  horse: 'bare-horse',
  dog: 'bare-dog',
  dromedary: 'bare-dromedary',
  tack: 'riding-tack',
  pike: 'green-pike',
  'mounted-green-pike': 'mounted-green-pike',
  'mounted-red-pike': 'mounted-red-pike',
  'cart-driver': 'cart-driver',
  'red-axe-dromedary': 'red-axe-dromedary',
  'green-axe-dromedary': 'green-axe-dromedary',
  'green-axe-handler': 'green-axe-handler',
  'red-axe-handler': 'red-axe-handler',
  axe: 'green-axe',
  bow: 'green-bow',
  sword: 'green-sword',
  'red-pike': 'red-pike',
  'red-axe': 'red-axe',
  'red-bow': 'red-bow',
  'red-sword': 'red-sword',
};
const defaultSelections = ['pike', 'axe', 'bow'];
const triangleTargets = {
  HorseBody: 3600,
  DogBody: 3200,
  DromedaryBody: 3600,
  RidingTack: 1500,
  Body: 1800,
  Spear: 220,
  Axe: 300,
  Sword: 260,
  Bow: 440,
  Shield: 380,
  Quiver: 420,
  StowedShield: 380,
  StowedSword: 130,
  LeaderCloak: 160,
};
const componentTypes = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const componentCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function openModel(bytes) {
  const jsonLength = bytes.readUInt32LE(12);
  const binaryStart = 28 + jsonLength;
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  if (
    bytes.readUInt32LE(0) !== 0x46546c67 ||
    bytes.readUInt32LE(4) !== 2 ||
    gltf.buffers.length !== 1 ||
    gltf.buffers[0].uri ||
    gltf.extensionsUsed?.length
  )
    throw new Error('Expected an embedded Shieldwall GLB without extensions.');

  function view(index) {
    const { byteOffset = 0, byteLength, byteStride, buffer } = gltf.bufferViews[index];
    if (byteStride || buffer !== 0) throw new Error('Expected a packed buffer view.');
    return bytes.subarray(binaryStart + byteOffset, binaryStart + byteOffset + byteLength);
  }

  function accessor(index) {
    const definition = gltf.accessors[index];
    const { componentType, type, count, byteOffset = 0, bufferView } = definition;
    const ArrayType = componentTypes[componentType];
    const components = componentCounts[type];
    if (!ArrayType || !components || definition.sparse || definition.normalized)
      throw new Error('Unsupported accessor in the fitted model.');
    const data = view(bufferView);
    return new ArrayType(data.buffer, data.byteOffset + byteOffset, count * components);
  }

  return { gltf, view, accessor };
}

function simplificationAttributes(attributes, jointCount, strands) {
  const channels = [
    { source: attributes.NORMAL, count: 3, weight: 0.05 },
    ...(attributes.COLOR_0 ? [{ source: attributes.COLOR_0, count: 3, weight: 0.08 }] : []),
  ];
  const jointOffset = channels.reduce((sum, { count }) => sum + count, 0);
  const count = attributes.POSITION.length / 3;
  const stride = jointOffset + jointCount + 1;
  const values = new Float32Array(count * stride);
  const weights = [
    ...channels.flatMap(({ count, weight }) => Array(count).fill(weight)),
    ...Array(jointCount).fill(0.07),
    0.03,
  ];
  for (let vertex = 0; vertex < count; vertex++) {
    const start = vertex * stride;
    let offset = start;
    for (const { source, count } of channels) {
      values.set(source.subarray(vertex * count, (vertex + 1) * count), offset);
      offset += count;
    }
    // Joint indices are categorical. Compare per-joint influence, not the
    // numeric difference between joint IDs or the order of the four slots.
    for (let influence = 0; influence < 4; influence++) {
      const source = vertex * 4 + influence;
      const joint = attributes.JOINTS_0[source];
      values[offset + joint] += attributes.WEIGHTS_0[source];
    }
    values[start + stride - 1] = Number(strands.has(vertex));
  }
  return { values, stride, weights };
}

function compactAttribute(source, vertices, components) {
  const output = new source.constructor(vertices.length * components);
  for (const [index, vertex] of vertices.entries()) {
    const start = vertex * components;
    output.set(source.subarray(start, start + components), index * components);
  }
  return output;
}

function positionsFor(mesh, model) {
  return model.accessor(mesh.primitives[0].attributes.POSITION);
}

function pointKey(positions, vertex) {
  const offset = vertex * 3;
  return `${positions[offset]},${positions[offset + 1]},${positions[offset + 2]}`;
}

function srgbToLinear(byte) {
  const channel = byte / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function sampleColor(texture, uv, offset) {
  const { data, info } = texture;
  const x = Math.max(0, Math.min(info.width - 1, uv[offset] * info.width - 0.5));
  const y = Math.max(0, Math.min(info.height - 1, uv[offset + 1] * info.height - 0.5));
  const left = Math.floor(x);
  const top = Math.floor(y);
  const right = Math.min(left + 1, info.width - 1);
  const bottom = Math.min(top + 1, info.height - 1);
  const fx = x - left;
  const fy = y - top;
  const at = (col, row, channel) => srgbToLinear(data[(row * info.width + col) * 3 + channel]);
  return [0, 1, 2].map(
    (channel) =>
      (at(left, top, channel) * (1 - fx) + at(right, top, channel) * fx) * (1 - fy) +
      (at(left, bottom, channel) * (1 - fx) + at(right, bottom, channel) * fx) * fy,
  );
}

function weldMesh(attributes, indices, texture, strands) {
  const count = attributes.POSITION.length / 3;
  const unique = new Map();
  const remap = new Uint32Array(count);
  const representatives = [];
  const normals = [];
  const colors = [];
  const occurrences = [];
  const hair = new Set();
  const hasColors = texture || attributes.COLOR_0;
  for (let vertex = 0; vertex < count; vertex++) {
    const influence = vertex * 4;
    const weights = attributes.WEIGHTS_0.subarray(influence, influence + 4);
    const joints = attributes.JOINTS_0.subarray(influence, influence + 4);
    // Keep distinct coincident vertices when they deform differently.
    const key = `${pointKey(attributes.POSITION, vertex)}/${joints.join(',')}/${weights.join(',')}`;
    let output = unique.get(key);
    if (output === undefined) {
      output = representatives.length;
      unique.set(key, output);
      representatives.push(vertex);
      normals.push(0, 0, 0);
      if (hasColors) colors.push(0, 0, 0);
      occurrences.push(0);
    }
    remap[vertex] = output;
    occurrences[output]++;
    if (strands.has(vertex)) hair.add(output);
    const color = texture
      ? sampleColor(texture, attributes.TEXCOORD_0, vertex * 2)
      : attributes.COLOR_0?.subarray(vertex * 3, vertex * 3 + 3);
    for (let axis = 0; axis < 3; axis++) {
      normals[output * 3 + axis] += attributes.NORMAL[vertex * 3 + axis];
      if (color) colors[output * 3 + axis] += color[axis];
    }
  }
  for (const [vertex, source] of representatives.entries()) {
    const offset = vertex * 3;
    const normal = normals.slice(offset, offset + 3);
    const length = Math.hypot(...normal);
    for (let axis = 0; axis < 3; axis++) {
      normals[offset + axis] =
        length > 0 ? normal[axis] / length : attributes.NORMAL[source * 3 + axis];
      if (hasColors) colors[offset + axis] /= occurrences[vertex];
    }
  }
  const triangles = [];
  for (let index = 0; index < indices.length; index += 3) {
    const a = remap[indices[index]];
    const b = remap[indices[index + 1]];
    const c = remap[indices[index + 2]];
    if (a !== b && a !== c && b !== c) triangles.push(a, b, c);
  }
  return {
    attributes: {
      POSITION: compactAttribute(attributes.POSITION, representatives, 3),
      NORMAL: Float32Array.from(normals),
      ...(hasColors ? { COLOR_0: Float32Array.from(colors) } : {}),
      JOINTS_0: compactAttribute(attributes.JOINTS_0, representatives, 4),
      WEIGHTS_0: compactAttribute(attributes.WEIGHTS_0, representatives, 4),
    },
    representatives,
    indices: Uint32Array.from(triangles),
    strands: hair,
  };
}

function pointsFor(positions) {
  return new Set(
    Array.from({ length: positions.length / 3 }, (_, vertex) => pointKey(positions, vertex)),
  );
}

function lockedVertices(positions, seams) {
  const locks = new Uint8Array(positions.length / 3);
  const min = [0, 0, 0];
  const max = [0, 0, 0];
  for (let vertex = 0; vertex < locks.length; vertex++) {
    if (seams.has(pointKey(positions, vertex))) locks[vertex] = 1;
    for (let axis = 0; axis < 3; axis++) {
      const position = positions[vertex * 3 + axis];
      if (position < positions[min[axis] * 3 + axis]) min[axis] = vertex;
      if (position > positions[max[axis] * 3 + axis]) max[axis] = vertex;
    }
  }
  for (const vertex of [...min, ...max]) locks[vertex] = 1;
  return locks;
}

function simplifyMesh(
  mesh,
  model,
  store,
  jointCount,
  sourceStrands,
  seams,
  texture,
  lightlyFitted,
) {
  // Retain the painted reeds or stepped cross and the thin, angled rim.
  const mountedShield = mesh.name === 'Shield' && model.asset.startsWith('mounted-');
  const redRider = model.asset === 'mounted-red-pike';
  const driver = model.asset === 'cart-driver';
  const handlerBody =
    (model.asset.endsWith('-axe-handler') || model.asset.endsWith('-axe-dromedary')) &&
    mesh.name === 'Body';
  const target = mountedShield ? 790 : handlerBody ? 2100 : triangleTargets[mesh.name];
  if (!target || mesh.primitives.length !== 1)
    throw new Error(`Unexpected fitted mesh ${mesh.name}.`);
  const [primitive] = mesh.primitives;
  if ((primitive.mode !== undefined && primitive.mode !== 4) || primitive.targets)
    throw new Error(`Unsupported primitive in ${mesh.name}.`);
  const sourceAttributes = Object.fromEntries(
    Object.entries(primitive.attributes).map(([name, index]) => [name, model.accessor(index)]),
  );
  // The original atlas places even adjacent faces on separate UV islands.
  // Baking its colors before welding allows those edges to simplify without
  // moving texture coordinates from one part of the costume to another.
  const {
    attributes: welded,
    representatives,
    indices,
    strands,
  } = weldMesh(sourceAttributes, model.accessor(primitive.indices), texture, sourceStrands);
  // Use explicit color boundaries for the stepped cross. Interpolating
  // colors across a simplified disk turns the corners into spikes.
  const shield = mountedShield && redRider ? redFormationShield(welded, indices) : undefined;
  const attributes = shield?.attributes ?? welded;
  const { values, stride, weights } = simplificationAttributes(attributes, jointCount, strands);
  // Keep the animated cuffs separate from the close-fitting tunic.
  if (handlerBody) weights.fill(0.32, stride - jointCount - 1, stride - 1);
  if ((redRider || driver) && mesh.name === 'Body') weights.fill(0.165, 3, 6);
  if (mountedShield) weights.fill(0.42, 3, 6);
  // Preserve the cut edges the body shares with independent fitted gear and
  // the extremities of the original silhouette. Other open edges can simplify.
  function simplify(triangles, budget) {
    return MeshoptSimplifier.simplifyWithAttributes(
      triangles,
      attributes.POSITION,
      3,
      values,
      stride,
      weights,
      lockedVertices(attributes.POSITION, seams),
      Math.min(budget * 3, triangles.length),
      lightlyFitted ? 0.16 : 0.095,
      mesh.name === 'Body' || mesh.name === 'RidingTack' || lightlyFitted ? ['Prune'] : [],
    );
  }

  function simplifyRider() {
    // The fitted atlas separates the source torso, infantry head and
    // boots, and reconstructed cloth. Give each a share of the budget
    // so the dense seams can't crowd out the face or stirrup contacts.
    const groups = { torso: [], head: [], boots: [], repairs: [] };
    if (driver) groups.grips = [];
    const budgets = driver
      ? { torso: 1220, head: 775, boots: 395, repairs: 1360, grips: 530 }
      : { torso: 1510, head: 700, boots: 390, repairs: 760 };
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        offset = 2 * representatives[a];
      const u = sourceAttributes.TEXCOORD_0[offset],
        v = sourceAttributes.TEXCOORD_0[offset + 1];
      let region =
        u < 2 / 3
          ? 'torso'
          : v > 0.5
            ? 'repairs'
            : attributes.POSITION[3 * a + 1] > 1.4
              ? 'head'
              : 'boots';
      // Welding the cap and side vertices of a cuff exposes opposing
      // winding at the rim. Orient the triangles by the surface normal
      // so the simplifier sees a continuous closed sleeve.
      let b = indices[i + 1],
        c = indices[i + 2];
      if (region === 'repairs') {
        const p = attributes.POSITION,
          n = attributes.NORMAL;
        const ab = [0, 1, 2].map((k) => p[3 * b + k] - p[3 * a + k]);
        const ac = [0, 1, 2].map((k) => p[3 * c + k] - p[3 * a + k]);
        const winding = ab.reduce(
          (s, x, k) =>
            s + (x * ac[(k + 1) % 3] - ac[k] * ab[(k + 1) % 3]) * n[3 * a + ((k + 2) % 3)],
          0,
        );
        // Keep the fingers and the short loop of rein between the hands
        // readable, even when the much larger lap and cuffs simplify.
        if (driver && p[a * 3 + 1] > 1.09 && (v < 2 / 3 || (v < 5 / 6 && u < 7 / 9)))
          region = 'grips';
        if (winding < 0) [b, c] = [c, b];
      }
      groups[region].push(a, b, c);
    }
    const result = [];
    let maxError = 0;
    for (const [region, group] of Object.entries(groups)) {
      // Each closure bridges a gap in the sculpt. Simplify these small
      // components by shape without pruning away an entire joint.
      const [triangles, error] =
        region === 'repairs' || region === 'grips'
          ? MeshoptSimplifier.simplify(
              Uint32Array.from(group),
              attributes.POSITION,
              3,
              budgets[region] * 3,
              0.2,
              [],
            )
          : simplify(Uint32Array.from(group), budgets[region]);
      result.push(...triangles);
      maxError = Math.max(error, maxError);
    }
    return [result, maxError];
  }
  const [simplified, error] = shield
    ? [shield.indices, 0]
    : (redRider || driver) && mesh.name === 'Body'
      ? simplifyRider()
      : simplify(indices, target);
  const remap = new Map();
  const compact = Uint16Array.from(simplified, (vertex) => {
    if (!remap.has(vertex)) remap.set(vertex, remap.size);
    return remap.get(vertex);
  });
  if (remap.size > 65535) throw new Error(`Too many low-detail vertices in ${mesh.name}.`);
  const vertices = [...remap.keys()];
  const mappedAttributes = Object.fromEntries(
    Object.entries(attributes).map(([name, source]) => {
      const { componentType, type } =
        name === 'COLOR_0'
          ? { componentType: 5126, type: 'VEC3' }
          : model.gltf.accessors[primitive.attributes[name]];
      return [
        name,
        store.accessor(
          compactAttribute(source, vertices, componentCounts[type]),
          componentType,
          type,
          34962,
          name === 'POSITION',
        ),
      ];
    }),
  );
  const mappedStrands = [...strands]
    .filter((vertex) => remap.has(vertex))
    .map((vertex) => remap.get(vertex));
  console.log(
    `  ${mesh.name}: ${indices.length / 3} → ${compact.length / 3} triangles, error ${error.toFixed(4)}`,
  );
  return {
    mesh: {
      ...mesh,
      primitives: [
        {
          ...primitive,
          attributes: mappedAttributes,
          indices: store.accessor(compact, 5123, 'SCALAR', 34963),
        },
      ],
    },
    strands: mappedStrands,
    triangles: compact.length / 3,
  };
}

async function generate(asset) {
  const original = await readFile(new URL(`${asset}.glb`, assets));
  const model = { ...openModel(original), asset };
  const { gltf } = model;
  if (gltf.skins.length !== 1 || gltf.extras?.shieldwall?.quality !== 'high')
    throw new Error(`Expected the fitted high-detail ${asset} model.`);
  console.log(`${asset}:`);
  const store = new BinaryStore();
  const nodes = structuredClone(gltf.nodes);
  const primaryMesh =
    {
      'bare-dog': 'DogBody',
      'bare-dromedary': 'DromedaryBody',
      'bare-horse': 'HorseBody',
      'riding-tack': 'RidingTack',
    }[asset] ?? 'Body';
  const body = gltf.meshes.find(({ name }) => name === primaryMesh);
  if (!body) throw new Error('The fitted model needs a Body mesh.');
  const bodyPoints = pointsFor(positionsFor(body, model));
  const seams = new Set(
    gltf.meshes
      .filter((mesh) => mesh !== body)
      .flatMap((mesh) =>
        [...pointsFor(positionsFor(mesh, model))].filter((point) => bodyPoints.has(point)),
      ),
  );
  const textures = await Promise.all(
    gltf.materials.map((material) => {
      const color = material.pbrMetallicRoughness?.baseColorTexture;
      if (!color) return undefined;
      const image = gltf.images[gltf.textures[color.index].source];
      return sharp(model.view(image.bufferView))
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    }),
  );
  let triangles = 0;
  const meshes = gltf.meshes.map((mesh, index) => {
    const node = nodes.find(({ mesh }) => mesh === index);
    const strands = new Set(node?.extras?.strands);
    // At formation distance the archer carries both held and stowed variants.
    // Omit minor disconnected rivets and fittings to keep the full kit in budget.
    const lightlyFitted =
      asset.endsWith('-bow') && ['Shield', 'StowedShield', 'StowedSword'].includes(mesh.name);
    const result = simplifyMesh(
      mesh,
      model,
      store,
      gltf.skins[0].joints.length,
      strands,
      seams,
      textures[mesh.primitives[0].material],
      lightlyFitted,
    );
    if (strands.size > 0) node.extras.strands = result.strands;
    triangles += result.triangles;
    return result.mesh;
  });
  if (triangles > 4500)
    throw new Error(`The ${asset} distance model exceeds its 4,500-triangle budget.`);

  const copied = new Map();
  function copyAccessor(index) {
    if (!copied.has(index)) {
      const { componentType, type, min } = gltf.accessors[index];
      copied.set(
        index,
        store.accessor(model.accessor(index), componentType, type, undefined, !!min),
      );
    }
    return copied.get(index);
  }
  const skins = gltf.skins.map((skin) => ({
    ...skin,
    inverseBindMatrices: copyAccessor(skin.inverseBindMatrices),
  }));
  const animations = gltf.animations?.map((animation) => ({
    ...animation,
    samplers: animation.samplers.map((sampler) => ({
      ...sampler,
      input: copyAccessor(sampler.input),
      output: copyAccessor(sampler.output),
    })),
  }));
  const materials = gltf.materials.map((material, index) =>
    textures[index]
      ? {
          name: material.name,
          doubleSided: material.doubleSided,
          pbrMetallicRoughness: { metallicFactor: 0.1, roughnessFactor: 0.76 },
        }
      : material,
  );
  const binary = store.finish();
  const result = encodeGlb(
    {
      ...gltf,
      asset: { ...gltf.asset, generator: 'Shieldwall imported warrior distance mesh' },
      nodes,
      meshes,
      skins,
      animations,
      materials,
      images: undefined,
      textures: undefined,
      samplers: undefined,
      accessors: store.accessors,
      bufferViews: store.bufferViews,
      buffers: [{ byteLength: binary.length }],
      extras: {
        ...gltf.extras,
        shieldwall: {
          ...gltf.extras.shieldwall,
          quality: 'low',
          fittedSourceSha256: createHash('sha256').update(original).digest('hex'),
        },
      },
    },
    binary,
  );
  await writeFile(new URL(`${asset}-low.glb`, assets), result);
  console.log(`  Total: ${triangles} triangles, ${result.length} bytes.`);
}

const requestedSelections = process.argv.slice(2);
const selections = requestedSelections.length ? requestedSelections : defaultSelections;
if (selections.some((selection) => !Object.hasOwn(sourceAssets, selection)))
  throw new Error(`Expected one of: ${Object.keys(sourceAssets).join(', ')}.`);
await MeshoptSimplifier.ready;
for (const selection of new Set(selections)) await generate(sourceAssets[selection]);
