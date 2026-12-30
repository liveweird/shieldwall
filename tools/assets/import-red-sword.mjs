// Landmarks in thousandths of the supplied sculpt's unit, after levelling the soles.
import { importSculpt, smooth } from './import-sculpt.mjs';
import { swordRig, fitSwordClip } from './sword-rig.mjs';
import { paintRedSword, hairMask, shapeBrow } from './red-sword-materials.mjs';

const c = Math.cos(0.185),
  s = Math.sin(0.185);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const scale = 1.94 / 943;
const world = ([x, y, z]) => [(-4 - x) * scale, (y + 438) * scale, (z + 105) * scale];
const pivots = {
  'UpperArm.R': [-160, 210, -85],
  'LowerArm.R': [-202, 77, -47],
  'Hand.R': [-230, -53, -13],
  'UpperArm.L': [145, 209, -82],
  'LowerArm.L': [193, 66, -79],
  'Hand.L': [144, -3, -9],
  Head: [-10, 383, -62],
  Neck: [-10, 299, -75],
  'UpperLeg.R': [-79, -43, -102],
  'LowerLeg.R': [-121, -238, -114],
  'Foot.R': [-151, -389, -129],
  'UpperLeg.L': [75, -43, -103],
  'LowerLeg.L': [109, -238, -111],
  'Foot.L': [141, -389, -130],
};
const axis = [314, -239, 388].map((n) => n / Math.hypot(314, 239, 388));
const along = ([x, y, z]) => (x + 286) * axis[0] + (y + 12) * axis[1] + (z + 85) * axis[2];
function partAt([x, y, z]) {
  const d = along([x, y, z]);
  const r = Math.hypot(x + 286 - d * axis[0], y + 12 - d * axis[1], z + 85 - d * axis[2]);
  if (d > 125 && r < (d < 182 ? 55 : 36)) return 'Sword';
  // The generator welded the pommel into the folds underneath the cuff.
  // Leave the steel on the hand side of the join and cut the thin web.
  if (x < -211 && y < 21 && y > -87 && z < -34 && z > -131) {
    if (d < 58 && d > -16 && r < (d < 33 ? 23 : 19) && x < -247 && z > -97) return 'Sword';
    if (r < 48 && z < -43 && z > -112) return null;
  }
  // The board is oblique to both the body and the sword. Stop the
  // cut just behind the board so the hand still wraps around the grip.
  if (0.6 * x + 0.8 * z - 0.04 * y > 96 && Math.hypot(0.8 * x - 0.6 * z - 121, y) < 201)
    return 'Shield';
  return 'Body';
}
// Cancel edges inside the removed web. The remaining boundaries belong
// to the pommel, the sleeve and the cloak, which must move independently.
const border = new Map(),
  caps = [],
  brow = new Map();
