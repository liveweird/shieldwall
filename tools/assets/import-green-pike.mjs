// Fitted to the owner-supplied green_pike.glb.
import { importSculpt, smooth } from './import-sculpt.mjs';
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
// In this sculpt both arms are already bent into the ready pose. Retarget the
// rotation tracks that would otherwise pull the spear across the fighter's chest.
function fitClip({ name, tracks }) {
  // The head in the source looks over his shoulder. Bring his gaze along the line of attack.
  tracks.Neck = [
    [0, [0.1, 1, 0], 0.54],
    [1, [0.1, 1, 0], 0.54],
  ];
  if (name === 'Bow' || name === 'Fall') return;
  const pitch = [1, 0, 0],
    yaw = [0, 1, 0];
  const hold = (axis, angle) => [
    [0, axis, angle],
    [1, axis, angle],
  ];
  const guard = name.startsWith('Guard') || name === 'Block';
  for (const key of Object.keys(tracks)) {
    if (key.includes('Arm.') || key.startsWith('Hand.')) delete tracks[key];
  }
  if (name === 'Idle') {
    for (const key of Object.keys(tracks))
      if (key.includes('Leg.') || key.startsWith('Foot.')) delete tracks[key];
  }
  // The sculpt already has a wide stance. Fit the knee bends to the shared
  // 58 mm guard crouch and keep each boot level over its own contact point.
  if (name === 'Guard') {
    tracks['UpperLeg.L'] = hold([-0.305, 0, -0.139], 0.335);
    tracks['LowerLeg.L'] = hold(pitch, 0.345);
    tracks['Foot.L'] = hold([-0.04, 0, 0.139], 0.145);
    tracks['UpperLeg.R'] = hold([0.04, 0, 0.205], 0.209);
    tracks['LowerLeg.R'] = hold(pitch, 0.245);
    tracks['Foot.R'] = hold([-0.285, 0, -0.205], 0.351);
  }
  if (name === 'GuardMarch') {
    for (const key of ['UpperLeg.L', 'UpperLeg.R', 'Foot.L', 'Foot.R'])
      tracks[key] = tracks[key].map(([time, axis]) => [time, pitch, axis[0]]);
  }
  if (guard) {
    tracks['UpperArm.L'] = hold(pitch, -0.21);
    tracks['LowerArm.L'] = hold(pitch, -0.16);
    tracks['Hand.L'] = hold([0.32, 1, 0], 0.54);
    tracks['UpperArm.R'] = hold(yaw, -0.08);
    tracks['Hand.R'] = hold(pitch, 0.17);
  }
  if (name === 'March' || name === 'GuardMarch') {
    tracks['UpperArm.R'] = [
      [0, pitch, 0.095],
      [0.5, pitch, -0.095],
      [1, pitch, 0.095],
    ];
    tracks['Hand.R'] = hold(pitch, 0.23);
  }
  if (name === 'Block')
    tracks['LowerArm.L'] = [
      [0, pitch, -0.16],
      [0.27, pitch, -0.51],
      [1, pitch, -0.16],
    ];
  if (name.includes('Thrust') || name.includes('Melee')) {
    tracks['UpperArm.R'] = [
      [0, pitch, 0],
      [0.35, pitch, 0.36],
      [0.65, pitch, -0.77],
      [1, pitch, 0],
    ];
    tracks['LowerArm.R'] = [
      [0, pitch, 0],
      [0.35, pitch, -0.31],
      [0.65, pitch, 0.67],
      [1, pitch, 0],
    ];
    tracks['Hand.R'] = [
      [0, pitch, guard ? 0.17 : 0],
      [0.35, pitch, 1.42],
      [0.65, pitch, 1.47],
      [1, pitch, guard ? 0.17 : 0],
    ];
  }
}

function hairMask(body, albedo, info) {
  // Select warm, low-red blond strands inside the head volume. Store only their
  // vertex indices so runtime variations don't require texture readbacks.

  const strands = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (y < 205 || y > 319 || x < -134 || x > 93) continue;
    // Skin highlights and the shoulder braid can be close to blond in the
    // source atlas. Protect the cheeks, eyes and collar from hair dye.
    const forward = 0.84 * (z + 30) + 0.54 * (x + 35);
    if ((forward > 27 && y > 262) || (forward > -15 && y < 218)) continue;
    const u = Math.floor(body.uvs[i * 2] * info.width),
      v = Math.floor(body.uvs[i * 2 + 1] * info.height);
    const offset = (v * info.width + u) * 3;
    const [r, g, b] = albedo.subarray(offset, offset + 3);
    if (r > g * 1.08 && r < g * 1.46 && b < g * 0.85 && g > 42) strands.push(i);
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
