// Landmarks measured on the supplied green_axe.glb in thousandths of its source unit.
import { axeRig, fitAxeClip } from './axe-rig.mjs';
import { importSculpt, smooth } from './import-sculpt.mjs';
import { paintSurface } from './paint-surface.mjs';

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
const { fitEquipment, makeShield, segment } = axeRig({
  axis,
  pivots,
  scale,
  measure,
  partAt,
  faction: 'reed',
});
function skinWeights([x, y, z], { region }) {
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
function paint(source) {
  const {
    albedo,
    info: { width },
  } = source;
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
  paintSurface(
    source,
    (x, y, z) =>
      (y > 392 && y < 441 && x > -6 && x < 85 && z > -30) ||
      (y > -322 && y < -190 && x < 15 && z < 0),
    correct,
  );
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
  fitClip: fitAxeClip,
  claspPoint: [-18, 231, 34],
  makeShield,
  paint,
  hairMask,
});
