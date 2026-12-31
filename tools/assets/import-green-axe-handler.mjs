import { importSculpt, smooth, smoothCloth } from './import-sculpt.mjs';
import { axeRig, fitAxeClip } from './axe-rig.mjs';
import { paintSurface } from './paint-surface.mjs';
import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };

// Coordinates are thousandths of the source unit, centred on the warrior
// and pitched back onto the common sole plane.
const c = Math.cos(0.21),
  s = Math.sin(0.21);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const ramp = (x, a, b) => smooth((x - a) / (b - a));
const scale = 1.94 / 841;
const pivots = {
  'Shoulder.R': [-105, 219, 3],
  'UpperArm.R': [-146, 193, 23],
  'LowerArm.R': [-163, 54, 49],
  'Hand.R': [-165, -89, 73],
  'Shoulder.L': [106, 217, 0],
  'UpperArm.L': [147, 186, -1],
  'LowerArm.L': [166, 51, -11],
  'Hand.L': [172, -95, 17],
  Neck: [-14, 265, 24],
  Head: [-12, 324, 49],
  'UpperLeg.R': [-69, -26, 1],
  'LowerLeg.R': [-92, -218, 5],
  'Foot.R': [-111, -369, -22],
  'UpperLeg.L': [73, -26, -6],
  'LowerLeg.L': [102, -220, -12],
  'Foot.L': [127, -367, -23],
};
const axis = [0.706, -0.571, 0.417];
const measure = (xyz) => xyz.reduce((d, v, k) => d + (v - pivots['Hand.R'][k]) * axis[k], 0);
function partAt(xyz) {
  const [x, y, z] = xyz;
  const d = measure(xyz);
  const radius = Math.hypot(...xyz.map((v, k) => v - pivots['Hand.R'][k] - d * axis[k]));
  if (
    (d < -50 && radius < 29 && x < -191 && y < -22) ||
    (d > 47 && radius < 27 && y < -93 && z > 84) ||
    (x < -27 && y < -136 && y > -280 && z > (y > -183 ? 90 : 69))
  )
    return 'Axe';
  return 'Body';
}

// Cut the two ends of the sculpted lead just outside the fist. The baked
// loop goes through the dog's snout. Discard its whole connected component.
function prepare({ pos, faces }) {
  const points = [];
  const parent = new Int32Array(pos.length / 3);
  const weld = new Map();
  for (let i = 0; i < parent.length; i++) {
    pos[i * 3] += 0.17;
    pos[i * 3 + 1] -= 0.05 * s;
    pos[i * 3 + 2] -= 0.05 * c;
    const p = leveled(...pos.subarray(i * 3, i * 3 + 3).map((v) => v * 1000));
    points.push(p);
    const key = p.join(',');
    if (!weld.has(key)) weld.set(key, i);
    parent[i] = weld.get(key);
  }
  function root(i) {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  }
  const selected = [];
  const outside = points.map(
    ([x, y, z]) =>
      x > 128 &&
      y < -70 &&
      y > -151 &&
      ((z > 47 && x > 137) ||
        (z < -26 && x > 155) ||
        (y < -123 && x > 150) ||
        (x > 135 && x < 141 && y > -119 && z > -22 && z < 48)),
  );
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i],
      b = faces[i + 1],
      d = faces[i + 2];
    if (outside[a] || outside[b] || outside[d]) continue;
    const r = root(a);
    parent[root(b)] = r;
    parent[root(d)] = r;
    selected.push(a, b, d);
  }
  const top = points.findIndex(([, y]) => y > 400);
  const handler = root(top);
  return Uint32Array.from(selected.filter((i) => root(i) === handler));
}

