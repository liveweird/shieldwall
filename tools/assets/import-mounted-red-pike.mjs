import sharp from 'sharp';
import { ellipsoid, tube } from './generate-warriors.mjs';
import { smooth } from './import-sculpt.mjs';
import { importMountedPike, spear, reins } from './mounted-pike-fit.mjs';
import { redGearAt as gearAt, mountRedGear as mountGear } from './mounted-pike-gear.mjs';
import { paintSurface } from './paint-surface.mjs';

const ramp = (x, a, b) => smooth((x - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;

// Coordinates are thousandths of the sculpt unit after aligning the horse.
// Keep the mantle on the back and the panel resting on the rump, cutting
// the second stretched curtain which the source drapes through the saddle.
function onRider([x, y, z], r, g, b) {
  if (y > 257) return false;
  if (y > 233) return z < 47 && (y < 245 || z < -2 || r > g * 1.35);
  if (y > 216) return z < 52;
  if (x < -107 && z < 29 && y < 134 && y > -126) return z > -64 || y > 21;
  if (x < -86 && z < 4 && y < 132 && y > -78 && r > g * 1.42) return true;
  if (z < -54 && y < 63) return z > -250 && y > -65 && r > g * 1.65 && b > g * 0.82 && r > 32;
  if (y < -47 || z < -122) return false;
  if (y > 176 && z < 59) return x < 71 || z > 20;
  if (y > 113) {
    if (x < -77 && z > 39 && y < 192) return false;
    if (z > 55 && x < -38 && y < 164) return false;
    if (x > 75 && z < -25) return false;
    if (z > 53 && x > 0) return false;
    if (z > 81) return x < -5 && x > -84 && y > 162 && z < 132 && r > g * 1.27 && r > 100;
    if (y > 146 && z > 62 && x < 0) return r > g * 1.25 && r > 103;
    if (z > 50 && x > -46) return false;
    return z < 45 || (x < -44 && y > 121 && z < 59);
  }
  if (y > 41) {
    if (x > 33 && y > 89 && z < 22 && z > -26) return false;
    if (x > 46 && y > 87 && z > -26) return false;
    if (x > 44 && z > 13 && z < 99) return z < 49 || (y < 90 && x < 112 && r > g * 1.22 && r > 95);
    if (z > 64 || x > 105 || x < -109) return false;
    return z < 43 || (x < -31 && y < 100 && (g > r * 0.86 || z < 52));
  }
  if (z < -33) return false;
  if (y < -20) return false;
  if (y < -9 && z < 26) return false;
  if (x > 54 && z > 1 && z < 111) {
    if (x > 144 || (z > 84 && y > 8 && x < 100)) return false;
    return r < g * 1.49 || (r > g * 1.56 && b > g * 0.82);
  }
  if (x < -49 && z > 34 && z < 125 && y > 5) return r < g * 1.38 && b < g * 0.85 && g > 27;
  return y > 6 && z < 41 && x < 79 && x > -92;
}

function rightArm([x, y, z]) {
  return ramp(z, 59, 73) * ramp(y, 143, 162) * ramp(x, 12, -6);
}
function leftArm([x, y, z]) {
  return ramp(x, 30, 65) * ramp(z, -3, 49) * ramp(y, 41, 57) * ramp(y, 138, 84);
}
function world(p) {
  const [x, y, z] = p;
  let X = -(x + 18) * 0.00293,
    Y = 0.844 + y * 0.00302,
    Z = (z + 27) * 0.0029;
  // The sculpt's spear hand is in front of his face. Swing it out from
  // the elbow, carrying the original knuckles out to the spear axis.
  const arm = rightArm(p),
    hand = leftArm(p);
  const dx = x + 43,
    dz = z - 103;
  X = mix(X, spear[0] + (-0.905 * dx + 0.425 * dz) * 0.00298, arm);
  Y = mix(Y, spear[1] + (y - 190) * 0.00302, arm);
  Z = mix(Z, spear[2] + (0.425 * dx + 0.905 * dz) * 0.00298, arm);
  X = mix(X, reins[0] - (x - 87) * 0.00286, hand);
  Y = mix(Y, reins[1] + (y - 68) * 0.00296, hand);
  Z = mix(Z, reins[2] + (z - 73) * 0.00291, hand);
  // Tuck the lower corners of the long cloak behind the seat.
  const tail = ramp(y, 163, -67) * ramp(-x, 79, 106) * ramp(z, 40, 30);
  Y = mix(Y, 0.937 + 0.00151 * y, tail);
  Z = mix(Z, -0.245 - 0.00072 * (55 - y) + 0.00125 * z, tail);
  X = mix(X, 0.216 - (x + 103) * 0.002, tail);
  // Turn the extra fall of wool back over the cantle.
  if (z < -50 && y < 86) {
    const fold = ramp(y, 86, 32) * ramp(z, -50, -92);
    X = mix(X, -(x + 2) * 0.00263, fold);
    Y = mix(Y, 0.898 + y * 0.00201 + 0.038 * Math.cos((x - 8) / 55), fold);
    Z = mix(Z, -0.229 + (z + 95) * 0.00218, fold);
  }
  const leg = ramp(y, 46, -7) * ramp(z, -5, 50) * ramp(Math.abs(x), 31, 71) * (1 - tail);
  const side = x > 0 ? -1 : 1;
  X = mix(X, side * 0.318 - (x - (x > 0 ? 116 : -91)) * 0.00255, leg);
  Z = mix(Z, 0.205 + (z - (x > 0 ? 76 : 97)) * 0.00262, leg);
  Y = mix(Y, 0.685 + (y + 19) * 0.00333, leg);
  if (x < -100 && y < 86 && z < 28) X += 0.038 * tail;
  // Lay the lower edge of the mantle on the sleeve instead of lifting away.
  if (y > 174 && y < 218 && x < -30 && z < 58) Y -= 0.026 * ramp(y, 218, 191) * ramp(-x, 30, 65);
  return [X, Y, Z];
}
function skinWeights(p) {
  const [x, y, z] = p;
  const right = x < 0 || rightArm(p) > 0.5,
    suffix = right ? '.R' : '.L';
  if (y < 65 && (z < -49 || (x < -85 && z < 21))) return { Hips: 1 };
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
    ramp(Math.abs(x + 18), 56, 83) * ramp(y, 58, 125) * ramp(y, 211, 162) * ramp(z, -64, 0),
  );
  const hand = right ? ramp(z, 71, 87) * arm : ramp(z, 43, 73) * reining;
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
  const yaw = 0.27,
    tilt = 0.178,
    c = Math.cos(yaw),
    s = Math.sin(yaw),
    a = Math.cos(tilt),
    b = Math.sin(tilt);
  const transform = (x, y, z) => {
    const up = x * b + y * a,
      forward = -s * (x * a - y * b) + c * z;
    const cp = Math.cos(0.127),
      sp = Math.sin(0.127);
    return [c * (x * a - y * b) + z * s, cp * up + sp * forward, cp * forward - sp * up];
  };
  const p = transform(x + 0.036, y - 1.613, z + 0.031);
  body.positions.push(0.925 * p[0] - 0.053, 1.659 + 0.931 * p[1], 0.048 + 0.931 * p[2]);
  return transform;
}
function fitBoot(body, x, y, z, mirror) {
  const t = ramp(y, 0.105, 0.406),
    side = mirror ? 1 : -1;
  const dx = x + 0.309 - 0.084 * t,
    dz = z - 0.148 + 0.14 * t;
  const vx = 0.909 * dx + 0.417 * dz,
    vz = -0.417 * dx + 0.909 * dz;
  body.positions.push(
    side * (0.34 - 0.736 * vx),
    0.201 + y * 1.103,
    0.122 + 0.805 * vz + 0.003 * t,
  );
  const c = Math.cos(0.43),
    s = Math.sin(0.43);
  const transform = (x, y, z) => [-side * (c * x + s * z), y, -s * x + c * z];
  return transform;
}
function keep(kind, x, y, z) {
  return !(kind === 'head'
    ? y < 1.572 - 0.119 * x - 0.042 * ramp(z, 0.004, 0.09)
    : y > 0.386 || x > -0.12 || z < -0.085 || (x < -0.395 && y > 0.16) || (x < -0.355 && y > 0.28));
}

// Preserve the cloth weave and shading while matching the warmer, muted
// olive tunic and wine-red mantle of the mounted concept.
function paint({ albedo, info, uv, point, faces }) {
  paintSurface(
    { uv, point, faces, info },
    (x, y, z) => y < 260 && y > -130 && z < 145 && x < 152,
    (i, x, y, z) => {
      const r = albedo[i],
        g = albedo[i + 1],
        b = albedo[i + 2];
      if (g > r * 0.97 && b < g * 0.78 && g > 20) {
        albedo.set([g * 0.91, g * 0.83, g * 0.56], i);
      } else if ((z < -50 || (x < -80 && z < 32)) && r > g * 1.38 && b > g * 0.44 && r > 29) {
        albedo.set([r * 0.92, r * 0.34, r * 0.38], i);
      }
    },
  );
}

// Texture the closed seams from nine small swatches, including separate
// leather, skin and wool roughness. These use the free tile under the head.
const olive = 0,
  wine = 1,
  leather = 2,
  edge = 3,
  trim = 4,
  skin = 5,
  iron = 6,
  brass = 7,
  dark = 8;
async function patchAtlas(n, layer) {
  const rgb = [
    [77, 69, 46],
    [102, 40, 44],
    [83, 49, 32],
    [136, 85, 54],
    [198, 159, 118],
    [171, 113, 83],
    [131, 122, 110],
    [200, 152, 91],
    [59, 32, 22],
  ];
  const pixels = Buffer.alloc(n * n * 3);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const tile = Math.floor((x * 3) / n) + 3 * Math.floor((y * 3) / n);
      const u = (x * 3) / n,
        v = (y * 3) / n;
      const noise = (Math.sin(x * 12.98 + y * 78.23) * 43758.54) % 1;
      const weave = Math.sin(x * 1.8 + y * 0.6) * Math.sin(y * 1.9 - x * 0.5);
      const grain = tile === skin ? 0.02 : tile < 2 ? 0.075 : 0.051;
      const light =
        0.95 +
        grain * (weave + noise) +
        0.071 * Math.sin(u * 48 + Math.sin(v * 13) * 0.75) +
        0.038 * Math.sin(v * 79 + u * 4);
      const metal = tile === iron || tile === brass;
      const color =
        layer === 0
          ? rgb[tile].map((c) => Math.min(255, c * light))
          : layer === 1
            ? [242, metal ? 128 : tile < 2 ? 218 : 178, metal ? 175 : 0]
            : [128 + noise * 5, 128 + weave * 4, 255];
      pixels.set(color, (y * n + x) * 3);
    }
  return sharp(pixels, { raw: { width: n, height: n, channels: 3 } })
    .png()
    .toBuffer();
}
function mend(body, patch) {
  patch(olive, () => {
    ellipsoid(body, [0, 0.928, 0.022], [0.188, 0.174, 0.149], 'Hips', 24, 14);
    ellipsoid(body, [0.204, 1.365, 0.082], [0.086, 0.126, 0.103], 'UpperArm.R', 20, 12);
    ellipsoid(body, [-0.244, 1.313, -0.004], [0.072, 0.152, 0.079], 'UpperArm.L', 20, 12);
    ellipsoid(body, [-0.303, 1.19, 0.043], [0.078, 0.084, 0.085], 'LowerArm.L', 20, 12);
    ellipsoid(body, [0.147, 1.408, 0.128], [0.102, 0.074, 0.071], 'UpperArm.R', 20, 12);
    tube(body, [-0.232, 1.371, -0.005], [-0.308, 1.183, 0.041], [0.081, 0.077], 'UpperArm.L', 18);
  });
  // Complete the hidden rein arm under the shield straps.
  const reinArm = (t) => [-0.305 + 0.089 * t, 1.187 - 0.182 * t, 0.044 + 0.29 * t];
  patch(leather, () => tube(body, reinArm(0.02), reinArm(0.87), [0.068, 0.046], 'LowerArm.L', 20));
  patch(edge, () => {
    for (const t of [0.22, 0.74])
      tube(body, reinArm(t), reinArm(t + 0.05), 0.079 - 0.03 * t, 'LowerArm.L', 20);
  });
  patch(skin, () => {
    ellipsoid(body, [-0.216, 1.006, 0.33], [0.046, 0.043, 0.043], 'Hand.L', 18, 12);
    ellipsoid(body, [0, 1.573, 0.011], [0.074, 0.12, 0.071], 'Neck', 20, 12);
    ellipsoid(body, [0.398, 1.397, 0.408], [0.047, 0.054, 0.041], 'Hand.R', 18, 12);
  });
  // Pin the collar to the tunic with a small bronze clasp.
  patch(dark, () => tube(body, [-0.047, 1.514, 0.11], [-0.047, 1.514, 0.143], 0.033, 'Chest', 20));
  patch(brass, () =>
    ellipsoid(body, [-0.047, 1.514, 0.143], [0.028, 0.028, 0.009], 'Chest', 20, 10),
  );
  patch(iron, () => ellipsoid(body, [-0.047, 1.514, 0.149], [0.015, 0.015, 0.008], 'Chest', 18, 8));
  // The far sleeve ended at the fist. Fit a gathered cuff and two tooled leather bands.
  const cuff = (t) => [0.232 + 0.174 * t, 1.27 + 0.13 * t, 0.166 + 0.256 * t];
  const ring = (slot, t1, t2, r1, r2) =>
    patch(slot, () => tube(body, cuff(t1), cuff(t2), [r1, r2], 'LowerArm.R', 24));
  patch(olive, () => ellipsoid(body, cuff(0.02), [0.089, 0.09, 0.087], 'LowerArm.R', 22, 14));
  ring(olive, 0.05, 0.38, 0.089, 0.073);
  ring(olive, 0.18, 0.27, 0.092, 0.084);
  ring(trim, 0.289, 0.342, 0.082, 0.08);
  ring(leather, 0.325, 0.933, 0.078, 0.052);
  for (const t of [0.34, 0.79]) {
    const radius = 0.093 - 0.035 * t;
    ring(dark, t, t + 0.092, radius, radius - 0.003);
    ring(edge, t + 0.019, t + 0.068, radius + 0.002, radius);
  }
  patch(wine, () => ellipsoid(body, [0.01, 0.944, -0.144], [0.208, 0.133, 0.107], 'Hips', 26, 16));
  // Cover both knees under the hems. Taper into the leg wraps.
  for (const side of [-1, 1]) {
    const leg = side > 0 ? 'UpperLeg.R' : 'UpperLeg.L';
    const thigh = (t) => [side * (0.138 + 0.185 * t), 0.946 - 0.282 * t, 0.014 + 0.195 * t];
    patch(wine, () => {
      ellipsoid(body, [side * 0.32, 0.668, 0.2], [0.078, 0.088, 0.083], leg, 24, 14);
      tube(
        body,
        [side * 0.324, 0.601, 0.186],
        [side * 0.319, 0.63, 0.198],
        [0.063, 0.078],
        leg,
        20,
      );
    });
    patch(olive, () => tube(body, thigh(0), thigh(0.83), [0.093, 0.1], leg, 26));
    patch(trim, () => tube(body, thigh(0.765), thigh(0.839), [0.102, 0.104], leg, 26));
    patch(leather, () => tube(body, thigh(0.766), thigh(0.778), 0.103, leg, 26));
  }
}
await importMountedPike({
  patchAtlas,
  infantryFile: 'red-pike.glb',
  fitHead,
  fitBoot,
  keep,
  mend,
  gearAt,
  mountGear,
  onRider,
  sha256: 'da9320f1711b732ee3436995eeb3b53d45b67792678638be70b524b41624d0d1',
  faction: 'hill',
  name: 'Mounted Red Pike',
  output: 'mounted-red-pike.glb',
  world,
  skinWeights,
  claspPoint: [-5, 226, 22],
  paint,
});
