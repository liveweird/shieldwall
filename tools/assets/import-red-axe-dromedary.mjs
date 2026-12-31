import { importSculpt, smooth } from './import-sculpt.mjs';
import { dromedaryHandlerRig } from './dromedary-handler-rig.mjs';
import { paintSurface } from './paint-surface.mjs';

const ramp = (x, a, b) => smooth((x - a) / (b - a));
const scale = 1.94 / 853;
const pivots = {
  'Shoulder.R': [-95, 207, 12],
  'UpperArm.R': [-147, 168, 45],
  'LowerArm.R': [-163, 56, 81],
  'Hand.R': [-180, -76, 126],
  'Shoulder.L': [106, 217, 0],
  'UpperArm.L': [153, 169, 13],
  'LowerArm.L': [163, 63, 59],
  'Hand.L': [204, 56, 222],
  Neck: [-13, 269, 3],
  Head: [-6, 336, 3],
  'UpperLeg.R': [-73, -28, 8],
  'LowerLeg.R': [-99, -232, -3],
  'Foot.R': [-132, -373, -9],
  'UpperLeg.L': [80, -28, -16],
  'LowerLeg.L': [112, -230, -33],
  'Foot.L': [147, -374, -49],
};
const axis = [171, -105, 114].map((v) => v / Math.hypot(171, 105, 114));
const measure = (xyz) => xyz.reduce((d, v, k) => d + (v - pivots['Hand.R'][k]) * axis[k], 0);

// Remove the baked strap above the fist, the loop below the fingers,
// the white spur at the cuff and the loose strand behind the elbow.
function cutLead([x, y, z]) {
  return (
    x > 254 ||
    z > 270 ||
    (x > 168 && z > 244 && y > 77) ||
    (x > 210 && z > 184 && y > 82) ||
    (x > 203 && z > 220 && y > 88) ||
    (x > 165 && z > 186 && y < 20) ||
    (x > 223 && z > 97 && z < 174 && y > 63 && y < 101) ||
    (x > 179 && y > 21 && y < 114 && z < 5) ||
    (x > 203 && y > -109 && y <= 21 && z < 0) ||
    (x > 208 && y > -113 && y < 0)
  );
}
function partAt(xyz) {
  const [x, y, z] = xyz;
  const d = measure(xyz);
  if (
    (x < -222 && y < -8 && d < -48 && z > 48) ||
    (x < -46 && y < -78 && y > -262 && d > 45 && (z > 145 || (x < -117 && z > 105 && y < -159)))
  )
    return 'Axe';
  return 'Body';
}

// The scan merges the four curled fingers. Follow their arc around
// the lead, fading out before the thumb and the heel of the palm.
function knuckles(x, y, z) {
  const edge = ramp(z, 206, 241) * ramp(x, 164, 186) * ramp(y, 26, 34) * ramp(y, 74, 67);
  const height = y - 0.00095 * (x - 214) ** 2 + 0.046 * (z - 245);
  const crease = Math.min(...[38, 49.5, 62].map((h) => Math.abs(height - h)));
  const groove = Math.exp(-0.5 * (crease / 2.15) ** 2);
  return { edge, groove };
}

function world([x, y, z]) {
  if (x > 160 && z > 206 && y > 26 && y < 74) {
    const { edge, groove } = knuckles(x, y, z);
    const relief = edge * (0.6 - 2.85 * groove);
    x += (relief * (x - 205)) / 37;
    z += (relief * (z - 214)) / 36;
  }
  // Relax the splayed boots, remove the sideways tilt through both
  // soles, and bring the long reaching arm back over the near hip.
  if (x > 190 && z > 119 && z < 222 && y > 54 && y < 113) {
    // Smooth the remaining edge of the white spur into the wrist.
    x -= (x - 190) * ramp(z, 222, 184) * ramp(z, 119, 150) * ramp(y, 54, 76) * ramp(y, 113, 91);
  }
  const boot = ramp(y, -286, -370);
  const lateral = x > 0 ? 147 : -132,
    depth = x > 0 ? -49 : -9;
  const a = x - lateral,
    b = z - depth;
  const angle = (x > 0 ? -0.63 : 0.065) * boot;
  const bottom = x > 0 ? -432 - 0.067 * z : -423 - 0.062 * z;
  const Y = Math.max(0, y + 426 - (bottom + 426) * ramp(y, -371, -416));
  const wrist = ramp(x, 127, 164) * ramp(z, 82, 209) * ramp(y, 158, 115) * ramp(y, 0, 18);
  return [
    (lateral + Math.cos(angle) * a + Math.sin(angle) * b + (x > 0 ? -19 : 10) * boot + 11 * wrist) *
      scale,
    Y * scale,
    (depth + Math.cos(angle) * b - Math.sin(angle) * a + (x > 0 ? 24 : -10) * boot - 35 * wrist) *
      scale,
  ];
}

