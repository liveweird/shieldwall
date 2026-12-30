// Measured in thousandths of the supplied red_pike.glb's local unit.
import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import { importSculpt, smooth } from './import-sculpt.mjs';
import { fitPikeClip } from './pike-pose.mjs';
import { paintSurface } from './paint-surface.mjs';

const c = Math.cos(0.163),
  s = Math.sin(0.163);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const scale = 1.94 / 836;
const world = ([x, y, z]) => [(-x - 19) * scale, (y + 430) * scale, (z + 35) * scale];
const pivots = {
  'UpperArm.R': [-155, 142, -38],
  'LowerArm.R': [-199, 51, 14],
  'Hand.R': [-173, 85, 124],
  'UpperArm.L': [94, 145, -31],
  'LowerArm.L': [134, 55, -6],
  'Hand.L': [99, -20, 42],
  Head: [-35, 280, -36],
  Neck: [-35, 223, -50],
  'UpperLeg.R': [-91, -54, -52],
  'LowerLeg.R': [-111, -237, -52],
  'Foot.R': [-132, -373, -54],
  'UpperLeg.L': [45, -54, -12],
  'LowerLeg.L': [83, -237, -3],
  'Foot.L': [112, -373, -1],
};

// The shield and shaft share vertices with the straps and fingers. Cut on
// the tilted board and on two rings just clear of the closed fist.
const shaftX = (y) => -171.6 - 0.019 * y;
const shaftZ = (y) => 124 + 0.011 * y;
const depth = (x, y, z) => 0.613 * x + 0.79 * z + 0.05 * y;
function partAt([x, y, z]) {
  if ((y < 43 || y > 124) && Math.hypot(x - shaftX(y), z - shaftZ(y)) < (y > 230 ? 35 : 15))
    return 'Spear';
  // The steel lip curls behind the face. Keep its full return attached
  // to the shield without picking up the forearm behind the boss.
  const radius = Math.hypot(0.79 * x - 0.613 * z - 49, y + 23);
  if (radius < 192 && depth(x, y, z) > (radius > 140 || y < -85 ? 89 : 100)) return 'Shield';
  return 'Body';
}
function fitEquipment(name, p, [, y], lo, hi) {
  if (name === 'Shield') {
    const center = world([113, (lo + hi) / 2, 64]);
    const ratio = kit.roundShield.diameterMeters / (scale * (hi - lo));
    for (let k = 0; k < 3; k++) p[k] = center[k] + ratio * (p[k] - center[k]);
    return;
  }
  p[0] += scale * (shaftX(y) - shaftX(85));
  p[2] += scale * (shaftZ(85) - shaftZ(y));
  // Keep both grip cuts fixed while extending the shaft on either side.
  const base = 0.055,
    tip = base + kit.spear.lengthMeters,
    head = kit.spear.headLengthMeters;
  const lower = (430 + 43) * scale,
    upper = (430 + 124) * scale;
  p[1] =
    y < 85
      ? base + ((lower - base) * (y - lo)) / (43 - lo)
      : y < 243
        ? upper + ((tip - head - upper) * (y - 124)) / (243 - 124)
        : tip - (head * (hi - y)) / (hi - 243);
}
function skinWeights([x, y, z]) {
  // The leather loop on the back of the board runs below the hand.
  if (y < -30 && y > -140 && depth(x, y, z) > 69 && x > 51) return { 'Hand.L': 1 };
  if (y < -110) {
    const right = x < -22,
      side = right ? '.R' : '.L';
    const calf = smooth((-y - 208) / 66),
      foot = smooth((-y - 342) / 49);
    const edge = smooth((Math.abs(x + 22) - 4) / 64);
    const leg =
      smooth((-y - 152) / 100) *
      Math.max(smooth((-y - 281) / 60), edge * smooth((z + (right ? 137 : 92)) / 40));
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - calf),
      ['LowerLeg' + side]: leg * calf * (1 - foot),
      ['Foot' + side]: leg * foot,
    };
  }
  if (y > 199) {
    const head = smooth((y - 207) / 47) * smooth((x + 143) / 46);
    return { Head: head, Chest: 1 - head };
  }
  if (x < -135 && z > 100 && y > 32 && y < 129) return { 'Hand.R': 1 };
  const right = x < -20,
    side = right ? '.R' : '.L';
  const arm =
    smooth((Math.abs(x + 20) - 92) / 54) *
    smooth((z + 92) / 58) *
    smooth((y + 85) / 86) *
    smooth((212 - y) / 70);
  const hand = right ? smooth((z - 48) / 52) : smooth((z - 19) / 43);
  const elbow = smooth((124 - y) / 74),
    chest = smooth((y + 45) / 171);
  const shield = smooth((depth(x, y, z) - 52) / 23) * smooth((x + 12) / 35) * smooth((y + 83) / 48);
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

