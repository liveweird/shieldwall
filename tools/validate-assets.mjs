import { readFile } from 'node:fs/promises';
import { validateBytes } from 'gltf-validator';
import measurements from '../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };

const sides = ['reed', 'hill'];
const levels = ['high', 'low'];
const requiredMeshes = ['Body', 'Shield', 'Spear', 'Sword', 'Axe', 'Bow', 'Quiver', 'LeaderCloak'];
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

function validateEquipmentScale(asset, bytes, filename, level) {
  const bowSegments = tubeLengths(asset, bytes, 'Bow', 0, 4);
  const arrowLengths = tubeLengths(asset, bytes, 'Quiver', 1, level === 'high' ? 5 : 3);
  const spans = {
    spear: meshSpan(asset, 'Spear', 1),
    spearHead: meshSpan(asset, 'Spear', 1, 1),
    sword: meshSpan(asset, 'Sword', 1),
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
    spear: measurements.spear.lengthMeters,
    spearHead: measurements.spear.headLengthMeters,
    sword: measurements.sword.lengthMeters,
    axe: measurements.axe.lengthMeters,
    axeHead: measurements.axe.headLengthMeters,
    bow: measurements.selfBow.lengthMeters,
    shieldWidth: measurements.roundShield.diameterMeters,
    shieldHeight: measurements.roundShield.diameterMeters,
    shieldBoardDepth: measurements.roundShield.boardThicknessMeters,
    shortestQuiverArrow: measurements.arrow.lengthMeters,
    longestQuiverArrow: measurements.arrow.lengthMeters,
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

const results = [];
let errors = 0;
let canonicalRig;
for (const side of sides) {
  for (const level of levels) {
    const filename = `warrior-${side}-${level}.glb`;
    const bytes = await readFile(new URL(`../public/assets/${filename}`, import.meta.url));
    const report = await validateBytes(new Uint8Array(bytes), { uri: filename, maxIssues: 100 });
    if (report.issues.numErrors > 0) {
      console.error(JSON.stringify({ filename, issues: report.issues }, null, 2));
      errors += report.issues.numErrors;
      continue;
    }
    const asset = readGlbJson(bytes);
    for (const name of requiredMeshes) {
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
    for (const name of requiredMeshes) {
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
    if (
      level === 'high' &&
      !asset.materials?.some((material) => {
        const texture = asset.textures?.[material.pbrMetallicRoughness?.baseColorTexture?.index];
        return asset.images?.[texture?.source]?.bufferView !== undefined;
      })
    ) {
      throw new Error(`${filename}: high detail needs a material using an embedded texture.`);
    }
    if (asset.buffers.some((buffer) => buffer.uri) || asset.images?.some((image) => image.uri)) {
      throw new Error(`${filename}: all asset resources must be embedded.`);
    }
    const skin = asset.skins[body.skin];
    const jointSet = new Set(skin.joints);
    const rig = JSON.stringify({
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
    });
    if (canonicalRig === undefined) canonicalRig = rig;
    if (rig !== canonicalRig)
      throw new Error(`${filename}: rig or animation contract differs between factions/LODs.`);
    results.push({
      filename,
      side,
      level,
      bytes: bytes.length,
      triangles: triangleCount(asset),
      joints: skin.joints.length,
      warnings: report.issues.numWarnings,
      equipmentSpansMeters: validateEquipmentScale(asset, bytes, filename, level),
    });
  }
}
for (const side of sides) {
  const high = results.find((item) => item.side === side && item.level === 'high');
  const low = results.find((item) => item.side === side && item.level === 'low');
  if (high && low && low.triangles >= high.triangles) {
    throw new Error(`${side}: low detail must have fewer triangles than high detail.`);
  }
}
console.log(JSON.stringify({ errors, results }, null, 2));
if (errors) process.exitCode = 1;
