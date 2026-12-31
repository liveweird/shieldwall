import { importSculpt, smooth } from './import-sculpt.mjs';
import { handlerRig } from './axe-handler-rig.mjs';
import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import { cross, unit } from './tack-geometry.mjs';
import { fitGrip, gripTexture } from './green-axe-grip.mjs';
import { paintSurface } from './paint-surface.mjs';

const ramp = (x, a, b) => smooth((x - a) / (b - a));
const scale = 1.94 / 837;
const pivots = {
  'Shoulder.R': [-105, 220, 4],
  'UpperArm.R': [-144, 185, 10],
  'LowerArm.R': [-163, 62, 20],
  'Hand.R': [-183, -64, 30],
  'Shoulder.L': [106, 217, 0],
  'UpperArm.L': [143, 180, -6],
  'LowerArm.L': [158, 78, 25],
  'Hand.L': [193, 78, 164],
  Neck: [-19, 267, 3],
  Head: [-17, 326, 7],
  'UpperLeg.R': [-70, -29, 0],
  'LowerLeg.R': [-97, -223, -21],
  'Foot.R': [-122, -367, -18],
  'UpperLeg.L': [73, -29, -6],
  'LowerLeg.L': [101, -219, -28],
  'Foot.L': [127, -367, -29],
};
const axis = [81, -61, 98].map((v) => v / Math.hypot(81, 61, 98));
const measure = (xyz) => xyz.reduce((d, v, k) => d + (v - pivots['Hand.R'][k]) * axis[k], 0);

// Level the oblique pair in the handler's frame. Only the warrior is
// retained. The animal, harness, flasks and working lead move separately.
function prepare(source) {
  const { pos, normal, tangent } = source;
  const c = Math.cos(0.125),
    s = Math.sin(0.125),
    a = Math.cos(0.31),
    b = Math.sin(0.31);
  function rotate(x, y, z) {
    const depth = b * x + a * z;
    return [a * x - b * z, c * y - s * depth, s * y + c * depth];
  }
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 4) {
    pos.set(rotate(2 * (pos[i] + 0.34), 2 * (pos[i + 1] + 0.11), 2 * (pos[i + 2] + 0.048)), i);
    normal.set(rotate(normal[i], normal[i + 1], normal[i + 2]), i);
    tangent.set(rotate(tangent[j], tangent[j + 1], tangent[j + 2]), j);
  }
  return rig.prepare(source);
}
function cutLead([x, y, z]) {
  // Both ends of the static lead, a finger-like spur, the duplicate
  // haft behind the fist and a tapering sliver behind the belt.
  return (
    x > 244 ||
    (x > 149 && z > 215) ||
    (x > 193 && y > -125 && y < 96 && z < 82 && (x > 211 || y < 46 || z < 7)) ||
    (x < -157 && y > -99 && y < 0 && z < -12) ||
    (x < -105 && z < -94 && y < 0 && y > -109)
  );
}
function partAt([x, y, z]) {
  if (
    x < -79 &&
    y < -80 &&
    y > -260 &&
    ((z > 76 && y < -110) || (z > 62 && x < -118 && y < -81 && y > -121) || (z > 91 && y < -96))
  )
    return 'Axe';
  return 'Body';
}
function world([x, y, z]) {
  // Tuck the projecting thumb and the ends of the severed strap back
  // into the curled fingers. Keep the knuckles clear of the lead socket.
  if (x > 145 && z > 118 && y > 20 && y < 145) {
    const tip = [x - 193, y - 76, z - 156];
    const radius = Math.hypot(tip[0] / 25, tip[1] / 31, tip[2] / 22);
    if (radius > 1) {
      const shrink = ramp(z, 118, 153) * (1 - 1 / radius);
      x -= tip[0] * shrink;
      y -= tip[1] * shrink;
      z -= tip[2] * shrink;
    }
  }
  // Bring the lumpy back of the cuff in line with its leather bindings.
  if (x > 168 && z > 26 && z < 153 && y > 24 && y < 124) {
    const limit = 194 + 0.21 * z;
    x -= Math.max(0, x - limit) * ramp(z, 26, 64) * ramp(z, 153, 113);
  }
  const boot = ramp(y, -287, -360);
  const lateral = x > 0 ? 127 : -122;
  const angle = (x > 0 ? -0.55 : 0.14) * boot;
  const a = x - lateral,
    b = z + 23;
  const bottom = x > 0 ? -416 - 0.057 * z : -410 - 0.041 * z;
  const Y = Math.max(0, y + 419 - (bottom + 419) * ramp(y, -365, -406));
  return [
    (lateral + Math.cos(angle) * a + Math.sin(angle) * b + (x > 0 ? -9 : 9) * boot) * scale,
    Y * scale,
    (-23 + Math.cos(angle) * b - Math.sin(angle) * a) * scale,
  ];
}