// The leather cut leaves a jagged edge on the top of the fist. Relax
// only its seam and the cuff, welding the coincident UV islands first.
function smoothGrip({ positions, normals, indices }) {
  const weld = new Map(),
    vertices = new Map();
  for (let i = 0; i < positions.length; i += 3) {
    const p = positions.slice(i, i + 3);
    const [x, y, z] = p.map((v) => v / scale);
    if (x < 146 || z < 90 || y < 430 || y > 555) continue;
    const key = p.join();
    if (!weld.has(key))
      weld.set(key, {
        p,
        n: normals.slice(i, i + 3),
        adj: new Set(),
        strength: Math.max(ramp(y, 490, 505), ramp(y, 465, 448)),
      });
    vertices.set(i / 3, weld.get(key));
  }
  for (let i = 0; i < indices.length; i++) {
    const a = vertices.get(indices[i]),
      b = vertices.get(indices[i % 3 === 2 ? i - 2 : i + 1]);
    if (a && b && a !== b) {
      a.adj.add(b);
      b.adj.add(a);
    }
  }
  const moved = [...weld.values()].filter((v) => v.strength && v.adj.size);
  for (let pass = 0; pass < 8; pass++) {
    for (const v of moved) {
      const f = (0.48 * v.strength) / v.adj.size;
      const avg = (key, k) =>
        v[key][k] + [...v.adj].reduce((sum, w) => sum + f * (w[key][k] - v[key][k]), 0);
      v.next = v.p.map((_, k) => avg('p', k));
      v.normal = v.n.map((_, k) => avg('n', k));
    }
    for (const v of moved) {
      v.p = v.next;
      v.n = v.normal;
    }
  }
  for (const [i, v] of vertices) {
    if (!v.strength) continue;
    const len = Math.hypot(...v.n);
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = v.p[k];
      normals[i * 3 + k] = v.n[k] / len;
    }
  }
}

