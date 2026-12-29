// Landmarks in thousandths of the supplied sculpt's unit, after leveling the boots.
import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import { importSculpt, smooth } from './import-sculpt.mjs';
import { paintSword, strands } from './sword-materials.mjs';
const c = Math.cos(0.201),
  s = Math.sin(0.201);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const scale = 1.94 / 953;
const world = ([x, y, z]) => [(-14 - x) * scale, (y + 434) * scale, (z + 87) * scale];
const pivots = {
  'UpperArm.R': [-165, 220, -80],
  'LowerArm.R': [-207, 74, -59],
  'Hand.R': [-232, -64, -27],
  'UpperArm.L': [145, 209, -82],
  'LowerArm.L': [203, 60, -78],
  'Hand.L': [140, -10, 2],
  Head: [-15, 389, -56],
  Neck: [-15, 294, -75],
  'UpperLeg.R': [-99, -48, -91],
  'LowerLeg.R': [-130, -240, -105],
  'Foot.R': [-160, -386, -121],
  'UpperLeg.L': [73, -48, -82],
  'LowerLeg.L': [105, -240, -83],
  'Foot.L': [132, -386, -97],
};
// Work along the sword's fuller and in the tilted plane of the shield.
const axis = [306, -253, 399].map((n) => n / Math.hypot(306, 253, 399));
const along = ([x, y, z]) => (x + 291) * axis[0] + (y + 25) * axis[1] + (z + 90) * axis[2];
function partAt([x, y, z]) {
  const d = along([x, y, z]);
  const r = Math.hypot(x + 291 - d * axis[0], y + 25 - d * axis[1], z + 90 - d * axis[2]);
  if ((d < 49 && r < 28 && x < -249) || (d > 124 && r < (d < 157 ? 47 : 32))) return 'Sword';
  if (0.61 * x + 0.792 * z - 0.092 * y > 107 && Math.hypot(0.792 * x - 0.61 * z - 111, y + 7) < 198)
    return 'Shield';
  return 'Body';
}
function fitEquipment(name, p, xyz, lo, hi) {
  if (name === 'Sword') {
    const d = along(xyz);
    // Preserve both cuts beside the fist. Scale the steel beyond the crossguard.
    const delta =
      d < 49
        ? (49 - d) * (1 - 0.04 / ((49 - lo) * scale))
        : Math.max(0, d - 128) *
          ((kit.sword.lengthMeters - 0.04 - (128 - 49) * scale) / ((hi - 128) * scale) - 1);
    for (let k = 0; k < 3; k++) p[k] += (k === 0 ? -1 : 1) * axis[k] * scale * delta;
  } else {
    const center = world([166, -7, 36]);
    const factor = kit.roundShield.diameterMeters / (scale * (hi - lo));
    for (let k = 0; k < 3; k++) p[k] = center[k] + (p[k] - center[k]) * factor;
  }
}
// The hanging corner of the cloak runs behind the sword arm and both calves.
function mantle(x, y, z) {
  if (y < -350) return false;
  if (y < -193) {
    const t = Math.max(0, Math.min(1, (-y - 215) / 122));
    const dx = x < 0 ? x + 120 + t * 39 : x - 102 - t * 21;
    const dz = z + (x < 0 ? 98 : 89) + t * 18;
    const leg = Math.hypot(dx, dz) < 82 - 14 * t;
    return !leg && (z < -110 || x < -219);
  }
  return (
    z < -143 ||
    (x < -153 && z < -109) ||
    (x < -193 && z < -74) ||
    (x > 136 && z < -112) ||
    (y > 55 && z < -121)
  );
}
// Flood along the welded surface below the cuff to distinguish the hand
// and pommel from the adjacent folds of wool, including across UV islands.
function segment(indices, point) {
  const nodes = new Map(),
    vertices = new Map();
  for (const i of indices) {
    if (vertices.has(i)) continue;
    const xyz = point(i),
      key = xyz.join();
    if (!nodes.has(key)) nodes.set(key, { xyz, neighbors: new Set() });
    vertices.set(i, nodes.get(key));
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices.get(indices[i]),
      b = vertices.get(indices[i + 1]),
      c = vertices.get(indices[i + 2]);
    const part = partAt(a.xyz.map((v, k) => (v + b.xyz[k] + c.xyz[k]) / 3));
    for (const [first, second] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      first.neighbors.add(second);
      second.neighbors.add(first);
      if (part !== 'Body') first.part = part;
    }
  }
  const queue = [...nodes.values()].filter(
    ({ xyz: [x, y, z] }) => x < -215 && y < -50 && y > -83 && z > -45 && z < 0,
  );
  while (queue.length) {
    const node = queue.pop();
    if (node.grip || node.xyz[1] >= 10) continue;
    node.grip = true;
    queue.push(...node.neighbors);
  }
  for (const node of nodes.values()) {
    node.weights = node.part
      ? { [node.part === 'Sword' ? 'Hand.R' : 'Hand.L']: 1 }
      : weightsAt(node.xyz, node.grip);
  }
  // The cloak is welded to both calves and one shoulder. Diffuse the
  // influences across the cloth while preserving boot soles and rigid cuts.
  const cloth = [...nodes.values()].filter(
    ({ xyz: [, y], part, grip }) => !part && (!grip || y > -25) && y > -382 && y < 359,
  );
  for (let pass = 0; pass < 18; pass++) {
    const next = cloth.map(({ weights, neighbors }) => {
      const result = { ...weights };
      for (const n of neighbors)
        for (const [joint, w] of Object.entries(n.weights))
          if (w > 0.001) result[joint] = (result[joint] ?? 0) + w / neighbors.size;
      for (const joint of Object.keys(result)) result[joint] *= 0.5;
      return result;
    });
    cloth.forEach((v, i) => {
      v.weights = next[i];
    });
  }
  return vertices;
}
function weightsAt([x, y, z], grip) {
  if (grip) {
    const hand = smooth((10 - y) / 41);
    return { 'Hand.R': hand, 'LowerArm.R': 1 - hand };
  }
  if (y < -118) {
    // The back of both calves is welded into the train. Taper each leg's
    // influence across the shared cloth instead of pinning those vertices.
    const train = smooth((-z - 129) / 51) * smooth((y + 378) / 50);
    const leg =
      smooth((-y - 132) / 94) *
      (1 -
        train *
          (1 - 0.42 * smooth((Math.abs(x + 14) - 45) / 73) * smooth((240 - Math.abs(x)) / 80)));
    const side = x < -10 ? '.R' : '.L',
      calf = smooth((-y - 197) / 80),
      foot = smooth((-y - 342) / 52);
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - calf),
      ['LowerLeg' + side]: leg * calf * (1 - foot),
      ['Foot' + side]: leg * foot,
    };
  }
  if (y > 268) {
    const head = smooth((y - 286) / 49) * smooth((177 - Math.abs(x + 15)) / 52);
    return { Head: head, Chest: 1 - head };
  }
  const right = x < -14,
    side = right ? '.R' : '.L';
  const arm = right
    ? smooth((-x - 144) / 31) *
      smooth((z + 136) / 32) *
      smooth((x + 287) / 34) *
      smooth((218 - y) / 118) *
      smooth((y + 13) / 23)
    : Math.max(
        smooth((x - 137) / 45) * smooth((z + 121) / 48) * smooth((215 - y) / 119),
        smooth((0.61 * x + 0.792 * z - 60) / 41) *
          smooth((x - 89) / 45) *
          smooth((y + 85) / 40) *
          smooth((105 - y) / 50),
      );
  const wrist = right
    ? smooth((5 - y) / 48)
    : Math.max(smooth((38 - y) / 45), smooth((z + 60) / 52));
  const elbow = smooth((127 - y) / 99),
    chest = smooth((y + 35) / 181),
    hip = smooth((30 - y) / 92);
  return {
    Hips: (1 - arm) * hip,
    Spine: (1 - arm) * (1 - hip) * (1 - chest),
    Chest: (1 - arm) * (1 - hip) * chest,
    ['UpperArm' + side]: arm * (1 - elbow),
    ['LowerArm' + side]: arm * elbow * (1 - wrist),
    ['Hand' + side]: arm * elbow * wrist,
  };
}
function hairMask(body) {
  const indices = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (strands(x, y, z)) indices.push(i);
  }
  return indices;
}
function fitClip({ name, tracks }) {
  const pitch = [1, 0, 0],
    yaw = [0, 1, 0],
    hold = (a, b) => [
      [0, a, b],
      [1, a, b],
    ];
  tracks.Neck = hold([-0.24, 1, 0.18], 0.52);
  if (name === 'Fall' || name === 'Bow') return;
  for (const key of Object.keys(tracks))
    if (
      key.includes('Arm.') ||
      key.startsWith('Hand.') ||
      (name === 'Idle' && (key.includes('Leg.') || key.startsWith('Foot.')))
    )
      delete tracks[key];
  const guard = name.startsWith('Guard') || name === 'Block';
  if (name === 'Guard') {
    for (const [side, sign] of [
      ['.L', 1],
      ['.R', -1],
    ]) {
      tracks['UpperLeg' + side] = hold([-0.34, 0, -0.2 * sign], 0.395);
      tracks['LowerLeg' + side] = hold(pitch, 0.4);
      tracks['Foot' + side] = hold([-0.06, 0, 0.2 * sign], 0.209);
    }
  }
  if (name === 'GuardMarch')
    for (const key of ['UpperLeg.L', 'UpperLeg.R', 'Foot.L', 'Foot.R'])
      tracks[key] = tracks[key].map(([time, a]) => [time, pitch, a[0]]);
  const lift = guard ? -0.28 : -0.07,
    elbow = guard ? -0.55 : -0.09;
  tracks['UpperArm.L'] = hold(pitch, guard ? -0.18 : -0.045);
  tracks['LowerArm.L'] = hold(pitch, guard ? -0.21 : -0.05);
  tracks['Hand.L'] = hold([0.85, 1, 0], guard ? 0.52 : 0.08);
  if (name === 'Block')
    tracks['UpperArm.L'] = [
      [0, pitch, -0.18],
      [0.27, pitch, -0.43],
      [1, pitch, -0.18],
    ];
  tracks['UpperArm.R'] = hold(pitch, lift);
  tracks['LowerArm.R'] = hold(pitch, elbow);
  tracks['Hand.R'] = hold(yaw, guard ? 0.5 : 0.03);
  if (name === 'March' || name === 'GuardMarch')
    tracks['UpperArm.R'] = [
      [0, pitch, lift + 0.16],
      [0.5, pitch, lift - 0.16],
      [1, pitch, lift + 0.16],
    ];
  if (name.includes('Melee') || name.includes('Thrust')) {
    const swing = (start, windup, strike) => [
      [0, pitch, start],
      [0.32, pitch, windup],
      [0.65, pitch, strike],
      [1, pitch, start],
    ];
    tracks['UpperArm.R'] = swing(lift, -0.87, -1.23);
    tracks['LowerArm.R'] = swing(elbow, -1.24, -0.19);
    tracks['Hand.R'] = [
      [0, yaw, guard ? 0.5 : 0.03],
      [0.32, yaw, 0.69],
      [0.65, [0.91, 0.73, -0.35], 1.22],
      [1, yaw, guard ? 0.5 : 0.03],
    ];
  }
}
await importSculpt({
  sha256: '19d5349c4f1b06781fa08b3e50a0da0cb506686e87207405ceedbc2006e6e8b5',
  name: 'Green Sword',
  role: 'sword',
  output: 'green-sword.glb',
  equipment: { Sword: 'Hand.R', Shield: 'Hand.L' },
  world,
  leveled,
  pivots,
  segment,
  partAt,
  skinWeights: (_, region) => region.weights,
  measure: (xyz, name) => (name === 'Sword' ? along(xyz) : xyz[1]),
  fitEquipment,
  fitClip,
  claspPoint: [-70, 216, 39],
  hairMask,
  paint: (args) => paintSword(args, partAt, along, mantle),
});
