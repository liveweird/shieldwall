// Fitted in thousandths of the owner-supplied green_bow.glb's source unit.
import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import { importSculpt, smooth } from './import-sculpt.mjs';
import { bowTracks } from './bow-pose.mjs';
import { tube, makeFittedShield, emptyPrimitive, ellipsoid } from './generate-warriors.mjs';

const c = Math.cos(0.164),
  s = Math.sin(0.164);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const scale = 1.94 / 967;
const world = ([x, y, z]) => [(-34 - x) * scale, (y + 445) * scale, (z + 111) * scale];
const pivots = {
  'UpperArm.R': [-178, 226, -105],
  'LowerArm.R': [-198, 65, -89],
  'Hand.R': [-208, -86, -55],
  'UpperArm.L': [110, 226, -102],
  'LowerArm.L': [150, 64, -72],
  'Hand.L': [185, -52, 59],
  Neck: [-38, 285, -101],
  Head: [-42, 375, -91],
  'UpperLeg.R': [-105, -40, -110],
  'LowerLeg.R': [-138, -232, -122],
  'Foot.R': [-181, -392, -137],
  'UpperLeg.L': [45, -40, -125],
  'LowerLeg.L': [70, -232, -147],
  'Foot.L': [102, -392, -174],
};

// Work in a grip frame. +Y follows the stave toward the upper tip and
// +X runs from the wrapped grip to the string, as it does on the stock rig.
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];
const up = unit([-0.41, 0.89, 0.2]);
const side = unit(cross([0.845, 0.46, 0.27], up));
const draw = cross(up, side);
const local = (vector) =>
  [draw, up, side].map((axis) => axis.reduce((d, v, k) => d + v * vector[k], 0));
const atGrip = ([x, y, z]) => local([185 - x, y + 52, z - 59]);

// The grip and sleeves are welded to the sculpt. Follow the arm surfaces
// below the armpits without capturing the adjacent pouch, belt or thighs.
function segment(indices, point) {
  const nodes = new Map(),
    vertices = new Map();
  for (const i of indices) {
    if (vertices.has(i)) continue;
    const xyz = point(i),
      key = xyz.join(',');
    if (!nodes.has(key)) nodes.set(key, { xyz, neighbors: new Set() });
    vertices.set(i, nodes.get(key));
  }
  for (let i = 0; i < indices.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = vertices.get(indices[i + k]),
        b = vertices.get(indices[i + ((k + 1) % 3)]);
      a.neighbors.add(b);
      b.neighbors.add(a);
    }
  function mark(region, start, accept) {
    const queue = [...nodes.values()].filter(({ xyz }) => start(...xyz));
    while (queue.length) {
      const node = queue.pop();
      if (node.region === region || !accept(node.xyz)) continue;
      node.region = region;
      queue.push(...node.neighbors);
    }
  }
  mark(
    'arrows',
    (x, y) => x < -195 && y > 326,
    ([, y]) => y > 298,
  );
  mark(
    'left',
    (x, y, z) => x > 185 && z > 37 && y < -45,
    ([, y]) => y < 93,
  );
  mark(
    'right',
    (x, y) => x < -215 && y < -50 && y > -104,
    ([, y]) => y < 93,
  );
  // The slack sculpted cord is replaced by two deforming segments.
  mark(
    'cord',
    (x, y, z) => Math.abs(x - 90) < 9 && Math.abs(y) < 9 && z > 100,
    (xyz) => {
      const [u, v, w] = atGrip(xyz);
      return u > 95 && u < 125 && w > 4 && w < 29 && v > -313 && v < 259;
    },
  );
  return new Map([...vertices].map(([i, node]) => [i, node.region]));
}
function partAt(xyz, region) {
  const [x, y, z] = xyz;
  if (region === 'arrows') return 'Quiver';
  if (region === 'cord') return null;
  if (region === 'left' || (y > 83 && z > 52)) {
    const [u, v, w] = atGrip(xyz);
    if ((v < -210 && v > -318 && u > 96) || (v > 200 && v < 268 && u > 101)) return null;
    if (y < -94 || (w > -37 && (v > 50 || v < -54 || u > 76)) || (y > 84 && z > 50)) return 'Bow';
  }
  // The quiver crosses the back from the belt to the right shoulder.
  if (
    region !== 'right' &&
    y > -10 &&
    y < 301 &&
    ((z < -174 && Math.abs(x + 0.69 * y - 30) < 95) || (y > 242 && x < -130 && z < -82))
  )
    return 'Quiver';
  return 'Body';
}
function skinWeights([x, y, z], region) {
  if (y < -124 && !region) {
    const calf = smooth((-y - 196) / 74),
      foot = smooth((-y - 353) / 48);
    const side = x < -33 ? '.R' : '.L';
    const leg =
      smooth((-y - 123) / 74) *
      Math.max(smooth((-y - 182) / 32), smooth((Math.abs(x + 33) - 31) / 32));
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - calf),
      ['LowerLeg' + side]: leg * calf * (1 - foot),
      ['Foot' + side]: leg * foot,
    };
  }
  if (y >= 278) {
    const head = smooth((y - 282) / 44);
    return { Head: head, Chest: 1 - head };
  }
  const right = region === 'right' || (!region && x < -34);
  const side = right ? '.R' : '.L';
  const sleeve =
    smooth((Math.abs(x + 34) - 90) / 54) * smooth((z + 194) / 53) * smooth((272 - y) / 78);
  const blend = smooth((y - 58) / 35);
  const arm = (region ? 1 - blend : 0) + blend * sleeve;
  const wrist = right ? smooth((-y + 9) / 58) : smooth((z + 36) / 55);
  const elbow = smooth((119 - y) / 95),
    chest = smooth((y + 15) / 154);
  const hip = smooth((-y - 2) / 105);
  return {
    Hips: (1 - arm) * hip,
    Spine: (1 - arm) * (1 - chest) * (1 - hip),
    Chest: (1 - arm) * chest,
    ['UpperArm' + side]: arm * (1 - elbow),
    ['LowerArm' + side]: arm * elbow * (1 - wrist),
    ['Hand' + side]: arm * wrist,
  };
}

