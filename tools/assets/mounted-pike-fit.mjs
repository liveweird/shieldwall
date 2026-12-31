import { importSeatedWarrior } from './seated-warrior.mjs';
import sharp from 'sharp';
export const spear = [0.415, 1.41, 0.431],
  reins = [-0.216, 1.005, 0.339];

async function prepare(gearAt, onRider, { pos, normal, tangent, faces, uv, image }) {
  // Rotate the long axis of the horse onto +Z before the shared importer
  // mirrors into the roster's right-handed spear grip.
  const c = 0.56 / Math.hypot(0.56, 0.83),
    s = 0.83 / Math.hypot(0.56, 0.83);
  for (const a of [pos, normal, tangent]) {
    for (let i = 0; i < a.length; i += a === tangent ? 4 : 3) {
      const x = a[i],
        z = a[i + 2];
      a[i] = c * x + s * z;
      a[i + 2] = -s * x + c * z;
    }
  }
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const group = [];
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i],
      b = faces[i + 1],
      d = faces[i + 2];
    const p = [0, 1, 2].map((j) => ((pos[a * 3 + j] + pos[b * 3 + j] + pos[d * 3 + j]) * 1000) / 3);
    const tex =
      3 *
      (Math.floor(uv[a * 2 + 1] * info.height) * info.width + Math.floor(uv[a * 2] * info.width));
    if (gearAt(p) || onRider(p, data[tex], data[tex + 1], data[tex + 2])) group.push(a, b, d);
  }
  return Uint32Array.from(group);
}

function fitClip({ name, tracks }) {
  for (const k of Object.keys(tracks)) delete tracks[k];
  const x = [1, 0, 0],
    y = [0, 1, 0];
  const at = (axis, values) => values.map(([t, a]) => [t, axis, a]);
  const bend = (axis, a, b) =>
    at(axis, [
      [0, a],
      [0.5, b],
      [1, a],
    ]);
  const ride = name.includes('March');
  tracks.Chest = bend(x, 0, ride ? 0.061 : 0.014);
  tracks.Head = bend(y, -0.04, ride ? 0.027 : -0.114);
  if (name === 'Hit') {
    tracks.Chest = at(
      [0.77, 0, -0.64],
      [
        [0, 0],
        [0.26, 0.152],
        [0.63, 0.045],
        [1, 0],
      ],
    );
    tracks.Head = at(x, [
      [0, 0],
      [0.33, -0.187],
      [1, 0],
    ]);
  }
  if (name === 'Fall')
    tracks.Spine = at(x, [
      [0, 0],
      [0.47, 0.37],
      [1, 0.12],
    ]);
  tracks['UpperArm.R'] = bend(x, 0, ride ? -0.05 : 0.009);
  tracks['Hand.R'] = bend(x, 0, ride ? 0.047 : 0.018);
  if (name.includes('Thrust') || name.includes('Melee')) {
    const strike = (axis, draw, impact) =>
      at(axis, [
        [0, 0],
        [0.32, draw],
        [0.64, impact],
        [0.77, 0.86 * impact],
        [1, 0],
      ]);
    tracks.Chest = strike(x, -0.045, 0.187);
    tracks.Head = strike(y, 0.14, 0.32);
    tracks['UpperArm.R'] = strike(x, 0.26, -0.77);
    tracks['LowerArm.R'] = strike(x, -0.15, 0.84);
    tracks['Hand.R'] = strike(x, 1.04, 1.258);
  }
  if (name === 'Block')
    tracks['Hand.L'] = at(y, [
      [0, 0],
      [0.27, 0.64],
      [1, 0],
    ]);
}

const pivots = {
  'Shoulder.R': [0.199, 1.49, 0.004],
  'Shoulder.L': [-0.198, 1.49, 0],
  'UpperArm.R': [0.254, 1.442, 0.035],
  'LowerArm.R': [0.257, 1.272, 0.16],
  'Hand.R': spear,
  'UpperArm.L': [-0.237, 1.458, 0.038],
  'LowerArm.L': [-0.314, 1.196, 0.043],
  'Hand.L': reins,
  Neck: [0, 1.569, 0.019],
  Head: [0, 1.657, 0.043],
  'UpperLeg.R': [0.125, 0.95, 0],
  'LowerLeg.R': [0.34, 0.69, 0.227],
  'Foot.R': [0.34, 0.306, 0.046],
  'UpperLeg.L': [-0.125, 0.95, 0],
  'LowerLeg.L': [-0.34, 0.69, 0.227],
  'Foot.L': [-0.34, 0.306, 0.046],
};

export async function importMountedPike({ gearAt, onRider, ...sculpt }) {
  await importSeatedWarrior({
    ...sculpt,
    role: 'spear',
    pivots,
    prepare: (source) => prepare(gearAt, onRider, source),
    partAt: (p) => gearAt(p) ?? 'Body',
    fitClip,
  });
}
