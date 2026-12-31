// The cart team is a single sculpt. Keep the folded mantle and rebuild
// the clothing and limbs fused to the seat, reins and footboard.
import sharp from 'sharp';
import { smooth } from './import-sculpt.mjs';
import { importSeatedWarrior } from './seated-warrior.mjs';
import { fitHead, fitBoot, keep } from './seated-green-kit.mjs';
import { addDriverHands } from './cart-driver-hands.mjs';
import { jointIndex, loft } from './driver-loft.mjs';
import { ellipsoid, tube } from './generate-warriors.mjs';

const ramp = (x, a, b) => smooth((x - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;
const grips = { L: [-0.201, 1.234, 0.461], R: [0.204, 1.249, 0.476] };
const pivots = { Neck: [0, 1.555, 0.034], Head: [0, 1.625, 0.063] };
for (const side of ['L', 'R']) {
  const s = side === 'R' ? 1 : -1;
  pivots['Shoulder.' + side] = [s * 0.157, 1.452, 0];
  pivots['UpperArm.' + side] = [s * 0.219, 1.415, 0.022];
  pivots['LowerArm.' + side] = [s * 0.25, 1.199, 0.126];
  pivots['Hand.' + side] = grips[side];
  pivots['UpperLeg.' + side] = [s * 0.12, 0.97, 0];
  pivots['LowerLeg.' + side] = [s * 0.165, 0.967, 0.354];
  pivots['Foot.' + side] = [s * 0.166, 0.572, 0.387];
}

// In the aligned source, the seat is at Y=-22 and the driver's gaze is
// toward positive Z. The edge of the painted mantle is fused to the bed.
function garment(x, y, z, r, g, b) {
  if (x < -73 || x > 66 || z < -97) return false;
  const green = g > r * 1.14 && b > r * 1.015;
  // Discard the original gold smear and the reins baked into the sleeve.
  return green && z < 19 && y > -20 && (y < 105 || z < -8) && y < 112;
}
async function prepare({ pos, normal, tangent, faces, uv, image }) {
  const c = 360 / Math.hypot(360, 933),
    s = 933 / Math.hypot(360, 933);
  for (const array of [pos, normal, tangent]) {
    for (let i = 0; i < array.length; i += array === tangent ? 4 : 3) {
      const x = array[i],
        z = array[i + 2];
      array[i] = c * x + s * z;
      array[i + 2] = c * z - s * x + (array === pos ? 0.09 : 0);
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
    const k =
      3 *
      (Math.floor(uv[a * 2 + 1] * info.height) * info.width + Math.floor(uv[a * 2] * info.width));
    if (garment(...p, data[k], data[k + 1], data[k + 2])) group.push(a, b, d);
  }
  return Uint32Array.from(group);
}

function world([x, y, z]) {
  const t = ramp(y, 42, 1);
  const X = -(x + mix(5, -1, t)) * 0.00465;
  const Y = mix(0.982 + 0.00494 * y, 0.901 + 0.003 * (y + 16), ramp(y, 10, -10));
  const Z = mix((z + 27 + 0.11 * x) * 0.0053, -0.156 + (z + 67) * 0.0037, ramp(z, -41, -81));
  const shoulder = ramp(y, 42, 76) * ramp(y, 115, 91);
  // Let the folded mantle cover the upper arms, leaving the pin and
  // back of the collar in place.
  const spread = shoulder * ramp(Math.abs(X), 0.086, 0.236);
  return [X * (1 + 0.139 * spread), Y + 0.014 * spread, Z + spread * 0.035 * ramp(z, -35, -5)];
}
function skinWeights([, y]) {
  const t = ramp(y, 23, 82);
  return { Chest: t, Hips: 1 - t };
}
function fitClip({ tracks }) {
  for (const joint of Object.keys(tracks)) delete tracks[joint];
  const bend = (axis, a, b) => [
    [0, axis, a],
    [0.5, axis, b],
    [1, axis, a],
  ];
  const x = [1, 0, 0];
  tracks.Chest = bend(x, -0.004, 0.012);
  tracks.Head = bend([0, 1, 0], -0.059, 0.018);
  for (const side of ['L', 'R']) {
    tracks['LowerArm.' + side] = bend(x, 0, side === 'R' ? -0.028 : -0.018);
    tracks['Hand.' + side] = bend(x, 0, 0.019);
  }
}

// A nine-swatch tile for cut edges and sculpted grips, alongside the
// folded wool from the source and the shared infantry head and boots.
const linen = 2,
  cloth = 5,
  trousers = 6,
  mantle = 7,
  gold = 8;
async function patchAtlas(n, layer) {
  const rgb = [
    [180, 122, 89],
    [169, 110, 78],
    [151, 129, 106],
    [64, 39, 26],
    [111, 68, 39],
    [116, 92, 72],
    [85, 67, 53],
    [28, 50, 51],
    [183, 128, 63],
  ];
  const pixels = Buffer.alloc(n * n * 3);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const tile = Math.floor((x * 3) / n) + 3 * Math.floor((y * 3) / n);
      const grain = Math.sin(x * 321.1 + y * 911.3) * Math.cos(118 * x - 92 * y);
      const wool = (tile >= 5 && tile < 8) || tile === linen;
      const u = ((((x * 3) / n) % 1) - 0.04) / 0.92,
        v = ((((y * 3) / n) % 1) - 0.04) / 0.92;
      const knot = Math.abs(Math.abs(Math.cos(u * 25 * Math.PI)) * 0.73 - Math.abs(2 * v - 1));
      const weave = Math.sin(x * 2.9) * Math.cos(y * 2.45);
      let light =
        1 + 0.061 * grain + (wool ? 0.084 * weave : 0.012 * weave) + 0.023 * Math.sin(y * 0.19);
      if (wool)
        light +=
          0.087 * Math.sin(32 * u + 7 * v) * Math.cos(29 * v - 5 * u) +
          0.045 * Math.sin(91 * v - 7 * u) +
          0.042 * Math.sin(14 * v + 11 * u);
      if (tile === gold) light *= v < 0.07 || v > 0.93 || knot < 0.11 ? 0.69 : 1.04;
      pixels.set(
        layer === 0
          ? rgb[tile].map((v) => Math.round(v * light))
          : layer === 1
            ? [245, tile === gold ? 125 : 207, tile === gold ? 184 : 0]
            : [128 + grain * 4, 128 + weave * 4, 255],
        (y * n + x) * 3,
      );
    }
  return sharp(pixels, { raw: { width: n, height: n, channels: 3 } })
    .png()
    .toBuffer();
}
function paint({ albedo }) {
  for (let i = 0; i < albedo.length; i += 3) {
    const r = albedo[i],
      g = albedo[i + 1],
      b = albedo[i + 2];
    if (g > r * 1.12 && b > r * 0.95)
      albedo.set(
        [r * 0.96 + 16, g * 1.11 + 11, b * 1.12 + 23].map((n) => Math.min(255, n)),
        i,
      );
    else albedo.set([25, 49, 49], i);
  }
}
// The generated knees and boot shafts converge into the cart poles.
// Lay the wraps on a continuous, tapered calf from ankle to breeches.
function dressLeg(body, patch, sign, side) {
  const bone = jointIndex.get('LowerLeg.' + side);
  const wraps = [
    [0.56, 0.049],
    [0.602, 0.063],
    [0.611, 0.064],
  ];
  for (let i = 0; i < 6; i++) {
    const y = 0.62 + 0.044 * i,
      r = 0.058 + 0.021 * Math.sin(i * 0.42);
    wraps.push(
      [y, r + 0.001],
      [y + 0.004, r + 0.009],
      [y + 0.011, r + 0.008],
      [y + 0.04, r + 0.005],
    );
  }
  wraps.push([0.896, 0.081], [0.904, 0.072]);
  const at = (y) => [sign * (0.169 + 0.008 * (0.93 - y)), y, 0.343 + 0.17 * (0.947 - y)];
  patch(linen, () =>
    loft(
      body,
      wraps.map(([y, r]) => [at(y), r, r * 1.025]),
      [0, 0, 1],
      () => [bone],
      24,
      ([x, y, z], a, i) => {
        const t = ramp(i, 0, 4) * ramp(i, wraps.length - 1, wraps.length - 4);
        return [x, y + t * (0.022 * Math.sin(a + (0.55 * i) / 4) + 0.003 * Math.cos(3 * a)), z];
      },
    ),
  );
  const knee = [
    [0.846, 0.056],
    [0.88, 0.064],
    [0.899, 0.079],
    [0.905, 0.087],
    [0.92, 0.089],
    [0.926, 0.083],
    [0.95, 0.091],
    [0.986, 0.092],
    [1.012, 0.077],
    [1.032, 0.053],
    [1.045, 0.019],
  ];
  patch(trousers, () =>
    loft(
      body,
      knee.map(([y, r]) => [at(y), r, 1.08 * r]),
      [0, 0, 1],
      () => [bone],
      24,
      ([x, y, z], a, i) => [x, y + 0.009 * Math.sin(3 * a + 0.26 * i) + 0.003 * Math.sin(6 * a), z],
    ),
  );
  patch(trousers, () =>
    tube(
      body,
      [sign * 0.127, 0.97, -0.032],
      [sign * 0.17, 0.969, 0.344],
      [0.095, 0.089],
      'UpperLeg.' + side,
      24,
    ),
  );
}

// Lay the cloth in a shallow valley between the thighs. The outer
// corners of the woven border fall back over the sides of the bench.
function tunic(body, patch) {
  const hips = jointIndex.get('Hips');
  const panel = (start, end, rows, flare) => {
    const hem = Array.from({ length: rows }, (_, i) => {
      const t = mix(start, end, i / (rows - 1));
      return [
        [0, 0.977, mix(-0.127, 0.356, t)],
        0.222 + 0.046 * ramp(t, 0, 0.65) + flare,
        0.101 + flare,
      ];
    });
    loft(
      body,
      hem,
      [0, 1, 0],
      () => [hips],
      56,
      ([x, , z], a, i) => {
        const t = mix(start, end, i / (rows - 1));
        const edge = ramp(Math.abs(x), 0.165, 0.267),
          top = ramp(Math.sin(a), -0.03, 0.46),
          lip = ramp(t, 0.87, 1);
        const height = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.52);
        const crease = 0.008 * Math.cos(a * 12 + 4 * t) + 0.005 * Math.sin(a * 7 - t * 9);
        return [
          x * (1 + 0.012 * Math.sin(5 * a + 11 * t)) - Math.sign(x) * flare * (1 - top) * 2,
          0.981 +
            (0.105 + flare * top) * height +
            top *
              (crease - 0.031 * Math.exp(-((x / 0.077) ** 2)) * ramp(t, 0.36, 1) - 0.021 * edge) -
            lip * (0.008 + 0.015 * edge) * top,
          z -
            (0.124 * edge + (0.119 + flare * 5) * (1 - top) + 0.013 * Math.cos(a * 6)) *
              ramp(t, 0.36, 1),
        ];
      },
      flare === 0,
    );
  };
  patch(cloth, () => panel(0, 0.976, 28, 0));
  patch(gold, () => panel(0.869, 0.984, 9, 0.006));
  patch(4, () => panel(0.982, 1, 3, 0.005));
  // The gathered waistband hides the transition between lap and chest.
  const torso = [
    [0.975, 0.171, 0.132],
    [1.046, 0.207, 0.158],
    [1.075, 0.207, 0.162],
    [1.104, 0.195, 0.161],
    [1.143, 0.189, 0.154],
    [1.15, 0.195, 0.159],
    [1.167, 0.203, 0.167],
    [1.205, 0.204, 0.174],
    [1.235, 0.209, 0.169],
    [1.343, 0.222, 0.174],
    [1.376, 0.224, 0.171],
    [1.433, 0.203, 0.142],
    [1.479, 0.167, 0.119],
    [1.495, 0.102, 0.093],
  ];
  const form = (rows) => rows.map(([y, w, d]) => [[0, y, 0.024], w, d]);
  const robe = (coord, a, i) => [
    coord[0] + 0.004 * Math.sin(7 * a + 0.32 * i),
    coord[1] + 0.005 * Math.sin(4 * a + 0.57 * i),
    coord[2] + 0.006 * Math.sin(9 * a + 0.34 * i) + 0.003 * Math.cos(15 * a - 0.5 * i),
  ];
  patch(cloth, () =>
    loft(
      body,
      form(torso),
      [0, 0, 1],
      (i) => [hips, jointIndex.get('Chest'), ramp(i, 5, 11)],
      40,
      robe,
    ),
  );
  const belt = (from, to, w, d, tile) =>
    patch(tile, () =>
      loft(
        body,
        form([
          [from, w, d],
          [to, w, d],
        ]),
        [0, 0, 1],
        () => [hips],
        36,
        ([x, y, z], a) => [x, y + 0.01 * Math.sin(a + 0.26), z],
        false,
      ),
    );
  belt(1.094, 1.155, 0.207, 0.17, 3);
  belt(1.098, 1.105, 0.209, 0.172, 4);
  belt(1.144, 1.152, 0.209, 0.172, 4);
  for (const sign of [-1, 1]) {
    const h = 1.135 + sign * 0.024;
    patch(gold, () => {
      tube(body, [-0.032, h, 0.2], [0.032, h, 0.2], 0.0045, 'Hips', 10);
      tube(body, [sign * 0.032, 1.111, 0.2], [sign * 0.032, 1.159, 0.2], 0.0045, 'Hips', 10);
    });
  }
  patch(4, () => tube(body, [0.012, 1.135, 0.203], [0.115, 1.118, 0.171], 0.013, 'Hips', 12));
  // Vertical braid from the brooch to the middle of the breast.
  const braid = [
    [1.267, 0.012, 0.192],
    [1.28, 0.021, 0.195],
    [1.349, 0.022, 0.201],
    [1.405, 0.022, 0.19],
    [1.437, 0.018, 0.17],
  ];
  patch(gold, () =>
    loft(
      body,
      braid.map(([y, w, z]) => [[-0.014, y, z], w, 0.005]),
      [0, 0, 1],
      () => [jointIndex.get('Chest')],
      14,
    ),
  );
}

function tailorSleeve(body, patch, side, s) {
  const grip = grips[side],
    joint = jointIndex.get('LowerArm.' + side);
  const shoulder = jointIndex.get('UpperArm.' + side);
  const cap = [
    [1.18, 0.047],
    [1.21, 0.087],
    [1.236, 0.088],
    [1.25, 0.079],
    [1.272, 0.089],
    [1.31, 0.09],
    [1.39, 0.081],
    [1.435, 0.063],
    [1.46, 0.038],
  ];
  patch(cloth, () =>
    loft(
      body,
      cap.map(([y, r]) => [
        [s * (0.224 - 0.078 * ramp(y, 1.25, 1.437)), y, -0.014 + 0.08 * ramp(y, 1.425, 1.18)],
        r,
        r,
      ]),
      [0, 0, 1],
      () => [shoulder],
      24,
    ),
  );
  const cuff = [grip[0] + s * 0.008, grip[1] - 0.017, grip[2] - 0.064];
  const profile = [
    [-0.018, 0.034],
    [0.021, 0.067],
    [0.043, 0.079],
    [0.066, 0.084],
    [0.128, 0.085],
    [0.19, 0.081],
    [0.216, 0.081],
    [0.222, 0.087],
    [0.248, 0.082],
    [0.253, 0.074],
    [0.269, 0.078],
    [0.318, 0.067],
    [0.329, 0.062],
    [0.349, 0.05],
    [0.361, 0.042],
  ];
  const path = (z) => [
    mix(0.245 * s, cuff[0], ramp(z, 0.08, cuff[2])),
    cuff[1] - 0.029 + 0.029 * ramp(z, 0.105, cuff[2]),
    z,
  ];
  patch(cloth, () =>
    loft(
      body,
      profile.map(([z, r]) => [path(z), r, r * 1.01]),
      [0, 1, 0],
      () => [joint],
      24,
      ([x, y, z], a, i) => [
        x + 0.003 * Math.cos(a * 3 + i),
        y + 0.004 * Math.sin(3 * a + 0.72 * i),
        z + 0.009 * Math.sin(a + i * 0.33),
      ],
    ),
  );
  const ring = (tile, d, e, r1, r2) =>
    patch(tile, () =>
      tube(body, path(cuff[2] + d), path(cuff[2] + e), [r1, r2], 'LowerArm.' + side, 24),
    );
  ring(3, -0.06, 0, 0.063, 0.042);
  ring(4, -0.06, -0.051, 0.065, 0.063);
  ring(4, -0.012, -0.005, 0.047, 0.046);
}

function mend(body, patch) {
  patch(1, () => ellipsoid(body, [0, 1.535, 0.04], [0.097, 0.106, 0.094], 'Neck', 24, 14));
  patch(mantle, () => {
    ellipsoid(body, [0, 1.464, 0.013], [0.176, 0.083, 0.153], 'Chest', 26, 14);
    ellipsoid(body, [-0.031, 1.422, 0.144], [0.112, 0.065, 0.057], 'Chest', 26, 14);
  });
  // Twin bronze bosses and a dark pin over the source clasp.
  for (const side of [-1, 1]) {
    const pos = [-0.034 + side * 0.023, 1.434, 0.194];
    patch(4, () => ellipsoid(body, pos, [0.034, 0.034, 0.014], 'Chest', 22, 10));
    patch(gold, () =>
      ellipsoid(body, [pos[0], pos[1], 0.205], [0.029, 0.029, 0.01], 'Chest', 22, 10),
    );
    patch(4, () => ellipsoid(body, [pos[0], pos[1], 0.214], [0.014, 0.014, 0.006], 'Chest', 18, 8));
  }
  patch(gold, () => tube(body, [-0.061, 1.434, 0.22], [-0.007, 1.434, 0.22], 0.005, 'Chest', 14));
  tunic(body, patch);
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    dressLeg(body, patch, s, side);
    tailorSleeve(body, patch, side, s);
  }
  addDriverHands(body, patch, grips);
}
await importSeatedWarrior({
  sha256: '391cde18ea68d482a72c8081b411025e8b715423cae3564e224ed48b61ecdf77',
  name: 'Cart Driver',
  output: 'cart-driver.glb',
  role: 'driver',
  equipment: {},
  infantryFile: 'green-pike.glb',
  fitHead(body, x, y, z) {
    const turn = fitHead(body, x, y, z, 0, 0);
    const [u, v, w] = body.positions.splice(-3);
    const c = Math.cos(0.29),
      s = Math.sin(0.29);
    const rotate = (a, b, d) => [c * a + s * d, b, -s * a + c * d];
    const [X, Y, Z] = rotate(u, v, w);
    body.positions.push(
      X * 1.025,
      1.585 + Y * 1.043 + 0.089 * Z - 0.049 * ramp(Z, -0.047, -0.134) * ramp(Y, 0.079, -0.04),
      0.057 - 0.088 * Y + Z * (1 - 0.23 * ramp(Z, -0.066, -0.15)),
    );
    return (...n) => rotate(...turn(...n));
  },
  fitBoot(body, x, y, z, mirror) {
    const sign = mirror ? 1 : -1;
    return fitBoot(body, x, y, z, mirror, (X, Y, Z) => [
      X - sign * 0.191,
      Y + 0.271 - 0.033 * (Z - 0.045),
      0.395 + 0.87 * (Z - 0.012),
    ]);
  },
  keep: (kind, x, y, z) => keep(kind, x, y, z) && (kind === 'head' || y < 0.132),
  mend,
  patchAtlas,
  paint,
  prepare,
  partAt: () => 'Body',
  world,
  pivots,
  skinWeights,
  fitClip,
  claspPoint: [2, 91, 11],
});