// The cloth, cuffs and straps share a single connected mesh. Blend the
// influences along its edges, keeping the soles, fingers and gear rigid.
function segment(indices, point) {
  const nodes = new Map(),
    vertices = new Map();
  for (const i of indices) {
    if (vertices.has(i)) continue;
    const p = point(i),
      key = p.join();
    if (!nodes.has(key)) nodes.set(key, { p, weights: skinWeights(p), neighbors: new Set() });
    vertices.set(i, nodes.get(key));
  }
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [
      vertices.get(indices[i]),
      vertices.get(indices[i + 1]),
      vertices.get(indices[i + 2]),
    ];
    const part = partAt(tri[0].p.map((v, k) => (v + tri[1].p[k] + tri[2].p[k]) / 3));
    for (let j = 0; j < 3; j++) {
      const n = tri[j],
        m = tri[(j + 1) % 3];
      n.neighbors.add(m);
      m.neighbors.add(n);
      if (part !== 'Body') {
        n.fixed = true;
        n.weights = { [part === 'Spear' ? 'Hand.R' : 'Hand.L']: 1 };
      }
    }
  }
  const cloth = [...nodes.values()].filter(
    ({ fixed, p: [x, y, z] }) =>
      !fixed && y > -371 && y < 244 && !(x < -129 && z > 97 && y > 39 && y < 127),
  );
  for (let pass = 0; pass < 14; pass++) {
    const next = cloth.map(({ weights, neighbors }) => {
      const result = { ...weights };
      for (const n of neighbors)
        for (const [bone, w] of Object.entries(n.weights))
          if (w > 0.001) result[bone] = (result[bone] ?? 0) + w / neighbors.size;
      for (const bone of Object.keys(result)) result[bone] *= 0.5;
      return result;
    });
    cloth.forEach((v, i) => {
      v.weights = next[i];
    });
  }
  return vertices;
}

function fitClip(clip) {
  fitPikeClip(clip);
  clip.tracks.Neck = [
    [0, [-0.18, 1, 0.19], 0.55],
    [1, [-0.18, 1, 0.19], 0.55],
  ];

  // Keep the butt behind the next shield in a tight line, with the point upright.
  if (clip.name === 'Guard' || clip.name === 'Block') {
    const hold = (angle) => [
      [0, [1, 0, 0], angle],
      [1, [1, 0, 0], angle],
    ];
    clip.tracks['UpperArm.R'] = hold(0.32);
    clip.tracks['LowerArm.R'] = hold(-0.43);
    clip.tracks['Hand.R'] = hold(0.28);
    clip.tracks['UpperArm.L'] = hold(-0.34);
  }
}

