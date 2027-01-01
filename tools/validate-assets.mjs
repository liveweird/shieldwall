import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { validateBytes } from 'gltf-validator';
import measurements from '../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import frankishMeasurements from '../packages/simulation/src/frankishEquipmentMeasurements.json' with { type: 'json' };

const sides = ['reed', 'hill'];
const levels = ['high', 'low'];
const bundles = [
  { culture: 'norse', prefix: 'warrior', measurements },
  {
    culture: 'frankish',
    prefix: 'warrior-frankish',
    measurements: { ...measurements, ...frankishMeasurements },
  },
];
const requiredMeshes = ['Body', 'Shield', 'Spear', 'Sword', 'Axe', 'Bow', 'Quiver', 'LeaderCloak'];
const lowBodySourceMaterials = ['Cloth', 'Skin', 'LeatherWood', 'Iron'];
const lowEquipmentMaterials = {
  Shield: ['ShieldBoard', 'Iron', 'LeatherWood', 'Accent'],
  Spear: ['LeatherWood', 'Iron'],
  Sword: ['Iron', 'LeatherWood'],
  Axe: ['LeatherWood', 'Iron'],
  Bow: ['LeatherWood', 'LeatherWood'],
  Quiver: ['LeatherWood', 'LeatherWood', 'Accent'],
  LeaderCloak: ['Cloak', 'Accent', 'Iron'],
};
const requiredAnimations = [
  'Idle',
  'March',
  'Melee',
  'Thrust',
  'Bow',
  'Guard',
  'GuardMarch',
  'GuardMelee',
  'GuardThrust',
  'Hit',
  'Block',
  'Fall',
];
const fittedGear = {
  pike: ['Spear', 'Shield'],
  sword: ['Sword', 'Shield'],
  bow: ['Bow', 'Quiver', 'Sword', 'Shield', 'StowedSword', 'StowedShield'],
  axe: ['Axe', 'Shield'],
};
const fittedVariants = {
  ...Object.fromEntries(
    ['green', 'red'].flatMap((faction) =>
      Object.entries(fittedGear).map(([role, meshes]) => [`${faction}-${role}`, meshes]),
    ),
  ),
  'mounted-green-pike': fittedGear.pike,
  'mounted-red-pike': fittedGear.pike,
  'green-axe-handler': fittedGear.axe,
  'red-axe-handler': fittedGear.axe,
  'green-axe-dromedary': fittedGear.axe,
  'red-axe-dromedary': fittedGear.axe,
  'cart-driver': [],
};

function readGlbJson(bytes) {
  if (
    bytes.length < 20 ||
    bytes.readUInt32LE(0) !== 0x46546c67 ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length ||
    bytes.readUInt32LE(16) !== 0x4e4f534a
  ) {
    throw new Error('Expected a complete glTF 2.0 binary with a JSON chunk.');
  }
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.toString('utf8', 20, 20 + length));
}

function binaryStart(bytes) {
  const header = 20 + bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(header + 4) !== 0x004e4942) {
    throw new Error('Expected the GLB JSON chunk to be followed by a binary chunk.');
  }
  return header + 8;
}

function bufferViewBytes(asset, bytes, bufferViewIndex) {
  const view = asset.bufferViews[bufferViewIndex];
  const start = binaryStart(bytes) + (view.byteOffset ?? 0);
  return bytes.subarray(start, start + view.byteLength);
}

function readAccessor(asset, bytes, accessorIndex) {
  const accessor = asset.accessors[accessorIndex];
  const view = asset.bufferViews[accessor.bufferView];
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
  const component = {
    5123: { bytes: 2, read: 'readUInt16LE' },
    5126: { bytes: 4, read: 'readFloatLE' },
  }[accessor.componentType];
  if (!components || !component || accessor.sparse) {
    throw new Error(`Unsupported accessor ${accessorIndex} in asset validation.`);
  }
  const start = binaryStart(bytes) + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? components * component.bytes;
  return Array.from({ length: accessor.count }, (_, element) =>
    Array.from({ length: components }, (_, axis) =>
      bytes[component.read](start + element * stride + axis * component.bytes),
    ),
  );
}