// Preserve the grip, straighten the out-of-plane drift in the limbs and
// lengthen each half independently. The lower limb is longer in the input.
const grip = world(pivots['Hand.L']);
function finish({ parts, origins, nodeByJoint }) {
  const bow = parts.get('Bow'),
    body = parts.get('Body');
  // The source has a pointed bulge beside the mouth on the quiver side.
  // Stroke it back toward the cheek in the sculpt's turned head frame.
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (y < 327 || y > 388) continue;
    const side = -0.711 * (x + 38) + 0.703 * (z + 101);
    const forward = 0.703 * (x + 38) + 0.711 * (z + 101);
    const cheek =
      smooth((12 - side) / 30) * smooth((forward - 40) / 42) * smooth(1 - Math.abs(y - 358) / 30);
    body.positions[3 * i] += 18 * scale * cheek;
    body.positions[3 * i + 2] += 1.5 * scale * cheek;
  }
  const half = kit.selfBow.lengthMeters / 2;
  const brace = origins.get('BowNock')[0] - grip[0];
  const along = bow.points.map((p) => atGrip(p)[1]);
  const bottom = -Math.min(...along),
    top = Math.max(...along);
  const bowPoints = new Set(bow.points.map((xyz) => xyz.join(',')));
  const vertex = (arr, i) => arr.slice(3 * i, 3 * i + 3);
  for (const part of [body, bow]) {
    for (const [i, xyz] of part.points.entries()) {
      const hand = part.joints.slice(4 * i, 4 * i + 4).indexOf(nodeByJoint.get('Hand.L'));
      if (hand < 0) continue;
      const mix = part.weights[4 * i + hand];
      for (const [attr, stride] of [
        [part.normals, 3],
        [part.tangents, 4],
      ]) {
        const from = attr.slice(i * stride, i * stride + 3),
          to = local(from);
        attr.splice(i * stride, 3, ...unit(to.map((v, k) => from[k] + mix * (v - from[k]))));
      }
      const [u, v, w] = atGrip(xyz);
      const p = [u * scale, v * scale, w * scale];
      if (part === bow || bowPoints.has(xyz.join(','))) {
        const extent = v < 0 ? bottom : top;
        const t = smooth((Math.abs(v) - 54) / (extent - 87));
        // Fit the stave in the same plane as the arrow and brace the tips.
        const tipU = v < 0 ? 95 : 97;
        const tipW = v < 0 ? 22 : 31;
        p[0] += t * (brace - tipU * scale);
        p[1] +=
          (Math.sign(v) * Math.max(0, Math.abs(v) - 54) * (half - extent * scale)) / (extent - 54);
        p[2] -= t * tipW * scale;
      }
      const from = vertex(part.positions, i);
      for (let k = 0; k < 3; k++)
        part.positions[i * 3 + k] = from[k] + mix * (grip[k] + p[k] - from[k]);
    }
  }
  // Reuse a pale fletching texel for the linen string. Only the centre
  // ring follows BowNock so that both ends stay on the stave through release.
  const quiver = parts.get('Quiver');
  const nock = origins.get('BowNock');
  const feather = quiver.points.findIndex(([x, y, z]) => y > 350 && x < -190 && z > -125);
  if (feather < 0) throw Error('Missing fletching swatch');
  const uv = quiver.uvs.slice(2 * feather, 2 * feather + 2);
  for (const sign of [-1, 1]) {
    const start = bow.positions.length / 3;
    const n = 6;
    const y = grip[1] + sign * (half - 0.084);
    const notch = along
      .map((_, i) => vertex(bow.positions, i))
      .filter((p) => Math.abs(p[1] - y) < 0.022);
    if (!notch.length) throw Error('Missing bow notch');
    const center = grip.map((_, k) => notch.reduce((sum, p) => sum + p[k], 0) / notch.length);
    tube(bow, center, nock, 0.003, 'Hand.L', n, false);
    for (let i = start; i < bow.positions.length / 3; i++) {
      if (i >= start + n + 1) bow.joints[4 * i] = nodeByJoint.get('BowNock');
      bow.uvs.splice(2 * i, 2, ...uv);
      bow.tangents.push(0, 1, 0, 1);
    }
  }
}
// Fasten the board on the outside of the quiver. Chest rotation carries the
// board through the draw, while the sheathed sword stays with the belt.
function stowedGear(nodeByJoint) {
  const board = makeFittedShield('reed');
  for (let i = 0; i < board.positions.length; i += 3) {
    board.positions[i] = -0.19 - board.positions[i];
    board.positions[i + 1] += 1.07;
    board.positions[i + 2] = -0.265 - board.positions[i + 2];
    board.normals[i] *= -1;
    board.normals[i + 2] *= -1;
    board.joints[(4 * i) / 3] = nodeByJoint.get('Chest');
  }
  const sword = emptyPrimitive(2);
  sword.colors = [];
  const leather = [0.095, 0.042, 0.022],
    iron = [0.24, 0.235, 0.21],
    brass = [0.56, 0.31, 0.078];
  function color(tint) {
    while (sword.colors.length < sword.positions.length) sword.colors.push(...tint);
  }
  // Measure along the rake of the scabbard from the crossguard.
  const at = (d, across = 0) => [
    0.267 + 0.052 * d,
    0.955 - 0.877 * d + 0.48 * across,
    0.012 - 0.48 * d - 0.877 * across,
  ];
  const blade = kit.sword.headLengthMeters;
  const pommel = blade - kit.sword.lengthMeters;
  function band(start, end, radius, tint) {
    tube(sword, at(start), at(end), radius, 'Hips', 12);
    color(tint);
  }
  band(0, blade, [0.038, 0.021], leather);
  band(0.01, 0.04, 0.04, brass);
  band(blade - 0.055, blade, [0.025, 0.022], iron);
  band(pommel, 0, 0.021, leather);
  for (let d = pommel + 0.02; d < -0.012; d += 0.021) band(d, d + 0.003, 0.022, brass);
  tube(sword, at(0, -0.091), at(0, 0.091), 0.017, 'Hips', 10);
  color(iron);
  ellipsoid(sword, at(pommel), [0.034, 0.024, 0.044], 'Hips', 12, 6);
  color(brass);
  return { StowedShield: board, StowedSword: sword };
}
function hairMask(body, albedo, info) {
  const strands = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (y < 302 || y > 410 || x < -147 || x > 62 || 0.75 * z + 0.66 * x > -48) continue;
    const u = Math.floor(body.uvs[i * 2] * info.width),
      v = Math.floor(body.uvs[i * 2 + 1] * info.height);
    const offset = (v * info.width + u) * 3;
    const [r, g, b] = albedo.subarray(offset, offset + 3);
    if (r > g * 1.12 && r < g * 1.6 && g > 42 && b < g * 0.76) strands.push(i);
  }
  return strands;
}
function paint({ albedo }) {
  // Reed wool with the original woven highlights and ochre cap band.
  for (let i = 0; i < albedo.length; i += 3) {
    const r = albedo[i],
      g = albedo[i + 1],
      b = albedo[i + 2];
    if (b > g * 1.12 && g > r * 1.1) {
      albedo[i + 1] = Math.min(255, g + 0.45 * b);
      albedo[i + 2] = Math.round(b * 0.92);
    }
  }
}
function fitClip(clip, origins) {
  const { name, tracks } = clip;
  if (name === 'Bow') {
    clip.tracks = bowTracks(origins, origins.get('BowNock')[0] - grip[0], {
      relaxWrist: true,
      carry: { twist: 0.04, grip: [-0.454, 0.915, 0.341], fingers: [0.36, 0.777, 0.099] },
      aim: { grip: [0.054, 1.525, 0.764], fingers: [0.132, 1.591, 0.176] },
    });
  }
  if (name === 'Idle')
    for (const key of Object.keys(tracks))
      if (key.includes('Leg.') || key.startsWith('Foot.')) delete tracks[key];
  if (name !== 'March' && name !== 'Idle') {
    clip.tracks.Neck = [
      [0, [0.045, 1, 0.2], 0.78],
      [1, [0.045, 1, 0.2], 0.78],
    ];
  }
}
await importSculpt({
  sha256: 'cf4fbe3cdec2ede18ee7f85318fb9625be1679b51547604bb60839d612f11caa',
  name: 'Green Bow',
  role: 'bow',
  output: 'green-bow.glb',
  world,
  leveled,
  pivots,
  segment,
  skinWeights,
  partAt,
  equipment: { Bow: 'Hand.L', Quiver: 'Chest' },
  fitClip,
  claspPoint: [-32, 213, 6],
  finish,
  stowedGear,
  paint,
  hairMask,
});
