// Landmarks measured on the supplied red_axe.glb in thousandths of its source unit.
import { axeRig, fitAxeClip } from './axe-rig.mjs';
import { importSculpt, smooth, smoothCloth } from './import-sculpt.mjs';
import { paintSurface } from './paint-surface.mjs';

const c = Math.cos(0.2),
  s = Math.sin(0.2);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const scale = 1.94 / 951;
const world = ([x, y, z]) => [(14 - x) * scale, (y + 434) * scale, (z + 104) * scale];
const pivots = {
  'UpperArm.R': [-143, 207, -65],
  'LowerArm.R': [-182, 87, -4],
  'Hand.R': [-181, -58, 25],
  'UpperArm.L': [177, 207, -73],
  'LowerArm.L': [220, 83, -51],
  'Hand.L': [233, -61, -33],
  Neck: [-9, 312, -55],
  Head: [-8, 390, -51],
  'UpperLeg.R': [-82, -34, -107],
  'LowerLeg.R': [-122, -235, -111],
  'Foot.R': [-143, -382, -114],
  'UpperLeg.L': [115, -34, -107],
  'LowerLeg.L': [151, -235, -110],
  'Foot.L': [165, -382, -118],
};

// The sculpt has a continuous palm and haft. Cut through the wood on either
// side of the fingers. The underside of the blade passes in front of the knee.
const axis = [0.72, -0.3, 0.65].map((v) => v / Math.hypot(0.72, 0.3, 0.65));
const measure = (xyz) => xyz.reduce((d, v, k) => d + (v - pivots['Hand.R'][k]) * axis[k], 0);
function partAt(xyz) {
  const [x, y, z] = xyz;
  const d = measure(xyz);
  const radius = Math.hypot(...xyz.map((v, k) => v - pivots['Hand.R'][k] - d * axis[k]));
  if (
    (d < -60 && radius < 34 && x < -213) ||
    (d > 60 && radius < 32 && y < -62) ||
    (z > (x < -123 && y < -150 ? 30 : 63) && y < -105 && y > -250 && x < 12)
  )
    return 'Axe';
  return 'Body';
}
const {
  fitEquipment,
  makeShield,
  segment: armRegions,
} = axeRig({ axis, pivots, scale, measure, partAt, faction: 'hill' });
function segment(indices, point) {
  const vertices = armRegions(indices, point);
  const cloth = [];
  for (const node of new Set(vertices.values())) {
    node.weights = skinWeights(node.xyz, node.region);
    const [, y] = node.xyz;
    if ((y > 12 && y < 378) || (y < -112 && y > -295)) cloth.push(node);
  }
  smoothCloth(cloth, 18);
  return vertices;
}
function skinWeights([x, y, z], region) {
  if (y < -110 && !region) {
    const side = x < 14 ? '.R' : '.L';
    const calf = smooth((-y - 202) / 68),
      foot = smooth((-y - 351) / 47);
    // The central hanging fold and the outer train lie behind both knees.
    const clearOfCloak = Math.max(
      smooth((z + 161) / 28),
      smooth((-y - 259) / 41),
      smooth((Math.abs(x) - 55) / 25) * smooth((z + 201) / 27),
    );
    const leg = smooth((-y - 126) / 88) * clearOfCloak * smooth((Math.abs(x - 14) - 4) / 92);
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - calf),
      ['LowerLeg' + side]: leg * calf * (1 - foot),
      ['Foot' + side]: leg * foot,
    };
  }
  if (y > 284) {
    const head = smooth((y - 284) / 67) * smooth((113 - Math.abs(x)) / 48);
    return { Head: head, Chest: 1 - head };
  }
  const side = region ?? (x < 14 ? '.R' : '.L');
  const sleeve =
    smooth((Math.abs(x - 14) - 115) / 33) *
    smooth((z + (x < 14 ? 99 : 129)) / 47) *
    smooth((258 - y) / 85);
  const blend = smooth((y - 49) / 31);
  const arm = (region ? 1 - blend : 0) + blend * sleeve;
  const wrist = smooth((-y + 35) / 52),
    elbow = smooth((127 - y) / 84);
  const chest = smooth((y + 45) / 171);
  return {
    [y < -32 ? 'Hips' : 'Spine']: (1 - arm) * (1 - chest),
    Chest: (1 - arm) * chest,
    ['UpperArm' + side]: arm * (1 - elbow),
    ['LowerArm' + side]: arm * elbow * (1 - wrist),
    ['Hand' + side]: arm * wrist,
  };
}

