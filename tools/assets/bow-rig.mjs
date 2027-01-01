import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import { smooth } from './import-sculpt.mjs';
import { bowTracks } from './bow-pose.mjs';
import { fitSwordClip } from './sword-rig.mjs';
import {
  box,
  ellipsoid,
  emptyPrimitive,
  makeFittedShield,
  tube,
  wedge,
} from './generate-warriors.mjs';

// Work in a grip frame. +Y follows the stave toward the upper tip and
// +X runs from the wrapped grip to the string, as it does on the stock rig.
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];

export function gripFrame([gx, gy, gz], stave, string) {
  const up = unit(stave);
  const side = unit(cross(string, up));
  const draw = cross(up, side);
  const local = (vector) =>
    [draw, up, side].map((axis) => axis.reduce((d, v, k) => d + v * vector[k], 0));

  const atGrip = ([x, y, z]) => local([gx - x, y - gy, z - gz]);
  return { local, atGrip };
}
export function segmentBow(indices, point, classify) {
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

  classify(mark);
  return vertices;
}
// Preserve the grip, straighten the out-of-plane drift in the limbs and
// lengthen each half independently. The lower limb is longer in the input.

export function fitBow({ parts, origins, nodeByJoint }, { scale, local, atGrip, tips, fletching }) {
  const grip = origins.get('Hand.L');
  const bow = parts.get('Bow'),
    body = parts.get('Body');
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
        const [tipU, tipW] = tips[v < 0 ? 0 : 1];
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
  const feather = quiver.points.findIndex(fletching);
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
function stowedBowGear(nodeByJoint, faction) {
  const board = makeFittedShield(faction);
  for (let i = 0; i < board.positions.length; i += 3) {
    board.positions[i] = (faction === 'hill' ? -0.14 : -0.19) - board.positions[i];
    board.positions[i + 1] += 1.07;
    board.positions[i + 2] = (faction === 'hill' ? -0.24 : -0.265) - board.positions[i + 2];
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

export function archerGear(nodeByJoint, origins, faction, swordGrip) {
  const shield = makeFittedShield(faction);
  const shieldGrip = origins.get('Hand.L');
  for (let i = 0; i < shield.positions.length; i++) shield.positions[i] += shieldGrip[i % 3];

  const sword = emptyPrimitive(2);
  sword.colors = [];
  const guard = (kit.sword.lengthMeters - kit.sword.headLengthMeters) / 2;
  const tip = guard + kit.sword.headLengthMeters;
  const pommel = tip - kit.sword.lengthMeters;
  const shoulder = tip - 0.12;
  const joint = 'Hand.R';
  const steel = [0.26, 0.285, 0.29];
  const leather = [0.095, 0.042, 0.022];
  function color(tint) {
    while (sword.colors.length < sword.positions.length) sword.colors.push(...tint);
  }
  box(sword, [0, (guard + shoulder) / 2, 0], [0.062, shoulder - guard, 0.026], joint);
  wedge(sword, [0, tip - 0.06, 0], [0.062, 0.12, 0.026], joint);
  tube(sword, [-0.099, guard, 0], [0.099, guard, 0], 0.017, joint, 10);
  ellipsoid(sword, [0, pommel + 0.02, 0], [0.043, 0.02, 0.034], joint, 12, 6);
  color(steel);
  tube(sword, [0, pommel + 0.02, 0], [0, guard, 0], 0.022, joint, 12);
  color(leather);

  // The draw-hand joint sits near the wrist. Fit the hilt across the curled
  // fingers of this sculpt and keep it rigid on the same hand for every clip.
  const [rear, front] = swordGrip;
  const center = rear.map((v, k) => (v + front[k]) / 2);
  const along = unit(front.map((v, k) => v - rear[k]));
  const depth = unit(cross([1, 0, 0], along));
  const across = cross(along, depth);
  const orient = ([x, y, z]) => along.map((v, k) => x * across[k] + y * v + z * depth[k]);
  for (let i = 0; i < sword.positions.length; i += 3) {
    const position = orient(sword.positions.slice(i, i + 3)).map((v, k) => v + center[k]);
    sword.positions.splice(i, 3, ...position);
    sword.normals.splice(i, 3, ...orient(sword.normals.slice(i, i + 3)));
  }

  return { ...stowedBowGear(nodeByJoint, faction), Shield: shield, Sword: sword };
}

export function fitBowClip(clip, origins, turn) {
  const { name, tracks } = clip;
  if (name === 'Bow') {
    clip.tracks = bowTracks(origins, origins.get('BowNock')[0] - origins.get('Hand.L')[0], {
      relaxWrist: true,
      carry: { twist: 0.04, grip: [-0.454, 0.915, 0.341], fingers: [0.36, 0.777, 0.099] },
      aim: { grip: [0.054, 1.525, 0.764], fingers: [0.132, 1.591, 0.176] },
    });
  }
  const swing = name === 'Melee' || name === 'GuardMelee';
  if (name === 'Guard' || swing) {
    // The stock weapon arm assumes a blade mounted along +Y. Match the
    // fitted sword arm while retaining the archer's shield and stance.
    const swordClip = { name, tracks: {} };
    fitSwordClip(swordClip, [0.045, 1, 0.2], turn);
    for (const joint of ['UpperArm.R', 'LowerArm.R', 'Hand.R'])
      tracks[joint] = swordClip.tracks[joint];
    // The bow sculpt holds its blade farther outward than the sword sculpt.
    // Turn the wrist at contact to bring the tip forward over the hand.
    if (swing)
      tracks['Hand.R'] = tracks['Hand.R'].map((key) =>
        key[0] === 0.65 ? [key[0], [0.776, 0.214, -0.594], 1.483] : key,
      );
  }
  if (name === 'Idle') {
    // Relax the elbow and carry the hilt by the hip, clear of the board.
    const hold = (axis, angle) => [
      [0, axis, angle],
      [1, axis, angle],
    ];
    tracks['UpperArm.R'] = hold([1, 0, 0], 0.23);
    tracks['LowerArm.R'] = hold([1, 0, 0], 0.09);
    tracks['Hand.R'] = hold([0, 1, 0], 0.75);
    for (const key of Object.keys(tracks))
      if (key.includes('Leg.') || key.startsWith('Foot.')) delete tracks[key];
  }
  if (name !== 'March' && name !== 'Idle') {
    clip.tracks.Neck = [
      [0, [0.045, 1, 0.2], turn],
      [1, [0.045, 1, 0.2], turn],
    ];
  }
}
