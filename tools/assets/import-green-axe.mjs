// Landmarks measured on the supplied green_axe.glb in thousandths of its source unit.
import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import { importSculpt, smooth } from './import-sculpt.mjs';
import { makeReedShield } from './generate-warriors.mjs';

const c = Math.cos(0.2),
  s = Math.sin(0.2);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const scale = 1.94 / 953;
const world = ([x, y, z]) => [(10 - x) * scale, (y + 439) * scale, (z + 113) * scale];
const pivots = {
  'UpperArm.R': [-154, 202, -103],
  'LowerArm.R': [-190, 65, -60],
  'Hand.R': [-189, -88, -10],
  'UpperArm.L': [180, 202, -94],
  'LowerArm.L': [222, 64, -90],
  'Hand.L': [235, -77, -41],
  Neck: [-10, 307, -72],
  Head: [-10, 387, -69],
  'UpperLeg.R': [-85, -36, -120],
  'LowerLeg.R': [-122, -236, -129],
  'Foot.R': [-139, -388, -145],
  'UpperLeg.L': [112, -36, -120],
  'LowerLeg.L': [148, -236, -123],
  'Foot.L': [161, -388, -136],
};

// The sculpt has a continuous palm and haft. Cut through the wood on either
// side of the fingers. The underside of the blade passes in front of the knee.
const axis = [0.65, -0.3, 0.7].map((v) => v / Math.hypot(0.65, 0.3, 0.7));
const measure = (xyz) => xyz.reduce((d, v, k) => d + (v - pivots['Hand.R'][k]) * axis[k], 0);
function partAt(xyz) {
  const [x, y, z] = xyz;
  const d = measure(xyz);
  const radius = Math.hypot(...xyz.map((v, k) => v - pivots['Hand.R'][k] - d * axis[k]));
  if (
    (d < -60 && radius < 34 && x < -209) ||
    (d > 60 && radius < 32 && y < -78) ||
    (z > 48 && y < -119 && x < 0)
  )
    return 'Axe';
  return 'Body';
}
function fitEquipment(name, p, xyz, lo, hi) {
  // Preserve both cuts and the grip. Correct the length along the shaft only.
  const d = measure(xyz);
  const delta =
    Math.sign(d) *
    Math.max(0, Math.abs(d) - 60) *
    ((kit.axe.lengthMeters / scale - 120) / (hi - lo - 120) - 1) *
    scale;
  p[0] -= axis[0] * delta;
  p[1] += axis[1] * delta;
  p[2] += axis[2] * delta;
}
function makeShield(origin) {
  const shield = makeReedShield();
  const a = -0.55;
  for (const values of [shield.positions, shield.normals]) {
    for (let i = 0; i < values.length; i += 3) {
      const x = values[i],
        z = values[i + 2];
      values[i] = Math.cos(a) * x + Math.sin(a) * z;
      values[i + 2] = -Math.sin(a) * x + Math.cos(a) * z;
      if (values === shield.positions) for (let k = 0; k < 3; k++) values[i + k] += origin[k];
    }
  }
  return shield;
}

// Separate the hanging arms from the nearby belt and tunic by connectivity
// below the sleeves. Weld matching positions across UV islands for this pass.
function segment(indices, point) {
  const nodes = new Map(),
    vertices = new Map();
  function vertex(i) {
    if (vertices.has(i)) return vertices.get(i);
    const xyz = point(i),
      key = xyz.join(',');
    if (!nodes.has(key)) nodes.set(key, { xyz, neighbors: [] });
    vertices.set(i, nodes.get(key));
    return vertices.get(i);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const [first, second, third] = [
      vertex(indices[i]),
      vertex(indices[i + 1]),
      vertex(indices[i + 2]),
    ];
    if (partAt(first.xyz.map((v, k) => (v + second.xyz[k] + third.xyz[k]) / 3)) !== 'Body')
      continue;
    for (let k = 0; k < 3; k++) {
      const a = vertex(indices[i + k]),
        b = vertex(indices[i + ((k + 1) % 3)]);
      a.neighbors.push(b);
      b.neighbors.push(a);
    }
  }
  for (const side of ['.R', '.L']) {
    const grip = pivots['Hand' + side];
    const queue = [...nodes.values()].filter(
      ({ xyz }) => Math.hypot(...xyz.map((v, k) => v - grip[k])) < 51,
    );
    while (queue.length) {
      const node = queue.pop();
      if (node.region || node.xyz[1] > 80) continue;
      if (node.xyz[1] < -148 || Math.abs(node.xyz[0]) < 110)
        throw Error('Arm cut crosses the tunic');
      node.region = side;
      queue.push(...node.neighbors);
    }
  }
  return new Map([...vertices].map(([i, v]) => [i, v.region]));
}
function skinWeights([x, y, z], region) {
  if (y < -110 && !region) {
    const side = x < 10 ? '.R' : '.L';
    const calf = smooth((-y - 202) / 68),
      foot = smooth((-y - 351) / 47);
    // The central hanging fold and the outer train lie behind both knees.
    const clearOfCloak = Math.max(
      smooth((z + 173) / 28),
      smooth((-y - 259) / 41),
      smooth((Math.abs(x) - 55) / 25) * smooth((z + 221) / 27),
    );
    const leg = smooth((-y - 126) / 88) * clearOfCloak;
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - calf),
      ['LowerLeg' + side]: leg * calf * (1 - foot),
      ['Foot' + side]: leg * foot,
    };
  }
  if (y > 284) {
    const head = smooth((y - 284) / 67) * smooth((146 - Math.abs(x)) / 46);
    return { Head: head, Chest: 1 - head };
  }
  const side = region ?? (x < 10 ? '.R' : '.L');
  const sleeve =
    smooth((Math.abs(x - 10) - 115) / 33) * smooth((z + 174) / 48) * smooth((258 - y) / 85);
  const blend = smooth((y - 45) / 35);
  const arm = (region ? 1 - blend : 0) + blend * sleeve;
  const wrist = smooth((-y + 9) / 53),
    elbow = smooth((107 - y) / 84);
  const chest = smooth((y + 45) / 171);
  return {
    [y < -32 ? 'Hips' : 'Spine']: (1 - arm) * (1 - chest),
    Chest: (1 - arm) * chest,
    ['UpperArm' + side]: arm * (1 - elbow),
    ['LowerArm' + side]: arm * elbow * (1 - wrist),
    ['Hand' + side]: arm * wrist,
  };
}