// The renderer removes complete surfaces by the first index of each
// triangle. A cross-region triangle would leave a hole or a stray sliver.
function validateAppearance(asset, bytes, body, filename, culture, faction, level) {
  const appearance = body.extras?.appearance;
  if (appearance?.culture !== culture || appearance.faction !== faction)
    throw new Error(filename + ': missing or mismatched appearance metadata.');
  const required = new Set(['face', 'locks', 'beard', 'helmet', 'mantle', 'crown']);
  if (level === 'high')
    for (const name of [
      'forelock',
      'cap',
      'band',
      'brow',
      'shade',
      'moustache',
      'mouth',
      'tie',
      'tail',
      'strap',
    ])
      required.add(name);
  for (const [surface, ranges] of Object.entries(appearance.surfaces)) {
    const primitive = asset.meshes[body.mesh].primitives.find(
      (p) => asset.materials[p.material].name === surface,
    );
    if (!primitive || primitive.attributes.COLOR_0 === undefined)
      throw new Error(filename + ': missing appearance surface ' + surface);
    const owners = new Uint16Array(asset.accessors[primitive.attributes.POSITION].count);
    for (const [i, { name, start, count, tint }] of ranges.entries()) {
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(count) ||
        count <= 0 ||
        start < 0 ||
        start + count > owners.length ||
        tint.length !== 3 ||
        !tint.every((v) => Number.isFinite(v) && v > 0) ||
        owners.subarray(start, start + count).some(Boolean)
      )
        throw new Error(filename + ': invalid appearance range ' + name);
      owners.fill(i + 1, start, start + count);
      required.delete(name);
    }
    const indices = readAccessor(asset, bytes, primitive.indices);
    for (let i = 0; i < indices.length; i += 3) {
      const owner = owners[indices[i][0]];
      if (owner !== owners[indices[i + 1][0]] || owner !== owners[indices[i + 2][0]])
        throw new Error(filename + ': triangle crosses appearance ranges in ' + surface);
    }
  }
  if (required.size)
    throw new Error(filename + ': missing appearance ranges ' + [...required].join(', '));
}

function decodeRgbaPng(bytes) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!bytes.subarray(0, 8).equals(signature)) throw new Error('Expected an embedded PNG image.');
  let offset = 8;
  let width;
  let height;
  const compressed = [];
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6) throw new Error('Expected an 8-bit RGBA palette.');
    } else if (type === 'IDAT') {
      compressed.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(compressed));
  if (!width || !height || raw.length !== height * (1 + width * 4)) {
    throw new Error('Unexpected embedded palette dimensions or payload length.');
  }
  const pixels = [];
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    if (raw[row] !== 0) throw new Error('Expected filter-0 palette rows.');
    for (let x = 0; x < width; x++)
      pixels.push([...raw.subarray(row + 1 + x * 4, row + 5 + x * 4)]);
  }
  return { width, height, pixels };
}

function assertEqual(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(message);
}

function assertVectorNear(actual, expected, tolerance, message) {
  if (
    actual.length !== expected.length ||
    actual.some((component, index) => Math.abs(component - expected[index]) > tolerance)
  ) {
    throw new Error(message);
  }
}

