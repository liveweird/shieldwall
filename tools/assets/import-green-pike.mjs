// Fitted to the owner-supplied green_pike.glb.
import { importSculpt, smooth } from './import-sculpt.mjs';
import { fitPikeClip as fitClip } from './pike-pose.mjs';
import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };

// Level the soles and shaft, then mirror into the right-handed spear grip of the roster.
// Work in thousandths of the source unit until after the cuts so the landmarks are readable.
const scale = 1.94 / 836;
const c = Math.cos(0.166),
  s = Math.sin(0.166);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];

function world([x, y, z]) {
  return [(-x - 30) * scale, (y + 425) * scale, (z + 30) * scale];
}
const pivots = {
  'UpperArm.R': [-160, 147, -26],
  'LowerArm.R': [-211, 55, 14],
  'Hand.R': [-182, 77, 128],
  'UpperArm.L': [87, 148, -21],
  'LowerArm.L': [142, 44, 4],
  'Hand.L': [101, -23, 67],
  Head: [-35, 280, -27],
  Neck: [-35, 234, -33],
  'UpperLeg.R': [-103, -50, -44],
  'LowerLeg.R': [-133, -239, -44],
  'Foot.R': [-140, -374, -64],
  'UpperLeg.L': [46, -50, 0],
  'LowerLeg.L': [81, -239, 18],
  'Foot.L': [102, -374, 13],
};

function skinWeights([x, y, z]) {
  // Blend across the tunic hem and knee, keeping the trailing cloak off the leg bones.
  if (y < -110) {
    const side = x < -25 ? '.R' : '.L';
    const calf = smooth((-y - 204) / 67),
      foot = smooth((-y - 340) / 49);
    // Below the cloak hem the whole calf and heel belong to the moving leg,
    // including the back of the trailing boot which shares the cloak's depth.
    const clearOfCloak = Math.max(smooth((-y - 278) / 45), smooth((z + (x < -25 ? 132 : 82)) / 32));
    const leg = smooth((-y - 126) / 103) * clearOfCloak;
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - calf),
      ['LowerLeg' + side]: leg * calf * (1 - foot),
      ['Foot' + side]: leg * foot,
    };
  }
  if (y > 202 && x > -151) {
    const head = smooth((y - 202) / 55);
    return { Head: head, Chest: 1 - head };
  }
  // Keep the entire fist on the grip. Ease the shield wrist into the forearm.
  if (x < -143 && z > 100 && y > 25 && y < 124) return { 'Hand.R': 1 };
  const right = x < -30;
  const side = right ? '.R' : '.L';
  const arm =
    smooth((Math.abs(x + 30) - 89) / 52) *
    smooth((z + 92) / 60) *
    smooth((y + 96) / 93) *
    smooth((217 - y) / 82);
  const hand = right ? smooth((z - 52) / 48) : smooth((z - 33) / 55);
  const elbow = smooth((130 - y) / 80);
  const chest = smooth((y + 45) / 171);
  const shield = smooth((0.613 * x + 0.79 * z - 76) / 30) * smooth((x + 8) / 38);
  if (shield === 1) return { 'Hand.L': 1 };
  const weights = {
    [y < -32 ? 'Hips' : 'Spine']: (1 - arm) * (1 - chest),
    Chest: (1 - arm) * chest,
    ['UpperArm' + side]: arm * (1 - elbow) * (1 - hand),
    ['LowerArm' + side]: arm * elbow * (1 - hand),
    ['Hand' + side]: arm * hand,
  };
  for (const key of Object.keys(weights)) weights[key] *= 1 - shield;
  weights['Hand.L'] = (weights['Hand.L'] ?? 0) + shield;
  return weights;
}
const shaftX = (y) => -181 - 0.01 * y;
const shaftZ = (y) => 129 - 0.012 * y;
function partAt([x, y, z]) {
  // The source is watertight across the palm, wrist and shield boss.
  if ((y > 111 || y < 36) && Math.hypot(x - shaftX(y), z - shaftZ(y)) < (y > 209 ? 37 : 16))
    return 'Spear';
  const radius = Math.hypot(0.79 * x - 0.613 * z - 49, y + 24);
  if (radius < 196 && 0.613 * x + 0.79 * z > 113) return 'Shield';
  return 'Body';
}

