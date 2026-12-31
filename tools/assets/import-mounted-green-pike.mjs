import { ellipsoid, tube } from './generate-warriors.mjs';
import { smooth } from './import-sculpt.mjs';
import { importMountedPike, spear, reins } from './mounted-pike-fit.mjs';
import { gearAt, mountGear } from './mounted-pike-gear.mjs';
import { paintSurface } from './paint-surface.mjs';

const ramp = (x, a, b) => smooth((x - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;
// Separate the exposed rider from the one-piece horse. Saddle skirt, pad,
// bridle and the unconnected sheet of wool over the rump belong to this
// particular generated horse, not to the moving rider.
function onRider([x, y, z], r, g, b) {
  if (z < -52 && z > -211 && y < 63 && y > -86 && g > r * 1.47 && b > r * 1.25 && g > 14)
    return true;
  if (y > 236) return y < 253 && z < 48 && (g > r || y < 245);
  // The original forearm folds into the fist. Cut at the sleeve cuff and
  // retain the closed hand as a rigid grip for the new leather bracer.
  if (x < 8 && z > 55 && y > 114 && y < 222) {
    return y > 168 && z > 73 && z < 133 && x > -58 && r > g * 1.21 && g > 48 && r > 110;
  }
  // Trim the crescent of the original shield rim caught on the left sleeve.
  if (x > 84 && y > 94 && z > 2) return false;
  if (y > 170) return z < 128 && (y < 212 || z < 83 || x < -39 || x > -15);
  if (z < -112 || y < -58) return false;
  if (x < 1 && z > 57 && y < 134 && y > 51) return false;

  if (y > 109) return z < (x < -15 ? 104 : 74) && !(z > 63 && x > -38 && y < 145);
  if (y > 48) {
    if (x < 12 && z > 40 && y < 95) return false;
    if (x > 48 && z > 24 && z < 104) return !(z > 82 && y < 66 && r > 1.6 * g);
    return z < 49 && (z < 32 || x < 55);
  }
  if (z < -48) return false;
  if (z < -44 || z > (x > 0 ? 119 : 155) || (z > 82 && g > r * 0.905 && r < 83 && x < 80))
    return false;
  // The ring, cinch and the far side of the mane meet the bent knee.
  if (y < -37) {
    if (x > 0) return x > 111 && z > 49 && z < 111 && r < 1.46 * g;
    return x < -78 && z > 77 && z < 142 && r < 1.46 * g;
  }
  if (z > 113 && x < 0 && r < 85 && b > 0.66 * g) return false;
  if (y < -15 && z < 47) return false;
  if (y < 0 && r > g * 1.54 && g < b * 1.8) return false;
  if (y < 18 && z < 30 && (r > g * 1.65 || Math.abs(x - 12) < 78)) return false;
  if (z > 89 && x < 49 && x > -61) return false;
  if (y < 12 && z > 35 && x > -65 && x < 76) return false;
  if (z > 32 && y < 36 && x > -50 && x < 48 && r > g * 1.42) return false;
  return z < 49 || x > 39 || x < -52;
}
function rightArm([x, y, z]) {
  return ramp(z, 55, 72) * ramp(y, 130, 165) * ramp(x, 18, 6);
}
function leftArm([x, y, z]) {
  return ramp(x, 44, 74) * ramp(z, 8, 66) * ramp(y, 43, 60) * ramp(y, 124, 91);
}
function world(p) {
  const [x, y, z] = p;
  let X = -(x + 13) * 0.00304,
    Y = 0.85 + y * 0.00303,
    Z = (z + 24) * 0.00305;
  const arm = rightArm(p),
    hand = leftArm(p);
  // Bring the far elbow in against the waist and keep the fingers around the shaft.
  X = mix(X, spear[0] - (x + 26) * 0.00281, arm);
  Y = mix(Y, spear[1] + (y - 194) * 0.00307, arm);
  Z = mix(Z, spear[2] + (z - 99) * 0.00307, arm);
  X = mix(X, reins[0] - (x - 94) * 0.00288, hand);
  Y = mix(Y, reins[1] + (y - 70) * 0.00288, hand);
  Z = mix(Z, reins[2] + (z - 82) * 0.00288, hand);
  if (z < -50 && y < 68) {
    const fold = ramp(y, 68, 31) * ramp(z, -50, -98);
    X = mix(X, -(x + 10) * 0.00298, fold);
    Y = mix(Y, 0.904 + y * 0.00203 - 0.00017 * (z + 95), fold);
    Z = mix(Z, -0.213 + (z + 95) * 0.00232 + 0.046 * Math.cos((x - 21) / 53), fold);
  }
  const leg = ramp(y, 55, -25) * ramp(z, 0, 50);
  const dir = x > 0 ? -1 : 1;
  const shin = ramp(y, -20, -113);
  const cx = x > 0 ? 140 : -94,
    cz = x > 0 ? 80 : 116;
  X = mix(X, dir * (0.317 + 0.015 * shin) - (x - cx) * 0.00254, leg);
  Z = mix(Z, mix(0.216, 0.104, shin) + (z - cz) * 0.00292, leg);
  Y = mix(Y, 0.681 + (y + 25) * 0.00367, leg);
  return [X, Y, Z];
}
function skinWeights(p) {
  const [x, y, z] = p;
  const right = x < 0 || rightArm(p) > 0.5,
    suffix = right ? '.R' : '.L';
  if (y < 65 && z < -49) return { Hips: 1 };
  if (y < 48 && z > 0) {
    const t = ramp(y, 48, 2),
      k = ramp(y, -5, -56);
    return { Hips: 1 - t, ['UpperLeg' + suffix]: t * (1 - k), ['LowerLeg' + suffix]: k * t };
  }
  const arm = rightArm(p),
    reining = leftArm(p);
  const a = Math.max(
    arm,
    reining,
    ramp(Math.abs(x + 11), 56, 83) * ramp(y, 58, 125) * ramp(y, 211, 162) * ramp(z, -64, 0),
  );
  const hand = right ? arm : ramp(z, 43, 73) * reining;
  const elbow = right ? ramp(z, 10, 54) : ramp(y, 155, 94);
  const t = ramp(y, 72, 187);
  return {
    ['Hand' + suffix]: hand,
    ['LowerArm' + suffix]: elbow * (a - hand),
    ['UpperArm' + suffix]: (1 - elbow) * (a - hand),
    Chest: t * (1 - a),
    [y > 89 ? 'Spine' : 'Hips']: (1 - t) * (1 - a),
  };
}

function fitHead(body, x, y, z) {
  const yaw = -0.025,
    tilt = 0.155,
    c = Math.cos(yaw),
    s = Math.sin(yaw),
    a = Math.cos(tilt),
    b = Math.sin(tilt);
  const transform = (x, y, z) => [
    c * (x * a - y * b) + z * s,
    x * b + y * a,
    -s * (x * a - y * b) + c * z,
  ];
  const p = transform(x - 0.004, y - 1.618, z - 0.003);
  body.positions.push(0.925 * p[0], 1.649 + 0.925 * p[1], 0.052 + 0.925 * p[2]);
  return transform;
}
function fitBoot(body, x, y, z, mirror) {
  const t = ramp(y, 0.105, 0.406),
    side = mirror ? 1 : -1;
  const dx = x + 0.343 - 0.086 * t,
    dz = z - 0.272 + 0.257 * t;
  const vx = 0.945 * dx + 0.327 * dz,
    vz = -0.327 * dx + 0.945 * dz;
  body.positions.push(side * (0.34 - 0.72 * vx), 0.201 + y * 1.103, 0.145 + 0.77 * vz + 0.003 * t);
  const transform = (x, y, z) => [-side * (0.945 * x + 0.327 * z), y, -0.327 * x + 0.945 * z];
  return transform;
}
function keep(kind, x, y, z) {
  return !(kind === 'head'
    ? y < 1.587 + 0.108 * x - 0.044 * ramp(z, 0.058, 0.131)
    : y > 0.394 || x > -0.12 || z < -0.04 || (x < -0.395 && y > 0.16) || (x < -0.355 && y > 0.28));
}
function paint({ albedo, info, uv, point, faces }) {
  const mask = new Uint8Array(info.width * info.height);
  paintSurface(
    { uv, point, faces, info },
    (x, y, z) => (x < -32 && y > 75 && y < 212 && z > -63) || (x < -60 && y < 0 && z > 60),
    (i, x, y) => {
      const r = albedo[i],
        g = albedo[i + 1],
        b = albedo[i + 2];
      if (g < 60 || r > 1.24 * g || b < 0.69 * g || g > 1.12 * r) return;
      const t = ramp(g, 65, 123) * ramp(x, -33, -60);
      if (t > 0.05) mask[i / 3] = 1;
      for (const [j, value] of (y < 0 ? [124, 105, 82] : [86, 78, 67]).entries())
        albedo[i + j] = Math.round(mix(albedo[i + j], value * (0.52 + g / 400), t));
    },
  );
  // Pad each repainted sleeve island before minification. Otherwise the
  // white pixels just outside the island show through along the folds.
  const offsets = [-1, 1, -info.width, info.width];
  for (let pass = 1; pass <= 4; pass++)
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== pass) continue;
      for (const offset of offsets) {
        const n = i + offset;
        if (mask[n] !== 0 || Math.abs((i % info.width) - (n % info.width)) > 1) continue;
        albedo.copy(albedo, 3 * n, 3 * i, 3 * i + 3);
        mask[n] = pass + 1;
      }
    }
}