function validateLowBodyPalette(asset, bytes, filename) {
  const body = asset.meshes.find(({ name }) => name === 'Body');
  if (body.primitives.length !== 1)
    throw new Error(`${filename}: low Body must use one primitive.`);
  const primitive = body.primitives[0];
  const attributes = primitive.attributes;
  const requiredAttributes = [
    ['POSITION', 5126, 'VEC3'],
    ['NORMAL', 5126, 'VEC3'],
    ['TEXCOORD_0', 5126, 'VEC2'],
    ['TEXCOORD_1', 5126, 'VEC2'],
    ['COLOR_0', 5126, 'VEC3'],
    ['JOINTS_0', 5123, 'VEC4'],
    ['WEIGHTS_0', 5126, 'VEC4'],
  ];
  const position = asset.accessors[attributes.POSITION];
  for (const [semantic, componentType, type] of requiredAttributes) {
    const accessor = asset.accessors[attributes[semantic]];
    if (!accessor || accessor.componentType !== componentType || accessor.type !== type) {
      throw new Error(`${filename}: Body ${semantic} must be ${componentType}/${type}.`);
    }
    if (accessor.count !== position.count) {
      throw new Error(`${filename}: Body ${semantic} does not cover every vertex.`);
    }
  }
  const indexAccessor = asset.accessors[primitive.indices];
  if (indexAccessor.componentType !== 5123 || indexAccessor.type !== 'SCALAR') {
    throw new Error(`${filename}: Body must retain unsigned-short triangle indices.`);
  }
  const material = asset.materials[primitive.material];
  const pbr = material?.pbrMetallicRoughness;
  assertEqual(pbr?.baseColorFactor, [1, 1, 1, 1], `${filename}: Body base factor must be white.`);
  if ((material.alphaMode ?? 'OPAQUE') !== 'OPAQUE' || material.doubleSided) {
    throw new Error(`${filename}: Body palette material must be opaque and single-sided.`);
  }
  if (pbr?.metallicFactor !== 1 || pbr?.roughnessFactor !== 1) {
    throw new Error(`${filename}: Body PBR palette factors must both be one.`);
  }
  if (pbr?.metallicRoughnessTexture?.texCoord !== 1 || pbr.baseColorTexture) {
    throw new Error(`${filename}: Body palette must be non-color PBR data on TEXCOORD_1.`);
  }
  const texture = asset.textures[pbr.metallicRoughnessTexture.index];
  const sampler = asset.samplers[texture.sampler];
  if (sampler.magFilter !== 9728 || sampler.minFilter !== 9728) {
    throw new Error(`${filename}: Body palette must use nearest filtering without mipmaps.`);
  }
  const palette = decodeRgbaPng(
    bufferViewBytes(asset, bytes, asset.images[texture.source].bufferView),
  );
  const ranges = primitive.extras?.sourceParts;
  if (!Array.isArray(ranges) || ranges.length !== lowBodySourceMaterials.length) {
    throw new Error(`${filename}: Body source ranges are missing or incomplete.`);
  }
  if (palette.width !== ranges.length || palette.height !== 1) {
    throw new Error(`${filename}: Body palette must contain one texel per source part.`);
  }
  const colors = readAccessor(asset, bytes, attributes.COLOR_0);
  const paletteUvs = readAccessor(asset, bytes, attributes.TEXCOORD_1);
  const indices = readAccessor(asset, bytes, primitive.indices).flat();
  let vertexCursor = 0;
  let indexCursor = 0;
  for (const [partIndex, range] of ranges.entries()) {
    const sourceName = lowBodySourceMaterials[partIndex];
    if (
      range.material !== sourceName ||
      range.paletteTexel !== partIndex ||
      range.vertexStart !== vertexCursor ||
      range.indexStart !== indexCursor ||
      !Number.isInteger(range.vertexCount) ||
      range.vertexCount <= 0 ||
      !Number.isInteger(range.indexCount) ||
      range.indexCount <= 0 ||
      range.indexCount % 3 !== 0
    ) {
      throw new Error(`${filename}: invalid ${sourceName} Body source range.`);
    }
    const sourceMaterial = asset.materials.find(({ name }) => name === sourceName);
    const sourcePbr = sourceMaterial.pbrMetallicRoughness;
    if (
      sourcePbr.baseColorFactor[3] !== 1 ||
      (sourceMaterial.alphaMode ?? 'OPAQUE') !== 'OPAQUE' ||
      sourceMaterial.doubleSided
    ) {
      throw new Error(`${filename}: Body palette cannot preserve ${sourceName} alpha or culling.`);
    }
    const expectedColor = sourcePbr.baseColorFactor.slice(0, 3);
    const expectedUv = [(partIndex + 0.5) / ranges.length, 0.5];
    for (let vertex = range.vertexStart; vertex < range.vertexStart + range.vertexCount; vertex++) {
      assertVectorNear(
        colors[vertex],
        expectedColor,
        1e-6,
        `${filename}: ${sourceName} COLOR_0 changed.`,
      );
      assertVectorNear(
        paletteUvs[vertex],
        expectedUv,
        1e-6,
        `${filename}: ${sourceName} TEXCOORD_1 changed.`,
      );
    }
    const partIndices = indices.slice(range.indexStart, range.indexStart + range.indexCount);
    if (
      partIndices.some(
        (index) => index < range.vertexStart || index >= range.vertexStart + range.vertexCount,
      )
    ) {
      throw new Error(`${filename}: ${sourceName} indices escaped their source vertex range.`);
    }
    const [red, roughness, metallic, alpha] = palette.pixels[partIndex].map((value) => value / 255);
    if (
      red !== 1 ||
      alpha !== 1 ||
      Math.abs(roughness - sourcePbr.roughnessFactor) > 0.002 ||
      Math.abs(metallic - sourcePbr.metallicFactor) > 0.002
    ) {
      throw new Error(`${filename}: ${sourceName} PBR palette exceeds 8-bit tolerance.`);
    }
    vertexCursor += range.vertexCount;
    indexCursor += range.indexCount;
  }
  if (vertexCursor !== position.count || indexCursor !== indexAccessor.count) {
    throw new Error(`${filename}: Body source ranges do not exactly pack the primitive.`);
  }
  for (const [meshName, expectedMaterials] of Object.entries(lowEquipmentMaterials)) {
    const mesh = asset.meshes.find(({ name }) => name === meshName);
    assertEqual(
      mesh.primitives.map((candidate) => asset.materials[candidate.material].name),
      expectedMaterials,
      `${filename}: ${meshName} material primitives changed.`,
    );
    if (
      mesh.primitives.some(
        (candidate) => 'COLOR_0' in candidate.attributes || 'TEXCOORD_1' in candidate.attributes,
      )
    ) {
      throw new Error(`${filename}: Body palette attributes leaked into ${meshName}.`);
    }
  }
  return { sourceParts: ranges.length, bodyPrimitives: body.primitives.length };
}