function fitEquipment(name, p, [x, y, z], lo, hi) {
  if (name === 'Spear') {
    // Keep the butt just clear of the ground, with the original hand wrapped around it.
    p[0] = (-shaftX(77) - 30 - (x - shaftX(y))) * scale;
    p[2] = (shaftZ(77) + 30 + z - shaftZ(y)) * scale;
    const base = 0.055,
      head = kit.spear.headLengthMeters;
    p[1] =
      base +
      (y > 255
        ? kit.spear.lengthMeters - (head * (hi - y)) / (hi - 255)
        : y > 77
          ? 1.19 + ((kit.spear.lengthMeters - head - 1.19) * (y - 111)) / 144
          : (1.014 * (y - lo)) / (36 - lo));
  }
  if (name === 'Shield') {
    const factor = kit.roundShield.diameterMeters / (scale * (hi - lo));
    const center = world([122, (lo + hi) / 2, 80]);
    for (let j = 0; j < 3; j++) p[j] = center[j] + (p[j] - center[j]) * factor;
  }
}

// The upper beard edge, traced in the sculpt's head frame from its
// left sideburn over the moustache to the right sideburn.
const beardOutline = [
  [-46, 331],
  [-41, 281],
  [-31, 275],
  [-24, 279],
  [-9, 292],
  [12, 299],
  [20, 297],
  [28, 291],
  [38, 282],
  [43, 278],
  [48, 302],
  [52, 331],
];

function beardTopAt(side) {
  const edge = beardOutline.findIndex(([right]) => right > side);
  if (edge < 1) return Infinity;
  const [left, leftHeight] = beardOutline[edge - 1];
  const [right, rightHeight] = beardOutline[edge];
  return leftHeight + ((side - left) / (right - left)) * (rightHeight - leftHeight);
}

function hairMask(body, albedo, { width, height }) {
  const strands = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (y < 235 || y > 331 || x < -134 || x > 93) continue;
    const forward = 0.54 * (x + 35) + 0.84 * (z + 30);
    const side = 0.84 * (x + 35) - 0.54 * (z + 30);

    // The projected cheek boundary protects face highlights even where
    // they have a similar color to the moustache. The depth test avoids
    // cutting the hair behind the ears with the front outline.
    if (forward > 27 && y > beardTopAt(side)) continue;
    // Leave the golden collar cord below the hairline at its source color.
    if (y < 245 && forward < 50) continue;

    // The matte ochre strands have less red than the exposed skin. Keep
    // the lips out even where the texture blends into the moustache.
    if (forward > 41 && Math.hypot((side - 10) / 13, (y - 278) / 4) < 1) continue;
    const u = Math.min(width - 1, Math.floor(body.uvs[i * 2] * width));
    const v = Math.min(height - 1, Math.floor(body.uvs[i * 2 + 1] * height));
    const offset = (v * width + u) * 3;
    const [r, g, b] = albedo.subarray(offset, offset + 3);
    if (r > g * 1.08 && r < g * 1.47 && b < g * 0.85 && g > 42) strands.push(i);
  }

  return strands;
}
await importSculpt({
  sha256: '47955efffb9029f6f2608415acaaf4f2da076f6138293058d63d74846c15a96a',
  name: 'Green Pike',
  role: 'spear',
  output: 'green-pike.glb',
  world,
  leveled,
  pivots,
  skinWeights,
  partAt,
  fitEquipment,
  fitClip,
  claspPoint: [-57, 169, 66],
  hairMask,
});
