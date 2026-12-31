import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { importSculpt } from './import-sculpt.mjs';
export const spear = [0.415, 1.41, 0.431],
  reins = [-0.216, 1.005, 0.339];

async function prepare(gearAt, onRider, { pos, normal, tangent, faces, uv, image }) {
  // Rotate the long axis of the horse onto +Z before the shared importer
  // mirrors into the roster's right-handed spear grip.
  const c = 0.56 / Math.hypot(0.56, 0.83),
    s = 0.83 / Math.hypot(0.56, 0.83);
  for (const a of [pos, normal, tangent]) {
    for (let i = 0; i < a.length; i += a === tangent ? 4 : 3) {
      const x = a[i],
        z = a[i + 2];
      a[i] = c * x + s * z;
      a[i + 2] = -s * x + c * z;
    }
  }
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const group = [];
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i],
      b = faces[i + 1],
      d = faces[i + 2];
    const p = [0, 1, 2].map((j) => ((pos[a * 3 + j] + pos[b * 3 + j] + pos[d * 3 + j]) * 1000) / 3);
    const tex =
      3 *
      (Math.floor(uv[a * 2 + 1] * info.height) * info.width + Math.floor(uv[a * 2] * info.width));
    if (gearAt(p) || onRider(p, data[tex], data[tex + 1], data[tex + 2])) group.push(a, b, d);
  }
  return Uint32Array.from(group);
}

function fitClip({ name, tracks }) {
  for (const k of Object.keys(tracks)) delete tracks[k];
  const x = [1, 0, 0],
    y = [0, 1, 0];
  const at = (axis, values) => values.map(([t, a]) => [t, axis, a]);
  const bend = (axis, a, b) =>
    at(axis, [
      [0, a],
      [0.5, b],
      [1, a],
    ]);
  const ride = name.includes('March');
  tracks.Chest = bend(x, 0, ride ? 0.061 : 0.014);
  tracks.Head = bend(y, -0.04, ride ? 0.027 : -0.114);
  if (name === 'Hit') {
    tracks.Chest = at(
      [0.77, 0, -0.64],
      [
        [0, 0],
        [0.26, 0.152],
        [0.63, 0.045],
        [1, 0],
      ],
    );
    tracks.Head = at(x, [
      [0, 0],
      [0.33, -0.187],
      [1, 0],
    ]);
  }
  if (name === 'Fall')
    tracks.Spine = at(x, [
      [0, 0],
      [0.47, 0.37],
      [1, 0.12],
    ]);
  tracks['UpperArm.R'] = bend(x, 0, ride ? -0.05 : 0.009);
  tracks['Hand.R'] = bend(x, 0, ride ? 0.047 : 0.018);
  if (name.includes('Thrust') || name.includes('Melee')) {
    const strike = (axis, draw, impact) =>
      at(axis, [
        [0, 0],
        [0.32, draw],
        [0.64, impact],
        [0.77, 0.86 * impact],
        [1, 0],
      ]);
    tracks.Chest = strike(x, -0.045, 0.187);
    tracks.Head = strike(y, 0.14, 0.32);
    tracks['UpperArm.R'] = strike(x, 0.26, -0.77);
    tracks['LowerArm.R'] = strike(x, -0.15, 0.84);
    tracks['Hand.R'] = strike(x, 1.04, 1.258);
  }
  if (name === 'Block')
    tracks['Hand.L'] = at(y, [
      [0, 0],
      [0.27, 0.64],
      [1, 0],
    ]);
}