function cutFace(a, b, c) {
  for (const [p, q] of [
    [a, b],
    [b, c],
    [c, a],
  ]) {
    const key = [p.xyz.join(), q.xyz.join()].sort().join('/');
    if (!border.delete(key)) border.set(key, [p, q]);
  }
}
function prepare(nodes, cloth) {
  shapeBrow(nodes, brow);
  while (border.size) {
    const rim = new Set(border.values().next().value),
      edges = [];
    let size;
    do {
      size = rim.size;
      for (const [id, [a, b]] of border) {
        if (!rim.has(a) && !rim.has(b)) continue;
        rim.add(a);
        rim.add(b);
        edges.push([a, b]);
        border.delete(id);
      }
    } while (rim.size > size);
    // Diffuse through the replacement surface as well as around its edge.
    const pommel = [...rim].some((p) => p.part === 'Sword');
    const hub = {
      neighbors: rim,
      weights: pommel ? { 'Hand.R': 1 } : rim.values().next().value.weights,
    };
    for (const node of rim) node.neighbors.add(hub);
    if (!pommel) cloth.push(hub);
    caps.push({ rim, edges, pommel });
  }
}
function closeCuts(parts) {
  const body = parts.get('Body'),
    byPoint = new Map();
  for (const part of parts.values())
    for (const [i, p] of part.points.entries()) byPoint.set(p.join(), { part, i });
  for (const { rim, edges, pommel } of caps) {
    const target = pommel ? [-275, -12, -80] : [-248, -139, -86];
    const distance = (p) => Math.hypot(...p.map((v, k) => v - target[k]));
    const source = pommel ? parts.get('Sword') : body;
    const sample = source.points.reduce(
      (best, p, i) => (distance(p) < distance(source.points[best]) ? i : best),
      0,
    );
    const local = new Map(),
      center = [0, 0, 0];
    for (const p of rim) {
      const { part, i } = byPoint.get(p.xyz.join());
      local.set(p, body.positions.length / 3);
      for (const key of ['positions', 'normals', 'weights', 'joints', 'tangents']) {
        const n = key === 'positions' || key === 'normals' ? 3 : 4;
        body[key].push(...part[key].slice(i * n, i * n + n));
      }
      body.uvs.push(...source.uvs.slice(2 * sample, 2 * sample + 2));
      for (let k = 0; k < 3; k++) center[k] += part.positions[3 * i + k] / rim.size;
    }
    const hub = body.positions.length / 3;
    body.positions.push(...center);
    // Follow the middle of the fold instead of whichever edge was last.
    const middle = [...local.values()].reduce((a, b) =>
      Math.abs(body.positions[b * 3 + 1] - center[1]) <
      Math.abs(body.positions[a * 3 + 1] - center[1])
        ? b
        : a,
    );
    for (const key of ['normals', 'weights', 'joints', 'tangents', 'uvs']) {
      const n = key === 'normals' ? 3 : key === 'uvs' ? 2 : 4;
      body[key].push(...body[key].slice(n * middle, n * middle + n));
    }
    for (const [a, b] of edges) body.indices.push(local.get(b), local.get(a), hub);
  }
}
const { segment, fitEquipment } = swordRig({
  axis,
  along,
  scale,
  shieldCenter: world([165, 0, 20]),
  gripStart: 57,
  gripEnd: 128,
  partAt,
  weightsAt,
  seed: (x, y, z) => x < -220 && y < -39 && y > -55 && z > -35,
  accept: (_, y, z) => y < 44 && z > -90,
  cutFace,
  prepare,
  clothPasses: 123,
});
function weightsAt([x, y, z], grip) {
  if (grip) {
    const hand = smooth((5 - y) / 43);
    return { 'Hand.R': hand, 'LowerArm.R': 1 - hand };
  }
  if (y < -118) {
    // The back of both calves is welded into the train. Taper each leg's
    // influence across the shared cloth instead of pinning those vertices.
    const train = smooth((-z - 152) / 51) * smooth((y + 378) / 50);
    const leg =
      smooth((-y - 193) / 88) *
      (1 -
        train *
          (1 - 0.42 * smooth((Math.abs(x + 4) - 45) / 73) * smooth((240 - Math.abs(x)) / 80)));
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
    const head = smooth((y - 297) / 49) * smooth((177 - Math.abs(x + 15)) / 52);
    return { Head: head, Chest: 1 - head };
  }
  const right = x < -4,
    side = right ? '.R' : '.L';
  const arm = right
    ? smooth((-x - 144) / 31) *
      smooth((z + 89) / 48) *
      smooth((x + 287) / 34) *
      smooth((218 - y) / 118) *
      smooth((y + 13) / 23)
    : Math.max(
        smooth((x - 121) / 44) * smooth((z + 139) / 47) * smooth((215 - y) / 119),
        smooth((0.6 * x + 0.8 * z - 32) / 41) *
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

await importSculpt({
  sha256: 'ff93785dd29a9172e70ffd596e51ed511e6723c03a1c8435b782f19e685b93dc',
  name: 'Red Sword',
  role: 'sword',
  faction: 'hill',
  output: 'red-sword.glb',
  equipment: { Sword: 'Hand.R', Shield: 'Hand.L' },
  world,
  leveled,
  pivots,
  segment,
  partAt,
  // Preserve continuous arm weights along the hanging mantle. Otherwise
  // the four-influence limit can abruptly exchange an elbow for a hip.
  skinWeights: ([x, y], { weights }) => {
    if (x > -112 || y > 250 || y < -210) return weights;
    const w = { ...weights };
    w.Chest = (w.Chest ?? 0) + (w.Spine ?? 0);
    delete w.Spine;
    const arm = w['Hand.R'] ?? 0;
    const sleeve = smooth((0.67 - arm) / 0.45);
    w['LowerArm.R'] = (w['LowerArm.R'] ?? 0) + sleeve * arm;
    w['Hand.R'] = arm * (1 - sleeve);
    for (const key of ['LowerLeg.R', 'UpperLeg.R']) {
      const merge = (w[key] ?? 0) * smooth((y + 190) / 104);
      w[key] = (w[key] ?? 0) - merge;
      w.Hips = (w.Hips ?? 0) + merge;
    }
    return w;
  },
  measure: (xyz, name) => (name === 'Sword' ? along(xyz) : xyz[1]),
  fitEquipment,
  fitClip: (clip) => {
    fitSwordClip(clip, [-0.14, 1, 0.19], 0.61);
    // Raise the shield as the torso leans forward into the blow.
    if (clip.name === 'Block') {
      clip.tracks['LowerArm.L'] = [
        [0, [1, 0, 0], -0.21],
        [0.27, [1, 0, 0], -0.51],
        [1, [1, 0, 0], -0.21],
      ];
    }
  },
  finish: ({ parts }) => {
    closeCuts(parts);
    const body = parts.get('Body');
    for (const [i, p] of body.points.entries()) {
      if (!brow.has(p.join())) continue;
      const { shaped, normal, strength } = brow.get(p.join());
      body.positions.splice(i * 3, 3, ...world(shaped));
      const mixed = normal.map((n, k) => n * strength + body.normals[i * 3 + k] * (1 - strength));
      body.normals.splice(i * 3, 3, ...mixed.map((n) => n / Math.hypot(...mixed)));
    }
    // Shorten the upswept end of the guard without bending the fuller.
    const blade = parts.get('Sword');
    for (const [i, xyz] of blade.points.entries()) {
      const d = along(xyz);
      if (d < 145 || d > 184) continue;
      const height = xyz[1] + 12 - d * axis[1];
      const t = smooth((height - 13) / 13) * smooth((d - 145) / 20);
      blade.positions[3 * i + 1] -= scale * 5 * t;
      blade.positions[3 * i + 2] -= scale * 3 * t;
    }
  },
  claspPoint: [-63, 246, 33],
  hairMask,
  paint: paintRedSword,
});