function world([x, y, z]) {
  const boot = ramp(y, -293, -365);
  // Bring the splayed boot back under the knee and retain a little turnout.
  const lateral = x > 0 ? 127 : -111;
  const angle = (x > 0 ? -0.43 : -0.085) * boot;
  const a = x - lateral,
    b = z + 23;
  const X = lateral + Math.cos(angle) * a + Math.sin(angle) * b;
  const Z = -23 + Math.cos(angle) * b - Math.sin(angle) * a;
  const bottom = x > 0 ? -416.5 + 0.021 * z : -419 + 0.046 * z;
  const Y = Math.max(0, y + 419 - (bottom + 419) * ramp(y, -370, -408));
  return [(X - (x > 0 ? 11 : 3) * boot) * scale, Y * scale, Z * scale];
}
const shield = axeRig({ faction: 'reed' });
function makeShield(origin) {
  const result = shield.makeShield(origin);
  for (const values of [result.positions, result.normals]) {
    for (let i = 0; i < values.length; i += 3) {
      const x = values[i] - (values === result.positions ? origin[0] : 0);
      const z = values[i + 2] - (values === result.positions ? origin[2] : 0);
      values[i] += x * (Math.cos(1.1) - 1) + z * Math.sin(1.1);
      values[i + 2] += z * (Math.cos(1.1) - 1) - x * Math.sin(1.1);
    }
  }
  return result;
}
// Follow the continuous skin and wrappings down from each elbow. Position
// alone cannot distinguish the palm from the adjacent tunic or cloak.
function segment(indices, point) {
  const welded = new Map(),
    vertices = new Map();
  function vertex(i) {
    if (vertices.has(i)) return vertices.get(i);
    const p = point(i),
      key = p.join();
    if (!welded.has(key)) welded.set(key, { p, neighbors: new Set() });
    const v = welded.get(key);
    vertices.set(i, v);
    return v;
  }
  for (let i = 0; i < indices.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = vertex(indices[i + k]),
        b = vertex(indices[i + ((k + 1) % 3)]);
      a.neighbors.add(b);
      b.neighbors.add(a);
    }
  for (const side of ['.R', '.L']) {
    const sleeve = side === '.R' ? [-165, -30, 92] : [165, -32, 25];
    const queue = [...welded.values()].filter(
      ({ p }) => Math.hypot(...p.map((v, k) => v - sleeve[k])) < 23,
    );
    while (queue.length) {
      const node = queue.pop(),
        [x, y, z] = node.p;
      if (node.arm || y > 12 || y < -136) continue;
      if (
        side === '.R'
          ? y < -108 && !((x < -140 && z > 51) || (x < -121 && z > 88))
          : y < -78 && !(x > 142 && y > -121 && z > -30 && z < 48)
      )
        continue;
      node.arm = side;
      queue.push(...node.neighbors);
    }
  }
  const cloth = [];
  for (const node of welded.values()) {
    const [, y] = node.p;
    node.weights = skinWeights(node.p, node);
    if (y < -136)
      for (const neighbor of node.neighbors) if (neighbor.arm) node.neighbors.delete(neighbor);
    if ((y > -43 && y < 210) || (y < -137 && y > -295)) cloth.push(node);
  }
  smoothCloth(cloth, 34);
  return vertices;
}
// Sever the small fused bridges between fingers and cloth. Each side
// of the cut must follow its own bone, even at full extension.
function finish({ parts, nodeByJoint }) {
  const body = parts.get('Body');
  const hands = new Set(['Hand.R', 'Hand.L'].map((name) => nodeByJoint.get(name)));
  const grip = body.points.map(([, y], i) => y < -60 && hands.has(body.joints[i * 4]));
  // Round off the remaining stubs of the baked strap under the fingers.
  body.points.forEach(([x, y, z], i) => {
    if (!grip[i] || x < 0) return;
    const tip = [x - 176, y + 90, z - 11];
    const radius = Math.hypot(tip[0] / 37, tip[1] / 34, tip[2] / 36);
    if (radius > 1)
      for (let k = 0; k < 3; k++) body.positions[i * 3 + k] -= scale * tip[k] * (1 - 1 / radius);
  });
  const kept = [];
  for (let i = 0; i < body.indices.length; i += 3) {
    const face = body.indices.slice(i, i + 3);
    if (face.every((j) => body.points[j][1] < -60) && face.some((j) => grip[j] !== grip[face[0]]))
      continue;
    kept.push(...face);
  }
  body.indices = kept;
  for (const part of parts.values()) patch(part, nodeByJoint);
}
// Close the reverse sides of the hands, haft and tunic. Match edges by
// position across UV islands and sample an unbroken area of each material.
function patch(part, nodeByJoint) {
  const border = new Map(),
    vertices = new Map();
  const vertex = (i) => {
    const key = part.points[i].join();
    if (!vertices.has(key)) vertices.set(key, i);
    return vertices.get(key);
  };
  for (let i = 0; i < part.indices.length; i++) {
    const a = vertex(part.indices[i]),
      b = vertex(part.indices[i % 3 === 2 ? i - 2 : i + 1]);
    const key = Math.min(a, b) + ':' + Math.max(a, b);
    if (!border.delete(key)) border.set(key, [a, b]);
  }
  while (border.size) {
    const rim = new Set(border.values().next().value),
      edges = [];
    let n;
    do {
      n = rim.size;
      for (const [key, [a, b]] of border) {
        if (!rim.has(a) && !rim.has(b)) continue;
        edges.push([a, b]);
        rim.add(a);
        rim.add(b);
        border.delete(key);
      }
    } while (rim.size > n);
    const mean = (values, k) => [...rim].reduce((v, i) => v + values[i * 3 + k] / rim.size, 0);
    const center = [0, 1, 2].map((k) => mean(part.positions, k));
    const [x, , z] = center.map((v) => v / scale);
    const first = rim.values().next().value;
    const hand = ['Hand.R', 'Hand.L'].some(
      (name) => nodeByJoint.get(name) === part.joints[4 * first],
    );
    const wood = hand && (x < -180 || (x > -120 && x < 0));
    const sample = hand
      ? wood
        ? x < -180
          ? [-213, -60, 28]
          : [-97, -148, 133]
        : x > 0
          ? [193, -81, 35]
          : [-176, -87, 102]
      : x < 0
        ? [-100, -99, 77]
        : z < -54
          ? [124, -96, -113]
          : [133, -76, 39];
    const dist = (i) => Math.hypot(...part.points[i].map((v, k) => v - sample[k]));
    let best = 0;
    for (let i = 1; i < part.points.length; i++) if (dist(i) < dist(best)) best = i;
    const uv = part.uvs.slice(2 * best, 2 * best + 2);
    const normal = hand
      ? wood
        ? [0, 0, -1]
        : x < 0
          ? [1, 0, 0]
          : Math.abs(z) > 18
            ? [0, 0, Math.sign(z)]
            : [-1, 0, 0]
      : x < 0
        ? [0, 0, 1]
        : [1, 0, 0];
    function add(i, p) {
      const idx = part.positions.length / 3;
      part.positions.push(...p);
      part.uvs.push(...uv);
      part.normals.push(...normal);
      part.tangents.push(0, 1, 0, 1);
      for (const key of ['weights', 'joints']) part[key].push(...part[key].slice(4 * i, 4 * i + 4));
      return idx;
    }
    const hub = add(first, center),
      copies = new Map();
    for (const i of rim) copies.set(i, add(i, part.positions.slice(i * 3, i * 3 + 3)));
    for (const [a, b] of edges) part.indices.push(copies.get(b), copies.get(a), hub);
  }
}
function fitEquipment(name, p, xyz, lo, hi) {
  // Extend the wooden stock on both sides of the fingers without stretching
  // the iron edge. The strand of wood in the fist remains on the body.
  const d = measure(xyz);
  // Pull the thin web fused to the hem back to the stock's round profile.
  if (d > 40 && xyz[1] > -170 && xyz[2] < 117) {
    const delta = xyz.map((v, k) => v - pivots['Hand.R'][k] - axis[k] * d);
    const radius = Math.hypot(...delta);
    const limit = 17;
    if (radius > limit) for (let k = 0; k < 3; k++) p[k] -= delta[k] * (1 - limit / radius) * scale;
  }
  const length = kit.axe.lengthMeters - (hi - lo) * scale;
  const offset = d < 0 ? -0.36 * ramp(-d, 53, 78) : 0.64 * ramp(d, 52, 94);
  for (let k = 0; k < 3; k++) p[k] += axis[k] * length * offset;
}
function skinWeights(xyz, region) {
  const [x, y, z] = xyz;
  const side = x < 0 ? '.R' : '.L';
  if (y > 211) {
    const head = ramp(y, 226, 314) * ramp(Math.abs(x), 127, 76);
    return { Head: head, Chest: 1 - head };
  }
  if (y < -136) {
    const leg = ramp(y, -131, -210) * Math.max(ramp(z, -84, -50), ramp(y, -248, -276));
    const knee = ramp(y, -202, -264),
      ankle = ramp(y, -318, -371);
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - knee),
      ['LowerLeg' + side]: leg * knee * (1 - ankle),
      ['Foot' + side]: leg * ankle,
    };
  }
  const chest = ramp(y, -46, 118);
  const blend = ramp(y, -2, 13);
  const arm =
    (region.arm ? 1 - blend : 0) +
    blend * ramp(Math.abs(x), 102, 144) * ramp(y, 218, 87) * ramp(z, -68, -28);
  const wrist = ramp(y, -22, -73),
    elbow = ramp(y, 90, 10);
  return {
    [y < -30 ? 'Hips' : 'Spine']: (1 - arm) * (1 - chest),
    Chest: (1 - arm) * chest,
    ['UpperArm' + side]: arm * (1 - elbow),
    ['LowerArm' + side]: arm * elbow * (1 - wrist),
    ['Hand' + side]: arm * wrist,
  };
}
function fitClip(clip) {
  fitAxeClip(clip);
  const { name, tracks } = clip;
  const hold = (axis, angle) => [
    [0, axis, angle],
    [1, axis, angle],
  ];
  const pitch = [1, 0, 0];
  tracks.Neck = hold([-0.26, -0.17, -0.15], 0.347);
  if (name === 'Fall' || name === 'Bow') return;
  if (name === 'Guard') {
    for (const key of ['UpperLeg.L', 'UpperLeg.R', 'Foot.L', 'Foot.R'])
      tracks[key] = tracks[key].map(([time, [x, y, z], angle]) => [time, [x, y, -z], angle]);
  }
  tracks['Hand.R'] = tracks['Hand.R'].map(([time, [x, y, z], angle]) => [time, [x, -y, -z], angle]);
  if (
    name.startsWith('Guard') ||
    name === 'Block' ||
    name.includes('Melee') ||
    name.includes('Thrust')
  )
    return;
  tracks['UpperArm.L'] = hold([1, 0, 0.12], -0.14);
  tracks['LowerArm.L'] = hold(pitch, -0.26);
  tracks['Hand.L'] = hold(pitch, 0.12);
  tracks['Hand.R'] = hold([0, 1, 0], -0.17);
}
function paint(source) {
  const data = source.albedo;
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = data.subarray(i, i + 3);
    if (g > r * 1.17 && b > r * 1.09)
      data.set(
        [r * 0.9 + 15, g * 1.08 + 7, b * 1.12 + 9].map((v) => Math.min(255, v)),
        i,
      );
    else if (r > g * 1.15 && g > b * 1.08)
      data.set(
        [1.13 * r + 4, 1.15 * g + 6, 1.16 * b + 5].map((v) => Math.min(255, v)),
        i,
      );
  }
  paintSurface(
    source,
    (x, y, z) => x > 154 && y < -58 && y > -112 && z > -36,
    (i, x, y, z) => {
      if (x > 153 && (z > 30 || z < -12) && data[i] < 120 && y < -70) data.set([159, 87, 59], i);
    },
  );
  paintSurface(
    source,
    (x, y, z) => y < -90 && y > -185 && x < -20 && z > 76,
    (i, x, y, z) => {
      const d = measure([x, y, z]);
      if (d < 48 || d > 127 || partAt([x, y, z]) !== 'Axe') return;
      if (data[i] < 1.13 * data[i + 1]) data.set([100, 59, 32], i);
    },
  );
  paintSurface(
    source,
    (x, y, z) =>
      (y > 305 && y < 377 && x > -14 && x < 74 && z > 80) ||
      y < -345 ||
      (y < 62 && y > -116 && x < -110),
    (i, x, y, z) => {
      const [r, g, b] = data.subarray(i, i + 3);
      if (y < 62) {
        if (r > 1.92 * g && r > 95 && b > 0.63 * g)
          data.set(y < -345 ? [77, 43, 30] : [194, 121, 88], i);
        return;
      }
      if (r > 1.82 * g && b > 0.63 * g && r > 97 && y > 340) data.set([178, 101, 70], i);
      const [cx, cy, cz] = x < 30 ? [12.7, 324, 129.7] : [47.4, 332.2, 107.1];
      const u = (0.84 * (x - cx) - 0.54 * (z - cz)) / 8.9,
        v = (y - cy - u * 1.4) / 2.95;
      const d = u * u + v * v + 0.6 * Math.abs(u * v);
      if (d > 1.32 || Math.abs(z - cz) > 9) return;
      const iris = 9.4 * (u - 0.04) ** 2 + v * v * 0.81;
      let color = d > 0.81 ? [54, 28, 21] : [175, 139, 112];
      if (iris < 1.17)
        color =
          iris > 0.78 ? [61, 35, 22] : iris < 0.24 ? [21, 14, 9] : [111 - 25 * v, 69 - 16 * v, 33];
      if ((u + 0.07) ** 2 + 0.12 * (v - 0.24) ** 2 < 0.005) color = [249, 226, 189];
      const alpha = ramp(d, 1.32, 0.75);
      for (let k = 0; k < 3; k++) data[i + k] += alpha * (color[k] - data[i + k]);
    },
  );
}
function hairMask(body, albedo, info) {
  const strands = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (y < 239 || Math.abs(x) > 110 || (y < 305 && z < 83)) continue;
    const k =
      3 *
      (Math.floor(body.uvs[2 * i] * info.width) +
        info.width * Math.floor(body.uvs[2 * i + 1] * info.height));
    if (albedo[k] < 139 && albedo[k + 1] < albedo[k] * 0.89) strands.push(i);
  }
  return strands;
}
await importSculpt({
  sha256: '3971683dad89a664468a3b43ae0b98ed75be3da286f564ddbd6882ec20c1aa97',
  name: 'Green Axe Handler',
  role: 'axe-handler',
  output: 'green-axe-handler.glb',
  mirrorX: false,
  equipment: { Axe: 'Hand.R' },
  leveled,
  world,
  prepare,
  pivots,
  measure,
  partAt,
  fitEquipment,
  skinWeights: (_, region) => region.weights,
  fitClip,
  makeShield,
  segment,
  joinEquipment: false,
  claspPoint: [-18, 180, 118],
  paint,
  hairMask,
  finish,
});
