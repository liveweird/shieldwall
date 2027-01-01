// Fitted in thousandths of the owner-supplied green_bow.glb's source unit.
import { importSculpt, smooth } from './import-sculpt.mjs';
import { archerGear, fitBow, fitBowClip, gripFrame, segmentBow } from './bow-rig.mjs';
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

const frame = gripFrame(pivots['Hand.L'], [-0.41, 0.89, 0.2], [0.845, 0.46, 0.27]);
const swordGrip = [
  [-195, -97, -90],
  [-214, -111, -24],
].map(world);
// The grip and sleeves are welded to the sculpt. Follow the arm surfaces
// below the armpits without capturing the adjacent pouch, belt or thighs.

function segment(indices, point) {
  const vertices = segmentBow(indices, point, (mark) => {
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
        const [u, v, w] = frame.atGrip(xyz);
        return u > 95 && u < 125 && w > 4 && w < 29 && v > -313 && v < 259;
      },
    );
  });
  return new Map([...vertices].map(([i, node]) => [i, node.region]));
}
function partAt(xyz, region) {
  const [x, y, z] = xyz;
  if (region === 'arrows') return 'Quiver';
  if (region === 'cord') return null;
  if (region === 'left' || (y > 83 && z > 52)) {
    const [u, v, w] = frame.atGrip(xyz);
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

function finish(rig) {
  const body = rig.parts.get('Body');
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

  fitBow(rig, {
    scale,
    ...frame,
    tips: [
      [95, 22],
      [97, 31],
    ],
    fletching: ([x, y, z]) => y > 350 && x < -190 && z > -125,
  });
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
  fitClip: (clip, origins) => fitBowClip(clip, origins, 0.78),
  claspPoint: [-32, 213, 6],
  finish,
  extraGear: (joints, origins) => archerGear(joints, origins, 'reed', swordGrip),
  paint,
  hairMask,
});