function triangleCount(asset) {
  let triangles = 0;
  for (const mesh of asset.meshes) {
    for (const primitive of mesh.primitives) {
      if ((primitive.mode ?? 4) !== 4) {
        throw new Error('Expected triangle-list primitives for the prototype.');
      }
      const accessor = asset.accessors[primitive.indices ?? primitive.attributes.POSITION];
      triangles += accessor.count / 3;
    }
  }
  return triangles;
}

function meshSpan(asset, meshName, axis, primitiveIndex) {
  const { primitives } = asset.meshes.find(({ name }) => name === meshName);
  const positionBounds = (
    primitiveIndex === undefined ? primitives : [primitives[primitiveIndex]]
  ).map(({ attributes }) => asset.accessors[attributes.POSITION]);
  return (
    Math.max(...positionBounds.map(({ max }) => max[axis])) -
    Math.min(...positionBounds.map(({ min }) => min[axis]))
  );
}

function primitivePrefixSpan(asset, bytes, meshName, primitiveIndex, vertexCount, axis) {
  const { primitives } = asset.meshes.find(({ name }) => name === meshName);
  const positions = readAccessor(
    asset,
    bytes,
    primitives[primitiveIndex].attributes.POSITION,
  ).slice(0, vertexCount);
  return (
    Math.max(...positions.map((position) => position[axis])) -
    Math.min(...positions.map((position) => position[axis]))
  );
}

/** Each capped tube stores two side rings followed by its two cap centers and rims. */
function tubeLengths(asset, bytes, meshName, primitiveIndex, tubeCount) {
  const { primitives } = asset.meshes.find(({ name }) => name === meshName);
  const accessor = asset.accessors[primitives[primitiveIndex].attributes.POSITION];
  const view = asset.bufferViews[accessor.bufferView];
  const positionStart =
    28 + bytes.readUInt32LE(12) + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const position = (index) =>
    [0, 4, 8].map((component) =>
      bytes.readFloatLE(positionStart + index * (view.byteStride ?? 12) + component),
    );
  const verticesPerTube = accessor.count / tubeCount;
  const sides = verticesPerTube / 4 - 1;
  if (!Number.isInteger(sides) || sides < 3) throw new Error(`Unexpected ${meshName} tube layout.`);
  return Array.from({ length: tubeCount }, (_, index) => {
    const firstCap = index * verticesPerTube + 2 * (sides + 1);
    const from = position(firstCap);
    const to = position(firstCap + sides + 1);
    return Math.hypot(...to.map((component, axis) => component - from[axis]));
  });
}