// Resolve the turned head in its own plane, with depth toward the nose.
const across = (x, z) => 0.81965 * x - 0.57287 * z;
const forward = (x, z) => 0.57287 * x + 0.81965 * z;
function isHair(x, y, z, r, g, b) {
  if (y < 319 || Math.abs(x + 6) > 92 || z < -143 || g < 0.48 * r || g > 0.89 * r || b > 0.86 * r)
    return false;
  const u = across(x, z),
    f = forward(x, z);
  if (y < 372 && (Math.abs(u - 26) > 60 || f < -47 || (f < 0 && g < r * 0.62))) return false;
  if (y > 404 && y < 433 && f > 13 && Math.abs(u - 26) < 40) return false;
  return r < 99 || (r < 138 && (y > 469 || f < -60));
}
function hairMask(body, albedo, info) {
  const strands = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    const u = Math.floor(body.uvs[2 * i] * info.width),
      v = Math.floor(body.uvs[2 * i + 1] * info.height);
    const k = 3 * (v * info.width + u);
    if (isHair(x, y, z, albedo[k], albedo[k + 1], albedo[k + 2])) strands.push(i);
  }
  return strands;
}

function paint(source) {
  const { albedo } = source;
  const original = Buffer.from(albedo);
  const hair = new Set();
  paintSurface(
    source,
    (x, y, z) => (y > 310 && Math.abs(x) < 114) || (y < -104 && y > -223 && z < -146 && x < -27),
    (i, x, y, z) => {
      const r = original[i],
        g = original[i + 1],
        b = original[i + 2];
      // Remove the leg wrap projected through the back of the mantle.
      if (z < -170 && y < -120 && y > -216 && x > -112 && x < -42) {
        const blend = smooth((35 - Math.abs(x + 77)) / 12) * smooth((48 - Math.abs(y + 168)) / 13);
        const v =
          69 +
          7 * Math.cos(x * 0.17 - y * 0.035) +
          2.2 * Math.sin(x * 5 + 0.2 * y) +
          2.4 * Math.cos(y * 4 + 0.3 * x);
        albedo.set(
          [r + (v - r) * blend, g + (0.268 * v - g) * blend, b + (0.351 * v - b) * blend],
          i,
        );
        return;
      }
      const u = across(x, z),
        f = forward(x, z);
      const left = u < 26;
      const dx = u - (left ? 3 : 49),
        dy = y - (left ? 421 : 427) - 0.142 * dx;
      if (f > 14 && f < 31 && Math.abs(dx) < 11 && Math.abs(dy) < 5.5) {
        // A low upper lid, dark lash line, warm sclera and amber irises.
        const arch = 1 - (dx / 10.6) ** 2,
          top = 2.3 * arch + (left ? -0.065 : 0.065) * dx,
          bottom = -2.55 * arch;
        if (dy > bottom - 0.6 && dy < top + 1.35) {
          const d = Math.hypot(dx, dy - 0.48);
          let shade =
            dy > top
              ? [48, 28, 21]
              : dy < bottom
                ? [111, 60, 44]
                : d < 1.78
                  ? [24, 13, 9]
                  : d < 3.12
                    ? [104, 65, 33]
                    : d < 3.84
                      ? [48, 27, 17]
                      : [156, 125, 98];
          if (Math.hypot(dx + 1.16, dy - 1.42) < 0.7) shade = [248, 229, 199];
          albedo.set(shade, i);
          return;
        }
      }
      if (isHair(x, y, z, r, g, b)) {
        hair.add(i);
      }
    },
  );
  // Extend the hair dye into the atlas gutters to avoid dark seams after downsampling.
  for (const i of hair) {
    for (let row = -2; row <= 2; row++)
      for (let col = -2; col <= 2; col++) {
        const k = i + 3 * (col + row * source.info.width),
          r = original[k],
          g = original[k + 1],
          b = original[k + 2];
        if (
          k < 0 ||
          k + 2 >= original.length ||
          Math.abs((k % (3 * source.info.width)) - (i % (3 * source.info.width))) > 6 ||
          r > 140 ||
          g < r * 0.46 ||
          b > r * 0.9
        )
          continue;
        const light = Math.max(0.31, Math.min(1.38, (r + g) / 110));
        albedo.set([100 * light, 65 * light, 43 * light], k);
      }
  }
}
// Ease the weapon arm behind the adjacent shield and bring the board ahead
// of the sword hand of the next reserve in the relaxed, mixed line.
function fitClip(clip) {
  fitAxeClip(clip);
  if (clip.name !== 'Idle') return;
  const pitch = (angle) => [
    [0, [1, 0, 0], angle],
    [1, [1, 0, 0], angle],
  ];
  clip.tracks['UpperArm.R'] = pitch(0.25);
  clip.tracks['LowerArm.R'] = pitch(-0.21);
  clip.tracks['Hand.R'] = pitch(-0.13);
  clip.tracks['UpperArm.L'] = pitch(-0.65);
  clip.tracks['LowerArm.L'] = pitch(-0.61);
  clip.tracks['Hand.L'] = pitch(1.19);
}

await importSculpt({
  sha256: 'bc03b1ba289e41d39de3e8cc47dae669e1e192b4d22d30586737e6c1cfebd42c',
  name: 'Red Axe',
  role: 'axe',
  faction: 'hill',
  equipment: { Axe: 'Hand.R' },
  output: 'red-axe.glb',
  world,
  leveled,
  pivots,
  segment,
  skinWeights: (_, node) => node.weights,
  partAt,
  measure,
  fitEquipment,
  fitClip,
  claspPoint: [-51, 226, 64],
  makeShield,
  paint,
  hairMask,
});
