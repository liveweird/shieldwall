import { importSculpt, smooth } from './import-sculpt.mjs';
import { handlerRig } from './axe-handler-rig.mjs';
import { paintSurface } from './paint-surface.mjs';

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
function cutLead([x, y, z]) {
  return (
    x > 128 &&
    y < -70 &&
    y > -151 &&
    ((z > 47 && x > 137) ||
      (z < -26 && x > 155) ||
      (y < -123 && x > 150) ||
      (x > 135 && x < 141 && y > -119 && z > -22 && z < 48))
  );
}
function armRegion(side, x, y, z) {
  return (
    y >= -136 &&
    (side === '.R'
      ? y >= -108 || (x < -140 && z > 51) || (x < -121 && z > 88)
      : y >= -78 || (x > 142 && y > -121 && z > -30 && z < 48))
  );
}
function shapeStock(p, xyz, d) {
  // Pull the thin web fused to the hem back to the stock's round profile.
  if (d > 40 && xyz[1] > -170 && xyz[2] < 117) {
    const delta = xyz.map((v, k) => v - pivots['Hand.R'][k] - axis[k] * d);
    const radius = Math.hypot(...delta);
    const limit = 17;
    if (radius > limit) for (let k = 0; k < 3; k++) p[k] -= delta[k] * (1 - limit / radius) * scale;
  }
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
await importSculpt({
  ...handlerRig({
    faction: 'reed',
    pitch: 0.21,
    shift: 0.17,
    scale,
    cutLead,
    armRegion,
    neck: [[-0.26, -0.17, -0.15], 0.347],
    measure,
    axis,
    shapeStock,
  }),
  sha256: '3971683dad89a664468a3b43ae0b98ed75be3da286f564ddbd6882ec20c1aa97',
  name: 'Green Axe Handler',
  output: 'green-axe-handler.glb',
  world,
  pivots,
  partAt,
  claspPoint: [-18, 180, 118],
  paint,
});