// Work in the turned head's plane. A single mask covers the beard,
// moustache, sideburns and hair, leaving the helmet and collar alone.
const across = (x, z) => 0.836 * x - 0.548 * z;
const forward = (x, z) => 0.548 * x + 0.836 * z;
function isHair(x, y, z, r, g, b) {
  const u = across(x, z) + 11,
    f = forward(x, z);
  if (y < 211 || y > 302 + 0.14 * u || x < -113 || x > 56 || g > 0.84 * r || b > 0.91 * g)
    return false;
  if (f < -25) return y > 228 && r < 128 && g > 0.44 * r && g < 0.8 * r;
  const h = y - 0.145 * u;
  if (h < 226 || h > 293 || y < 227) return false;
  if (Math.abs(u) > 36 && r < 137 && f < 2 && g > 0.42 * r) return true;
  return (
    f > -26 &&
    r < 150 &&
    g > 0.29 * r &&
    (h < 260 + Math.max(0, Math.abs(u) - 20) * 0.74 || (Math.abs(u) < 26 && h < 275))
  );
}
function hairMask(body, albedo, info) {
  const strands = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (y < 210) continue;
    const off =
      3 *
      (Math.floor(body.uvs[i * 2] * info.width) +
        info.width * Math.floor(body.uvs[i * 2 + 1] * info.height));
    if (isHair(x, y, z, albedo[off], albedo[off + 1], albedo[off + 2])) strands.push(i);
  }
  return strands;
}
function paint(source) {
  const { albedo } = source;
  const original = Buffer.from(albedo);
  paintSurface(
    source,
    (x, y, z) =>
      (x > -124 && x < 70 && y > 201 && y < 330 && z > -138) || (z < -75 && y < 201 && y > -274),
    (i, x, y, z) => {
      const r = original[i],
        g = original[i + 1],
        b = original[i + 2];
      // Replace isolated brown projection streaks on the back of the mantle.
      if (
        z < -91 &&
        y < 168 &&
        y > -264 &&
        x > -187 &&
        x < 156 &&
        g > 0.56 * r &&
        g < 0.9 * r &&
        r < 119
      ) {
        albedo.set([r * 1.14, g * 0.57, b * 0.68], i);
        return;
      }
      const u = across(x, z),
        f = forward(x, z);
      const left = u < -11,
        dx = u - (left ? -30 : 7),
        dy = y - (left ? 301.4 : 307) - 0.14 * dx;
      if (Math.abs(dx) < 9 && Math.abs(dy) < 5 && f > 1 && f < 18) {
        const d = Math.hypot(dx, dy - 0.35);
        if (Math.abs(dy) < 2.5 - 0.018 * dx * dx) {
          const iris =
            d < 1.6
              ? [22, 14, 9]
              : d < 3
                ? [106, 66, 33]
                : d < 3.6
                  ? [50, 30, 17]
                  : [181, 149, 116];
          albedo.set(Math.hypot(dx + 1.15, dy - 1) < 0.7 ? [242, 220, 186] : iris, i);
        } else if (dy > 0 || b > 0.86 * r) albedo.set(dy > 0 ? [64, 39, 26] : [145, 85, 56], i);
      } else if (isHair(x, y, z, r, g, b)) {
        // Retain broad shadows and add fine, slightly wavy strokes to the flat beard.
        const strand = u + 0.1 * y + Math.sin(y * 0.16 + u * 0.14) * 1.1;
        const grain =
          1 +
          0.052 * Math.sin(strand * 1.72) +
          0.045 * Math.sin(strand * 3.79 + 0.1 * y) +
          0.04 * Math.sin(y * 0.88 + u * 0.4) +
          0.065 * Math.cos(strand * 0.39);
        const light = (0.59 + Math.min(0.52, (r + g) / 420)) * grain;
        albedo.set([100 * light, 65 * light, 43 * light], i);
      }
    },
  );
}
await importSculpt({
  sha256: 'bafd62b9367abc94ccdbc9ca4c4f0ffd03e222170209a449f0740793d62487db',
  name: 'Red Pike',
  role: 'spear',
  faction: 'hill',
  output: 'red-pike.glb',
  world,
  leveled,
  pivots,
  partAt,
  fitEquipment,
  segment,
  skinWeights: (_, region) => region.weights,
  fitClip,
  paint,
  hairMask,
  claspPoint: [-42, 158, 24],
});