function surfacePatches(body) {
  return function patch(target, make) {
    let nearest = 0,
      best = Infinity;
    if (Array.isArray(target))
      for (const [i, p] of body.points.entries()) {
        const d = Math.hypot(...p.map((v, k) => v - target[k]));
        if (d < best) {
          best = d;
          nearest = i;
        }
      }
    const start = body.positions.length / 3;
    make();
    for (let i = start; i < body.positions.length / 3; i++) {
      if (typeof target === 'number') {
        // Procedural repairs use a swatch in the lower right atlas tile.
        const u = body.uvs[i * 2],
          v = body.uvs[i * 2 + 1];
        body.uvs[2 * i] = (2 + ((target % 3) + 0.04 + 0.92 * u) / 3) / 3;
        body.uvs[2 * i + 1] = (1 + (Math.floor(target / 3) + 0.04 + 0.92 * v) / 3) / 2;
      } else {
        body.uvs[2 * i] = body.uvs[2 * nearest];
        body.uvs[2 * i + 1] = body.uvs[2 * nearest + 1];
      }
      const [x, y, z] = body.normals.slice(i * 3, i * 3 + 3);
      const len = Math.hypot(x, z);
      if (len > 1e-5) body.tangents.push(z / len, 0, -x / len, 1);
      else body.tangents.push(y > 0 ? 1 : -1, 0, 0, 1);
    }
  };
}
// A triangle cut through the saddle sometimes leaves small detached
// slivers of the horse and reins. Join only by position across UV seams.
function removeFragments(body) {
  const n = body.positions.length / 3,
    parents = Array.from({ length: n }, (_, i) => i),
    seen = new Map();
  function root(i) {
    while (parents[i] !== i) i = parents[i] = parents[parents[i]];
    return i;
  }
  for (let i = 0; i < n; i++) {
    const key = body.positions.slice(i * 3, i * 3 + 3).join();
    if (seen.has(key)) parents[i] = seen.get(key);
    else seen.set(key, i);
  }
  for (let i = 0; i < body.indices.length; i += 3) {
    const a = root(body.indices[i]);
    parents[root(body.indices[i + 1])] = a;
    parents[root(body.indices[i + 2])] = a;
  }
  const counts = new Uint32Array(n);
  for (let i = 0; i < n; i++) counts[root(i)]++;
  body.indices = body.indices.filter((i) => counts[root(i)] > 225);
}

const pivots = {
  'Shoulder.R': [0.199, 1.49, 0.004],
  'Shoulder.L': [-0.198, 1.49, 0],
  'UpperArm.R': [0.254, 1.442, 0.035],
  'LowerArm.R': [0.257, 1.272, 0.16],
  'Hand.R': spear,
  'UpperArm.L': [-0.237, 1.458, 0.038],
  'LowerArm.L': [-0.314, 1.196, 0.043],
  'Hand.L': reins,
  Neck: [0, 1.569, 0.019],
  Head: [0, 1.657, 0.043],
  'UpperLeg.R': [0.125, 0.95, 0],
  'LowerLeg.R': [0.34, 0.69, 0.227],
  'Foot.R': [0.34, 0.306, 0.046],
  'UpperLeg.L': [-0.125, 0.95, 0],
  'LowerLeg.L': [-0.34, 0.69, 0.227],
  'Foot.L': [-0.34, 0.306, 0.046],
};