function validateEquipmentScale(asset, bytes, filename, level, kitMeasurements, dagger) {
  const bowSegments = tubeLengths(asset, bytes, 'Bow', 0, 4);
  const arrowLengths = tubeLengths(asset, bytes, 'Quiver', 1, level === 'high' ? 5 : 3);
  const spans = {
    spear: meshSpan(asset, 'Spear', 1),
    spearHead: meshSpan(asset, 'Spear', 1, 1),
    sword: meshSpan(asset, 'Sword', 1),
    swordBlade: primitivePrefixSpan(asset, bytes, 'Sword', 0, 42, 1),
    ...(dagger
      ? { dagger: meshSpan(asset, 'Dagger', 1), daggerBlade: meshSpan(asset, 'Dagger', 1, 0) }
      : {}),
    axe: meshSpan(asset, 'Axe', 1),
    axeHead: meshSpan(asset, 'Axe', 1, 1),
    bow: bowSegments.reduce((sum, length) => sum + length, 0),
    shieldWidth: meshSpan(asset, 'Shield', 0),
    shieldHeight: meshSpan(asset, 'Shield', 1),
    shieldBoardDepth: meshSpan(asset, 'Shield', 2, 0),
    shortestQuiverArrow: Math.min(...arrowLengths),
    longestQuiverArrow: Math.max(...arrowLengths),
  };
  const targets = {
    spear: kitMeasurements.spear.lengthMeters,
    spearHead: kitMeasurements.spear.headLengthMeters,
    sword: kitMeasurements.sword.lengthMeters,
    swordBlade: kitMeasurements.sword.headLengthMeters,
    ...(dagger
      ? {
          dagger: kitMeasurements.dagger.lengthMeters,
          daggerBlade: kitMeasurements.dagger.headLengthMeters,
        }
      : {}),
    axe: kitMeasurements.axe.lengthMeters,
    axeHead: kitMeasurements.axe.headLengthMeters,
    bow: kitMeasurements.selfBow.lengthMeters,
    shieldWidth: kitMeasurements.roundShield.diameterMeters,
    shieldHeight: kitMeasurements.roundShield.diameterMeters,
    shieldBoardDepth: kitMeasurements.roundShield.boardThicknessMeters,
    shortestQuiverArrow: kitMeasurements.arrow.lengthMeters,
    longestQuiverArrow: kitMeasurements.arrow.lengthMeters,
  };
  for (const [part, target] of Object.entries(targets)) {
    if (!Number.isFinite(spans[part]) || Math.abs(spans[part] - target) > 0.001) {
      throw new Error(`${filename}: ${part} span ${spans[part]} m differs from ${target} m.`);
    }
  }
  return Object.fromEntries(
    Object.entries(spans).map(([name, value]) => [name, Number(value.toFixed(4))]),
  );
}

function rigContract(asset, skin) {
  const jointSet = new Set(skin.joints);
  return {
    joints: skin.joints.map((index) => {
      const node = asset.nodes[index];
      return {
        name: node.name,
        children: (node.children ?? [])
          .filter((child) => jointSet.has(child))
          .map((child) => asset.nodes[child].name),
        translation: node.translation ?? [0, 0, 0],
        rotation: node.rotation ?? [0, 0, 0, 1],
      };
    }),
    clips: asset.animations.map((animation) => ({
      name: animation.name,
      channels: animation.channels.map((channel) => ({
        joint: asset.nodes[channel.target.node]?.name,
        path: channel.target.path,
      })),
      duration: Math.max(
        ...animation.samplers.map((sampler) => asset.accessors[sampler.input].max?.[0] ?? 0),
      ),
    })),
  };
}