const rig = handlerRig({
  faction: 'reed',
  pitch: 0,
  shift: 0,
  depth: 0,
  scale,
  cutLead,
  leadSample: [185, 74, 189],
  bracerSample: [185, 102, 90],
  sleeveSeed: (side) => (side === '.R' ? [-185, -21, 56] : [171, 72, 98]),
  armRegion: (side, x, y, z) => side === '.R' && y > -119 && x < -124 && z > -40,
  neck: [[1, 0, 0], 0.09],
  measure,
  axis,
});
function skinWeights([x, y, z], region) {
  if (x > 105 && y > 5 && y < 215) {
    // The left elbow is already bent at a right angle. Blend along the
    // bracer towards the raised hand, rather than down towards the belt.
    const arm = ramp(x, 108, 147) * ramp(y, 215, 112) * ramp(z, -54, 2) * ramp(y, 9, 48);
    const wrist = ramp(z, 91, 142),
      elbow = ramp(z, 1, 69);
    const chest = ramp(y, -46, 118);
    return {
      Spine: (1 - arm) * (1 - chest),
      Chest: (1 - arm) * chest,
      'UpperArm.L': arm * (1 - elbow),
      'LowerArm.L': arm * elbow * (1 - wrist),
      'Hand.L': arm * elbow * wrist,
    };
  }
  if (x < -126 && y < -20 && region.arm) {
    const hand = ramp(y, -14, -47);
    return { 'Hand.R': hand, 'LowerArm.R': 1 - hand };
  }
  return region.weights;
}
// The generated prop forks behind the fist. Continue the intact front
// half through the palm with one tapered ash handle, using its own grain.
function finish(context) {
  rig.finish(context);
  fitGrip(context, scale);
  const axe = context.parts.get('Axe');
  const grip = context.origins.get('Hand.R');
  const end = Math.max(...axe.points.map(measure)) * scale - kit.axe.lengthMeters;
  const u = unit(cross(axis, [0, 1, 0])),
    v = cross(axis, u);
  const grain = axe.points
    .map((p, i) => ({ i, d: measure(p) }))
    .filter(({ d }) => d > 70 && d < 94);
  const sample = grain[Math.floor(grain.length / 2)].i;
  const ring = 12;
  let previous;
  for (const [d, radius] of [
    [end, 0.029],
    [end + 0.012, 0.038],
    [end + 0.042, 0.037],
    [end + 0.053, 0.033],
    [-0.045, 0.031],
    [0.035, 0.03],
    [0.132, 0.033],
    [0.184, 0.031],
  ]) {
    const start = axe.positions.length / 3;
    for (let j = 0; j < ring; j++) {
      const t = (j * Math.PI * 2) / ring;
      const radial = u.map((n, k) => n * Math.cos(t) + v[k] * Math.sin(t));
      axe.positions.push(...grip.map((p, k) => p + d * axis[k] + radius * radial[k]));
      axe.tangents.push(...axis, 1);
      axe.normals.push(...radial);
      axe.uvs.push(axe.uvs[2 * sample] + 0.0005 * Math.cos(t), axe.uvs[2 * sample + 1] + 0.002 * d);
      axe.weights.push(1, 0, 0, 0);
      axe.joints.push(context.nodeByJoint.get('Hand.R'), 0, 0, 0);
      const next = (j + 1) % ring;
      if (previous !== undefined)
        axe.indices.push(
          previous + j,
          previous + next,
          start + j,
          start + j,
          previous + next,
          start + next,
        );
      else if (j > 0 && j < ring - 1) axe.indices.push(start, start + j + 1, start + j);
    }
    previous = start;
  }
}
function fitClip(clip) {
  rig.fitClip(clip);
  if (['Idle', 'March'].includes(clip.name))
    for (const key of ['UpperArm.L', 'LowerArm.L', 'Hand.L']) delete clip.tracks[key];
}
function paint(source) {
  const data = source.albedo;
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = data.subarray(i, i + 3);
    if (g > r * 1.17 && b > r * 1.09)
      data.set(
        [r * 0.93 + 20, g * 1.06 + 7, b * 1.05 + 9].map((v) => Math.min(255, v)),
        i,
      );
    else if (r > g * 1.15 && g > b * 1.08)
      data.set(
        [1.08 * r + 4, 1.1 * g + 6, 1.14 * b + 5].map((v) => Math.min(255, v)),
        i,
      );
  }
  paintSurface(
    source,
    (x, y, z) => (x > 142 && z > 42 && y > 28 && y < 135) || (x < -40 && y > 126 && y < 234),
    (i, x, y, z) => {
      const [r, g, b] = data.subarray(i, i + 3);
      if (x < 0) {
        if (r < 27 && g < 23 && b < 22) data.set([50 + r, 36 + g, 29 + b], i);
      } else if (z < 136 && x > 194) {
        const wind = Math.cos((z - 0.2 * y) * 0.49);
        const shade = Math.min(20, Math.max(-20, (r - 107) * 0.37)) + wind * 9;
        data.set([104 + shade, 63 + shade * 0.84, 35 + shade * 0.66], i);
      } else if (z > 136) {
        const knuckle = Math.sin((y + 0.27 * (x - 193)) * 0.407);
        const crease = knuckle < -0.78 ? (knuckle + 0.78) * 140 : 0;
        const shade = Math.min(36, Math.max(-27, (r - 144) * 0.44)) + crease;
        data.set([189 + shade, 117 + shade * 0.85, 76 + shade * 0.7], i);
      }
    },
  );
  // Restore the gold beard binding, darkened on its reverse in the bake.
  paintSurface(
    source,
    (x, y, z) => y > 201 && y < 270 && x > 0 && x < 42 && z > 82,
    (i, x, y, z) => {
      if (z < 94 && y < 238) return;
      const shade = (data[i] - 90) * 0.46 + 10 * Math.sin(x * 1.12 + y * 0.3);
      data.set([170 + shade, 114 + shade * 0.84, 48 + shade * 0.5], i);
    },
  );
  paintSurface(
    source,
    (x, y, z) => y > 327 && y < 381 && x > -20 && x < 50 && z > 19,
    (i, x, y, z) => {
      const [cx, cy, cz] = x < 18 ? [-2, 355, 57] : [33, 363, 37];
      const u = (0.84 * (x - cx) - 0.54 * (z - cz)) / 9.4,
        v = (y - cy - u * 1.5) / 3.45;
      const d = u * u + v * v + 0.6 * Math.abs(u * v);
      if (d > 1.45 || Math.abs(z - cz) > 9) return;
      const iris = 9.4 * (u - 0.1) ** 2 + v * v * 0.81;
      let color = d > 0.81 ? [54, 28, 21] : [175, 139, 112];
      if (iris < 1.17)
        color =
          iris > 0.78 ? [61, 35, 22] : iris < 0.27 ? [21, 14, 9] : [111 - 25 * v, 69 - 16 * v, 33];
      if ((u + 0.05) ** 2 + 0.12 * (v - 0.24) ** 2 < 0.007) color = [249, 226, 189];
      const alpha = ramp(d, 1.45, 0.75);
      for (let k = 0; k < 3; k++) data[i + k] += alpha * (color[k] - data[i + k]);
    },
  );
}
await importSculpt({
  ...rig,
  prepare,
  skinWeights,
  fitClip,
  finish,
  fitEquipment: undefined,
  packTexture: gripTexture,
  sha256: '01ffe97e3c1bb3d3e9d481ceb837b55f5465206e0f7633be8cc6c449fae6e699',
  name: 'Green Axe Dromedary',
  output: 'green-axe-dromedary.glb',
  world,
  pivots,
  partAt,
  claspPoint: [-21, 190, 85],
  paint,
});