export async function importMountedPike({
  infantryFile,
  patchAtlas,
  fitHead,
  fitBoot,
  keep,
  mend,
  gearAt,
  mountGear,
  onRider,
  ...sculpt
}) {
  // Preserve his infantry likeness and use actual boots instead of the
  // stirrups and floating soles fused to the generated horse.
  const infantry = await readFile(new URL('../../public/assets/' + infantryFile, import.meta.url));
  const length = infantry.readUInt32LE(12);
  const kit = JSON.parse(infantry.toString('utf8', 20, 20 + length));
  function view(index) {
    const { byteOffset = 0, byteLength } = kit.bufferViews[index];
    return infantry.subarray(28 + length + byteOffset, 28 + length + byteOffset + byteLength);
  }
  function attribute(index) {
    const { bufferView, componentType } = kit.accessors[index];
    const bytes = view(bufferView),
      T = componentType === 5123 ? Uint16Array : Float32Array;
    return new T(bytes.buffer, bytes.byteOffset, bytes.byteLength / T.BYTES_PER_ELEMENT);
  }
  // Keep one material and one draw for the rider. Reserve the right third
  // of each texture for a half-resolution copy of the infantry atlas.
  async function packTexture(layer, i) {
    const n = i === 0 ? 1024 : 512;
    const right = await sharp(view(kit.images[i].bufferView)).resize(n).png().toBuffer();
    const tiles = [{ input: right, left: 2 * n, top: 0 }];
    if (patchAtlas) tiles.push({ input: await patchAtlas(n, i), left: 2 * n, top: n });
    return layer.extend({ right: n, background: '#191715' }).composite(tiles);
  }
  let strands = [];
  function hairMask() {
    return strands;
  }
  function fitBody({ parts, nodeByJoint }) {
    for (const part of parts.values())
      for (let i = 0; i < part.uvs.length; i += 2) part.uvs[i] *= 2 / 3;
    const body = parts.get('Body');
    const { attributes, indices } = kit.meshes.find((m) => m.name === 'Body').primitives[0];
    const pos = attribute(attributes.POSITION),
      uv = attribute(attributes.TEXCOORD_0),
      normals = attribute(attributes.NORMAL),
      tangents = attribute(attributes.TANGENT),
      faces = attribute(indices);
    const hair = new Set(kit.nodes.find((n) => n.name === 'Body').extras.strands);
    function append(kind) {
      const map = new Map();
      function add(i) {
        if (map.has(i)) return map.get(i);
        const id = body.positions.length / 3;
        map.set(i, id);
        const [x, y, z] = pos.subarray(i * 3, i * 3 + 3);
        let transform, bone;
        const mirror = kind === 'R';
        if (kind === 'head') {
          transform = fitHead(body, x, y, z);
          if (hair.has(i)) strands.push(id);
          bone = 'Head';
        } else {
          transform = fitBoot(body, x, y, z, mirror);
          bone = (y > 0.143 ? 'LowerLeg.' : 'Foot.') + kind;
        }
        body.normals.push(...transform(...normals.subarray(i * 3, i * 3 + 3)));
        body.tangents.push(
          ...transform(...tangents.subarray(i * 4, i * 4 + 3)),
          (mirror ? -1 : 1) * tangents[i * 4 + 3],
        );
        body.uvs.push((2 + uv[i * 2]) / 3, uv[i * 2 + 1] / 2);
        body.joints.push(nodeByJoint.get(bone), 0, 0, 0);
        body.weights.push(1, 0, 0, 0);
        return id;
      }
      for (let j = 0; j < faces.length; j += 3) {
        const a = faces[j],
          b = faces[j + 1],
          c = faces[j + 2];
        const [x, y, z] = [0, 1, 2].map(
          (k) => (pos[a * 3 + k] + pos[b * 3 + k] + pos[c * 3 + k]) / 3,
        );
        if (!keep(kind, x, y, z)) continue;
        body.indices.push(add(a), add(kind === 'R' ? c : b), add(kind === 'R' ? b : c));
      }
    }
    append('head');
    append('L');
    append('R');
    removeFragments(body);
    mend(body, surfacePatches(body));
    // Drop the detached vertices from the bounds, keeping hair indices aligned.
    const used = new Set(body.indices);
    const remap = new Map([...used].map((id, i) => [id, i]));
    for (const [key, width] of Object.entries({
      positions: 3,
      normals: 3,
      tangents: 4,
      uvs: 2,
      weights: 4,
      joints: 4,
    })) {
      const data = body[key];
      body[key] = [...used].flatMap((id) => data.slice(id * width, (id + 1) * width));
    }
    body.indices = body.indices.map((i) => remap.get(i));
    strands = strands.filter((i) => used.has(i)).map((i) => remap.get(i));
  }

  await importSculpt({
    ...sculpt,
    role: 'spear',
    leveled: (x, y, z) => [x, y, z],
    pivots,
    jointPosition: (p) => p,
    packTexture,
    prepare: (source) => prepare(gearAt, onRider, source),
    partAt: (p) => gearAt(p) ?? 'Body',
    joinEquipment: false,
    fitClip,
    hairMask,
    finish(context) {
      mountGear(context);
      fitBody(context);
    },
  });
}