function paint(source) {
  const data = source.albedo;
  const color = (i, rgb, alpha = 1) => {
    for (let c = 0; c < 3; c++)
      data[i + c] = Math.min(255, Math.max(0, data[i + c] + alpha * (rgb[c] - data[i + c])));
  };
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = data.subarray(i, i + 3);
    if (r > 1.46 * g && b > 0.86 * g) color(i, [1.34 * r + 5, 1.08 * g + 3, 1.11 * b + 4]);
    else if (r > g && g > b * 1.07) color(i, [1.14 * r + 5, 1.13 * g + 5, 1.12 * b + 4]);
  }
  // Restore the lids and brow over the two black smudges on the face.
  paintSurface(
    source,
    (x, y, z) => y > 342 && y < 394 && x > -23 && x < 74 && z > 17,
    (i, x, y, z) => {
      const left = x > 29;
      const [cx, cy, cz] = left ? [47.2, 365.5, 53] : [6.1, 364.6, 74.5];
      const dx = x - cx,
        dz = z - cz;
      const u = left ? 0.5 * dx - 0.866 * dz : 0.98 * dx - 0.19 * dz;
      if (Math.abs(u) > 21 || Math.abs(dz) > 23) return;
      const outside = left ? u : -u;
      const v = y - cy - 0.08 * outside;
      const shade = Math.max(0, 1 - Math.abs(v - 2) / 18);
      const a = ramp(Math.abs(u), 21, 13) * ramp(v, -11, -6) * ramp(v, 20, 12);
      color(i, [174 - 66 * shade, 103 - 52 * shade, 72 - 40 * shade], a);
      const brow = v - 9 - 0.26 * outside;
      color(i, [54, 31, 20], ramp(Math.abs(brow), 4.5, 2.1) * ramp(Math.abs(u), 17, 10));
      const d = (u / 10.6) ** 2 + (v / 3.6) ** 2 + 0.017 * Math.abs(u * v);
      if (d > 1.6) return;
      const iris = ((u - 2.2) / 3.4) ** 2 + ((v - 0.35) / 3.35) ** 2;
      let rgb = d > 0.8 ? [49, 26, 17] : [201, 164, 132];
      if (iris < 1.12)
        rgb =
          iris < 0.31 ? [20, 13, 9] : iris > 0.76 ? [56, 32, 20] : [127 - 10 * v, 77 - 7 * v, 39];
      if ((u - 1.1) ** 2 + (v - 1.3) ** 2 < 0.77) rgb = [253, 224, 182];
      color(i, rgb, ramp(d, 1.6, 1));
    },
  );
  // Recover the missing mouth line and the droop of the moustache.
  paintSurface(
    source,
    (x, y, z) => z > 39 && y > 273 && y < 351 && x > -52 && x < 80,
    (i, x, y, z) => {
      const u = 0.875 * (x - 34) - 0.484 * (z - 86);
      const v = y - 327 + 0.009 * u * u;
      const edge = ramp(Math.abs(u), 31, 17);
      const hair = 4 * Math.sin(u * 1.72 - 0.37 * v) + 5 * Math.cos(u * 0.84 - 0.18 * v);
      if (data[i] < 131 && y < 339) color(i, [68 + hair, 46 + hair * 0.9, 34 + hair * 0.77], 0.47);
      if (v > 1 && v < 14)
        color(i, [60 + hair, 38 + hair, 24 + hair], edge * ramp(v, 14, 9) * 0.86);
      color(i, [35, 17, 14], edge * ramp(Math.abs(v), 3.7, 1.3));
      color(i, [155, 83, 60], ramp(Math.abs(u), 15, 8) * ramp(Math.abs(v + 2), 2.6, 0.6));
    },
  );
  // The reverse of the shoulder has a duplicate scrap of cream trim.
  paintSurface(
    source,
    (x, y, z) => x < -37 && z < -68 && y > 65 && y < 246,
    (i, x, y) => {
      const [r, g] = data.subarray(i, i + 2);
      if (g > r * 0.6 && r > 69 && y > 58 - 0.18 * x)
        color(i, [116 + 9 * Math.sin(x * 0.72 + y), 49, 53], 0.89);
    },
  );
  // Isolated remnants of the white wrist tag and stray green belt pixels.
  paintSurface(
    source,
    (x, y, z) =>
      (x > 163 && z > 117 && y > 18 && y < 116) || (Math.abs(x) < 84 && y > 0 && y < 99 && z > 84),
    (i, x, y, z) => {
      const [r, g] = data.subarray(i, i + 2);
      if (x > 160) {
        if (z > 178 && ((y > 64 && x > 194) || y < 35) && r < 153) color(i, [186, 114, 74], 0.88);
        if (g > r * 0.89 && g > 104) color(i, z > 182 ? [182, 111, 72] : [92, 54, 34]);
        const { edge, groove } = knuckles(x, y, z);
        color(
          i,
          [205 - 92 * groove, 131 - 76 * groove, 87 - 52 * groove],
          edge * (0.52 + 0.28 * groove),
        );
      } else if (g > r && g > 58) color(i, [141, 98, 61]);
    },
  );
}
const rig = dromedaryHandlerRig({
  faction: 'hill',
  pitch: 0.155,
  yaw: 0.33,
  offset: [0.347, 0.11, 0.085],
  scale,
  cutLead,
  leadSample: [207, 55, 248],
  bracerSample: [196, 83, 127],
  sleeveSeed: (side) => (side === '.R' ? [-187, -17, 145] : [196, 61, 152]),
  armRegion: (side, x, y, z) => side === '.R' && y > -126 && x < -118 && z > 40,
  sleeveDepth: (x, y, z) => (x < 0 ? ramp(z, 8, 66) : ramp(z, 11, 40) * ramp(y, 0, 45)),
  leadArm: (x, y, z) =>
    ramp(x, 91, 157) *
    ramp(y, 215, 110) *
    ramp(z, -13, 63) *
    Math.max(ramp(y, 4, 63), ramp(z, 69, 132)),
  wristDepth: [105, 190],
  elbowDepth: [32, 96],
  neck: [[1, 0, 0], 0.085],
  measure,
  axis,
});
await importSculpt({
  ...rig,
  finish(context) {
    rig.finish(context);
    smoothGrip(context.parts.get('Body'));
  },
  sha256: 'b6eb0d88b9f33cb63235cfd96e98fb1a59b772293208d61967b4ec4c997282c6',
  name: 'Red Axe Dromedary',
  output: 'red-axe-dromedary.glb',
  world,
  pivots,
  partAt,
  claspPoint: [-32, 193, 111],
  paint,
});