// Correct the projected silver on the trousers and paint both eyes in head
// coordinates. Rasterize the original UVs so the corrections cross atlas seams.
function paint({ albedo, info, uv, point, faces }) {
  const { width, height } = info;
  for (let i = 0; i < albedo.length; i += 3) {
    const r = albedo[i],
      g = albedo[i + 1],
      b = albedo[i + 2];
    if (b > g * 1.12 && g > r * 1.12) {
      albedo[i + 1] = Math.min(255, g + 0.34 * b);
      albedo[i + 2] = Math.round(b * 0.91);
    }
  }
  const original = Buffer.from(albedo);
  const knee = new Set();
  function correct(i, x, y, z) {
    const r = original[i],
      g = original[i + 1],
      b = original[i + 2];
    if (y < -210 && y > -301 && x < 0 && x > -192 && z < -35 && z > -205) {
      knee.add(i);
      return;
    }
    const [cx, cy, cz] = x < 41 ? [21, 412, 24] : [59.5, 419.7, 1.8];
    if (Math.abs(x - cx) > 9 || Math.abs(y - cy) > 5 || Math.abs(z - cz) > 8) return;
    const u = 0.84 * (x - cx) - 0.54 * (z - cz),
      v = y - cy - 0.14 * u;
    const radius = Math.hypot(u, v);
    if ((b < r * 0.76 || g < 62) && radius > 2.3) return;
    const iris =
      radius < 1.6
        ? [15, 11, 8]
        : radius < 2.7
          ? [91, 57, 28]
          : radius < 3.42
            ? [29, 19, 12]
            : [r * 0.8, g * 0.75, b * 0.68];
    albedo.set(Math.hypot(u + 0.85, v - 1.08) < 0.57 ? [224, 214, 188] : iris, i);
  }
  for (let j = 0; j < faces.length; j += 3) {
    const a = faces[j],
      b = faces[j + 1],
      d = faces[j + 2];
    const A = point(a),
      [x, y, z] = A;
    if (
      !(y > 392 && y < 441 && x > -6 && x < 85 && z > -30) &&
      !(y < -190 && y > -322 && x < 15 && z < 0)
    )
      continue;
    const B = point(b),
      D = point(d);
    const u = uv[2 * a] * width - 0.5,
      v = uv[2 * a + 1] * height - 0.5;
    const bu = (uv[2 * b] - uv[2 * a]) * width,
      bv = (uv[2 * b + 1] - uv[2 * a + 1]) * height;
    const du = (uv[2 * d] - uv[2 * a]) * width,
      dv = (uv[2 * d + 1] - uv[2 * a + 1]) * height;
    const det = bu * dv - bv * du;
    if (!det) continue;
    for (let row = Math.ceil(v + Math.min(0, bv, dv)); row <= v + Math.max(0, bv, dv); row++) {
      for (let col = Math.ceil(u + Math.min(0, bu, du)); col <= u + Math.max(0, bu, du); col++) {
        const t = ((col - u) * dv - (row - v) * du) / det,
          h = ((row - v) * bu - (col - u) * bv) / det;
        if (t < 0 || h < 0 || t + h > 1) continue;
        correct(
          3 * (row * width + col),
          ...A.map((value, k) => value * (1 - t - h) + t * B[k] + h * D[k]),
        );
      }
    }
  }
  // Extend the cloth correction into UV padding sampled by mipmapping.
  for (const i of knee) {
    for (let row = -2; row <= 2; row++)
      for (let col = -2; col <= 2; col++) {
        const offset = i + 3 * (row * width + col);
        const r = original[offset],
          g = original[offset + 1],
          b = original[offset + 2];
        if (r < 35) continue;
        const f = smooth((b / r - 0.63) / 0.21) * smooth((g / r - 0.72) / 0.18);
        if (f > 0) albedo.set([r * (1 - 0.37 * f), g * (1 - 0.49 * f), b * (1 - 0.59 * f)], offset);
      }
  }
}
function hairMask(body, albedo, info) {
  const strands = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (y < 310 || Math.abs(x) > 110 || (y < 347 && z < -12)) continue;
    const u = Math.floor(body.uvs[i * 2] * info.width),
      v = Math.floor(body.uvs[i * 2 + 1] * info.height);
    const offset = (v * info.width + u) * 3;
    const [r, g, b] = albedo.subarray(offset, offset + 3);
    if (r < 132 && g < r * 0.86 && b < r * 0.77 && (r < 96 || y > 441 || z < -60)) strands.push(i);
  }
  return strands;
}