async function validateFittedWarrior(stem, level, gear) {
  const filename = `${stem}${level === 'low' ? '-low' : ''}.glb`;
  const bytes = await readFile(new URL(`../public/assets/${filename}`, import.meta.url));
  const { issues } = await validateBytes(new Uint8Array(bytes), { uri: filename, maxIssues: 100 });
  if (issues.numErrors || issues.numWarnings) {
    throw new Error(`${filename}: ${JSON.stringify(issues.messages, null, 2)}`);
  }
  const asset = readGlbJson(bytes);
  const metadata = asset.extras?.shieldwall;
  if (metadata?.quality !== level || !metadata.sourceSha256) {
    throw new Error(`${filename}: the fitted source and detail level are required.`);
  }
  if (asset.buffers.some((buffer) => buffer.uri) || asset.images?.some((image) => image.uri)) {
    throw new Error(`${filename}: all asset resources must be embedded.`);
  }
  const skinIndex = asset.nodes.find((node) => node.name === 'Body')?.skin;
  const skin = asset.skins?.[skinIndex];
  if (skin?.name !== 'WarriorRig' || skin.joints.length === 0) {
    throw new Error(`${filename}: the body must use WarriorRig.`);
  }
  for (const name of ['Body', 'LeaderCloak', ...gear]) {
    const node = asset.nodes.find((candidate) => candidate.name === name);
    if (
      node?.skin !== skinIndex ||
      !asset.meshes[node.mesh]?.primitives.every(
        ({ attributes }) => 'JOINTS_0' in attributes && 'WEIGHTS_0' in attributes,
      )
    ) {
      throw new Error(`${filename}: ${name} must use the shared skin and weighted primitives.`);
    }
  }
  for (const name of requiredAnimations) {
    if (!asset.animations?.some((clip) => clip.name === name && clip.channels.length > 0)) {
      throw new Error(`${filename}: missing animation ${name}.`);
    }
  }
  const triangles = triangleCount(asset);
  const rig = rigContract(asset, skin);
  return {
    rig: JSON.stringify(rig),
    hierarchy: JSON.stringify(rig.joints.map(({ name, children }) => ({ name, children }))),
    hash: createHash('sha256').update(bytes).digest('hex'),
    fittedSource: metadata.fittedSourceSha256,
    result: { filename, level, bytes: bytes.length, triangles, joints: skin.joints.length },
  };
}

const results = [];
let errors = 0;
let canonicalRig;
const legacy = process.argv.includes('--legacy');
const variants = legacy
  ? sides.flatMap((side) =>
      bundles.flatMap((bundle) =>
        levels.map((level) => ({
          bundle,
          side,
          level,
          revision: 'S22b',
          filename: `${bundle.prefix}-${side}-${level}.glb`,
        })),
      ),
    )
  : [];