// Close the places where the wrist, seat and breeches were fused into the
// other surfaces. Sample leather and wool from the rider's own atlas.
function mend(body, patch) {
  const cloth = [-49, 147, 10],
    leather = [-51, 128, 26],
    wool = [-82, 14, 92];
  patch(cloth, () => {
    ellipsoid(body, [0, 0.931, 0.035], [0.187, 0.181, 0.166], 'Hips', 24, 14);
  });
  patch([-15, 202, -97], () =>
    ellipsoid(body, [0, 1.568, 0.032], [0.096, 0.104, 0.082], 'Neck', 18, 12),
  );
  for (const side of [-1, 1]) {
    const leg = side > 0 ? 'UpperLeg.R' : 'UpperLeg.L';
    patch(wool, () => {
      tube(
        body,
        [0.096 * side, 0.921, 0.045],
        [0.29 * side, 0.678, 0.183],
        [0.083, 0.062],
        leg,
        20,
      );
      ellipsoid(body, [side * 0.307, 0.66, 0.201], [0.069, 0.082, 0.07], leg, 20, 10);
    });
  }
  patch(cloth, () => {
    tube(body, [-0.232, 1.429, -0.021], [-0.302, 1.177, 0.051], [0.082, 0.073], 'UpperArm.L', 20);
    ellipsoid(body, [-0.302, 1.184, 0.049], [0.078, 0.078, 0.081], 'LowerArm.L', 20, 10);
  });
  // Fit the bracers along the two measured lines from elbow to wrist.
  const right = (t) => [0.257 + 0.158 * t, 1.272 + 0.138 * t, 0.16 + 0.271 * t];
  patch(cloth, () => {
    ellipsoid(body, right(0.025), [0.084, 0.093, 0.1], 'LowerArm.R', 20, 10);
    tube(body, right(0.01), right(0.425), [0.09, 0.076], 'LowerArm.R', 20);
  });
  patch(leather, () => {
    tube(body, right(0.31), right(0.91), [0.08, 0.054], 'LowerArm.R', 24);
    for (const t of [0.32, 0.44, 0.77, 0.824])
      tube(body, right(t), right(t + 0.034), 0.101 - 0.048 * t, 'LowerArm.R', 24);
  });
  const forearm = (t) => [-0.306 + 0.09 * t, 1.165 - 0.16 * t, 0.06 + 0.279 * t];
  patch(leather, () => {
    tube(body, forearm(0), forearm(0.936), [0.082, 0.054], 'LowerArm.L', 18);
    for (const t of [0.22, 0.78])
      tube(body, forearm(t), forearm(t + 0.055), t < 0.5 ? 0.082 : 0.065, 'LowerArm.L', 18);
  });
}

await importMountedPike({
  infantryFile: 'green-pike.glb',
  fitHead,
  fitBoot,
  keep,
  mend,
  gearAt,
  mountGear,
  onRider,
  sha256: '296244d5bd593de47add2134bc0566cef884f674193b903326aa669b98642c6a',
  name: 'Mounted Green Pike',
  output: 'mounted-green-pike.glb',
  world,
  skinWeights,
  claspPoint: [9, 223, 20],
  paint,
});