// The source stands at ease, with a much wider stance than the roster rig.
function fitClip({ name, tracks }) {
  const pitch = [1, 0, 0],
    yaw = [0, 1, 0];
  const hold = (axis, angle) => [
    [0, axis, angle],
    [1, axis, angle],
  ];
  tracks.Neck = hold([-0.34, 1, 0.15], 0.626);
  if (name === 'Fall' || name === 'Bow') return;
  const guard = name.startsWith('Guard') || name === 'Block';
  for (const key of Object.keys(tracks)) {
    if (
      key.includes('Arm.') ||
      key.startsWith('Hand.') ||
      (name === 'Idle' && (key.includes('Leg.') || key.startsWith('Foot.')))
    )
      delete tracks[key];
  }
  if (name === 'Guard') {
    tracks['UpperLeg.L'] = hold([-0.34, 0, -0.2], 0.395);
    tracks['LowerLeg.L'] = hold(pitch, 0.4);
    tracks['Foot.L'] = hold([-0.06, 0, 0.2], 0.209);
    tracks['UpperLeg.R'] = hold([0.13, 0, 0.178], 0.2204);
    tracks['LowerLeg.R'] = hold(pitch, 0.16);
    tracks['Foot.R'] = hold([-0.29, 0, -0.178], 0.34);
  }
  if (name === 'GuardMarch') {
    for (const key of ['UpperLeg.L', 'UpperLeg.R', 'Foot.L', 'Foot.R'])
      tracks[key] = tracks[key].map(([time, axis]) => [time, pitch, axis[0]]);
  }
  const brace = guard ? -0.48 : -0.19,
    bend = guard ? -0.98 : -0.82;
  tracks['UpperArm.L'] = hold(pitch, brace);
  tracks['LowerArm.L'] = hold(pitch, bend);
  tracks['Hand.L'] = hold(pitch, -brace - bend - 0.06);
  if (name === 'Block')
    tracks['UpperArm.L'] = [
      [0, pitch, brace],
      [0.27, pitch, -0.85],
      [1, pitch, brace],
    ];
  const lift = guard ? -0.28 : -0.07,
    elbow = guard ? -0.57 : -0.1;
  tracks['UpperArm.R'] = hold(pitch, lift);
  tracks['LowerArm.R'] = hold(pitch, elbow);
  tracks['Hand.R'] = hold(yaw, guard ? 0.54 : 0.17);
  if (name === 'March' || name === 'GuardMarch')
    tracks['UpperArm.R'] = [
      [0, pitch, lift + 0.17],
      [0.5, pitch, lift - 0.17],
      [1, pitch, lift + 0.17],
    ];
  if (name.includes('Melee') || name.includes('Thrust')) {
    const swing = (start, windup, strike) => [
      [0, pitch, start],
      [0.32, pitch, windup],
      [0.65, pitch, strike],
      [1, pitch, start],
    ];
    tracks['UpperArm.R'] = swing(lift, -0.93, -1.23);
    tracks['LowerArm.R'] = swing(elbow, -1.24, -0.19);
    tracks['Hand.R'] = [
      [0, yaw, guard ? 0.54 : 0.17],
      [0.32, yaw, 0.69],
      [0.65, [0.91, 0.73, -0.35], 1.22],
      [1, yaw, guard ? 0.54 : 0.17],
    ];
  }
}

await importSculpt({
  sha256: '76c4601ae566b99e15d042dda73b866dba9cbc83642e8ad5ffc8eaf35b88a1ce',
  name: 'Green Axe',
  role: 'axe',
  equipment: { Axe: 'Hand.R' },
  output: 'green-axe.glb',
  world,
  leveled,
  pivots,
  segment,
  skinWeights,
  partAt,
  measure,
  fitEquipment,
  fitClip,
  claspPoint: [-18, 231, 34],
  makeShield,
  paint,
  hairMask,
});