if (legacy) {
  variants.push({
    bundle: bundles[0],
    side: 'reed',
    level: 'high',
    revision: 'S22b-spearman-preview',
    filename: 'warrior-norse-spearman-preview.glb',
  });
} else {
  let hierarchy;
  for (const [stem, gear] of Object.entries(fittedVariants)) {
    const high = await validateFittedWarrior(stem, 'high', gear);
    const low = await validateFittedWarrior(stem, 'low', gear);
    hierarchy ??= high.hierarchy;
    if (high.hierarchy !== hierarchy) throw new Error(`${stem}: the joint hierarchy differs.`);
    if (high.rig !== low.rig) throw new Error(`${stem}: rig differs between detail levels.`);
    if (low.fittedSource !== high.hash)
      throw new Error(`${stem}: regenerate the low detail model from the current fitted source.`);
    if (low.result.triangles >= high.result.triangles || low.result.triangles > 4500)
      throw new Error(`${stem}: low detail must simplify the high detail mesh to 4,500 triangles.`);
    results.push(high.result, low.result);
  }
}
for (const { bundle, side, level, revision, filename } of variants) {
  const bytes = await readFile(
    new URL(`../test-results/legacy-warriors/${filename}`, import.meta.url),
  );
  const report = await validateBytes(new Uint8Array(bytes), { uri: filename, maxIssues: 100 });
  if (report.issues.numErrors > 0) {
    console.error(JSON.stringify({ filename, issues: report.issues }, null, 2));
    errors += report.issues.numErrors;
    continue;
  }
  const asset = readGlbJson(bytes);
  const metadata = asset.extras?.shieldwall;
  if (
    metadata?.artRevision !== revision ||
    (bundle.culture === 'frankish'
      ? metadata.culture !== 'frankish'
      : metadata.culture !== undefined)
  ) {
    throw new Error(`${filename}: culture/revision metadata does not match its asset bundle.`);
  }
  const dagger = bundle.culture === 'norse' && revision === 'S22b';
  const gearMeshes = dagger ? [...requiredMeshes, 'Dagger'] : requiredMeshes;
  for (const name of gearMeshes) {
    if (!asset.nodes?.some((node) => node.name === name && node.mesh !== undefined)) {
      throw new Error(`${filename}: missing gear/body node ${name}`);
    }
  }
  for (const name of requiredAnimations) {
    if (
      !asset.animations?.some(
        (animation) => animation.name === name && animation.channels.length > 0,
      )
    ) {
      throw new Error(`${filename}: missing animation ${name}`);
    }
  }
  const body = asset.nodes.find((node) => node.name === 'Body');
  if (body.skin === undefined || !asset.skins?.[body.skin]?.joints.length) {
    throw new Error(`${filename}: Body must use a skin.`);
  }
  for (const name of gearMeshes) {
    const node = asset.nodes.find((candidate) => candidate.name === name);
    const mesh = asset.meshes[node.mesh];
    if (
      node.skin !== body.skin ||
      !mesh.primitives.every(
        (primitive) => 'JOINTS_0' in primitive.attributes && 'WEIGHTS_0' in primitive.attributes,
      )
    ) {
      throw new Error(`${filename}: ${name} must use the shared skin and weighted primitives.`);
    }
  }
  if (level === 'high') {
    for (const [materialName, textureName] of [
      ['Cloth', 'WarriorAtlas'],
      ['ShieldBoard', 'ShieldBoardGrain'],
    ]) {
      const material = asset.materials?.find(({ name }) => name === materialName);
      const texture = asset.textures?.[material?.pbrMetallicRoughness?.baseColorTexture?.index];
      if (
        texture?.name !== textureName ||
        asset.images?.[texture.source]?.bufferView === undefined
      ) {
        throw new Error(`${filename}: ${materialName} must use embedded ${textureName}.`);
      }
    }
  }
  if (asset.buffers.some((buffer) => buffer.uri) || asset.images?.some((image) => image.uri)) {
    throw new Error(`${filename}: all asset resources must be embedded.`);
  }
  validateAppearance(asset, bytes, body, filename, bundle.culture, side, level);
  const skin = asset.skins[body.skin];
  const rig = JSON.stringify(rigContract(asset, skin));
  if (canonicalRig === undefined) canonicalRig = rig;
  if (rig !== canonicalRig)
    throw new Error(`${filename}: rig or animation contract differs between factions/LODs.`);
  const lowBodyPalette =
    level === 'low' ? validateLowBodyPalette(asset, bytes, filename) : undefined;
  results.push({
    filename,
    culture: bundle.culture,
    side,
    level,
    bytes: bytes.length,
    triangles: triangleCount(asset),
    joints: skin.joints.length,
    warnings: report.issues.numWarnings,
    equipmentSpansMeters: validateEquipmentScale(
      asset,
      bytes,
      filename,
      level,
      bundle.measurements,
      dagger,
    ),
    ...(lowBodyPalette ? { lowBodyPalette } : {}),
  });
}
for (const bundle of bundles) {
  for (const side of sides) {
    const high = results.find(
      (item) => item.culture === bundle.culture && item.side === side && item.level === 'high',
    );
    const low = results.find(
      (item) => item.culture === bundle.culture && item.side === side && item.level === 'low',
    );
    if (high && low && low.triangles >= high.triangles) {
      throw new Error(
        `${bundle.culture}/${side}: low detail must have fewer triangles than high detail.`,
      );
    }
  }
}
for (const side of sides) {
  for (const level of levels) {
    const norse = results.find(
      (item) => item.culture === 'norse' && item.side === side && item.level === level,
    );
    const frankish = results.find(
      (item) => item.culture === 'frankish' && item.side === side && item.level === level,
    );
    if (norse && frankish && norse.triangles === frankish.triangles) {
      throw new Error(`${side}/${level}: culture-specific silhouette geometry is not distinct.`);
    }
  }
}
console.log(JSON.stringify({ errors, results }, null, 2));
if (errors) process.exitCode = 1;
