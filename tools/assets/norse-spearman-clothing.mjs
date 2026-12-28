export const spearmanClothingMaterials = {
  Homespun: { color: [0.53, 0.382, 0.272], texture: true },
  WornWool: { color: [0.055, 0.169, 0.18], texture: true, doubleSided: true },
  DarkTrousers: { color: [0.219, 0.174, 0.128], texture: true },
  WrapLinen: { color: [0.57, 0.415, 0.245], texture: true },
  BraidOchre: { color: [0.95, 0.49, 0.096], texture: true, doubleSided: true },
  BraidInk: { color: [0.21, 0.1, 0.05], roughness: 0.9 },
  Harness: { color: [0.19, 0.084, 0.034], texture: true },
  CutLeather: { color: [0.33, 0.173, 0.081], texture: true },
  BootLeather: { color: [0.207, 0.115, 0.06], texture: true },
  BurnishedBrass: { color: [0.72, 0.45, 0.16], roughness: 0.44, metallic: 0.37 },
};

const TAU = Math.PI * 2;

function weavePosition([y, width, depth, forward, gather], angle, lift = 0) {
  const x = Math.cos(angle);
  const z = Math.sin(angle);
  const ridge =
    gather * (0.56 * Math.cos(angle * 10 + y * 3) + 0.44 * Math.sin(angle * 16 - y * 2));
  return [(width + lift + ridge) * x, y + ridge * 0.33, forward + (depth + lift + ridge) * z];
}

function clothRings(primitive, rings, joint, adjacent, { skinRings }, lift = 0) {
  const sides = 96;
  skinRings(
    primitive,
    rings.map((section) =>
      Array.from({ length: sides }, (_, index) =>
        weavePosition(section, (index / sides) * TAU, lift),
      ),
    ),
    joint,
    adjacent,
    rings.map((ring) => ring[5]),
  );
}

function ribbon(primitive, stations, joint, { vertex }, adjacent = null, weight = 0) {
  const start = primitive.positions.length / 3;
  for (const [index, [left, right]] of stations.entries()) {
    const next = stations[Math.min(index + 1, stations.length - 1)][0];
    const previous = stations[Math.max(index - 1, 0)][0];
    const across = right.map((component, axis) => component - left[axis]);
    const along = next.map((component, axis) => component - previous[axis]);
    const normal = [
      along[1] * across[2] - along[2] * across[1],
      along[2] * across[0] - along[0] * across[2],
      along[0] * across[1] - along[1] * across[0],
    ];
    const blend = typeof weight === 'function' ? weight(index) : weight;
    vertex(primitive, left, normal, [0, index / 3], joint, adjacent, blend);
    vertex(primitive, right, normal, [1, index / 3], joint, adjacent, blend);
    if (!index) continue;
    const a = start + (index - 1) * 2;
    primitive.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

function sculptTunic(part, geometry) {
  const { tube, ellipsoid } = geometry;
  const linen = part('Homespun');
  const trim = part('BraidOchre');
  const ink = part('BraidInk');
  const belt = part('Harness');
  const strapEdge = part('CutLeather');
  const gold = part('BurnishedBrass');

  const skirt = [
    [0.61, 0.372, 0.238, 0.01, 0.024, 0],
    [0.625, 0.386, 0.253, 0.011, 0.026, 0],
    [0.678, 0.373, 0.246, 0.01, 0.027, 0],
    [0.7, 0.365, 0.241, 0.01, 0.026, 0],
    [0.784, 0.344, 0.223, 0.01, 0.027, 0],
    [0.87, 0.314, 0.206, 0.012, 0.026, 0.08],
    [0.949, 0.268, 0.185, 0.009, 0.021, 0.13],
    [1.01, 0.246, 0.162, 0.009, 0.012, 0.2],
  ];
  clothRings(linen, skirt, 'Hips', 'Spine', geometry);
  clothRings(trim, [skirt[1], skirt[2]], 'Hips', 'Spine', geometry, 0.003);
  const border = (t, a) =>
    weavePosition(
      skirt[1].map((v, i) => v + (skirt[2][i] - v) * t),
      a,
      0.005,
    );
  for (let i = 0; i < 96; i++) {
    tube(
      ink,
      border(i % 2 ? 0.76 : 0.22, (TAU * i) / 96),
      border(i % 2 ? 0.22 : 0.76, (TAU * (i + 1)) / 96),
      0.004,
      'Hips',
      5,
    );
  }
  clothRings(
    linen,
    [
      [0.972, 0.251, 0.174, 0.014, 0.018, 0],
      [1.02, 0.259, 0.181, 0.011, 0.025, 0.12],
      [1.041, 0.289, 0.202, 0.01, 0.022, 0.17],
      [1.083, 0.295, 0.201, 0.01, 0.023, 0.2],
      [1.137, 0.275, 0.186, 0.008, 0.017, 0.33],
      [1.226, 0.288, 0.201, 0.013, 0.01, 0.48],
      [1.315, 0.322, 0.217, 0.012, 0.014, 0.63],
      [1.397, 0.364, 0.223, 0.002, 0.012, 0.83],
      [1.476, 0.36, 0.191, -0.006, 0.01, 1],
      [1.533, 0.27, 0.144, -0.011, 0.005, 1],
      [1.575, 0.11, 0.109, 0.002, 0.005, 1],
    ],
    'Spine',
    'Chest',
    geometry,
  );

  // Embroidered keyhole neckline sits behind the pin of the cloak.
  for (const [surface, w, z] of [
    [ink, 0.052, 0],
    [trim, 0.037, 0.004],
  ]) {
    ribbon(
      surface,
      [
        [1.192, 0.229],
        [1.32, 0.246],
        [1.46, 0.225],
        [1.507, 0.195],
        [1.55, 0.153],
      ].map(([y, d]) => [
        [w, y, d + z],
        [-w, y, d + z],
      ]),
      'Chest',
      geometry,
    );
  }
  // Woven collar and two rows of crossed leather lacing at the throat.
  clothRings(
    trim,
    [
      [1.512, 0.303, 0.188, -0.01, 0.002, 0],
      [1.529, 0.304, 0.177, -0.009, 0.002, 0],
      [1.565, 0.186, 0.145, 0, 0.003, 0],
      [1.574, 0.134, 0.129, 0, 0.002, 0],
    ],
    'Chest',
    null,
    geometry,
  );
  for (const sign of [-1, 1]) {
    tube(ink, [sign * 0.026, 1.473, 0.229], [-sign * 0.026, 1.42, 0.249], 0.005, 'Chest', 6);
    tube(ink, [sign * 0.026, 1.42, 0.249], [-sign * 0.026, 1.365, 0.254], 0.005, 'Chest', 6);
  }
  for (const sign of [-1, 1])
    tube(ink, [sign * 0.026, 1.215, 0.238], [-sign * 0.026, 1.306, 0.252], 0.004, 'Chest', 6);
  clothRings(
    belt,
    [
      [0.93, 0.285, 0.201, 0.013, 0.003],
      [0.939, 0.299, 0.215, 0.013, 0.003],
      [1.013, 0.294, 0.215, 0.013, 0.003],
      [1.025, 0.277, 0.192, 0.013, 0.003],
    ],
    'Hips',
    null,
    geometry,
  );
  for (const y of [0.943, 1.003])
    clothRings(
      strapEdge,
      [
        [y, 0.298, 0.216, 0.013, 0.003],
        [y + 0.006, 0.298, 0.216, 0.013, 0.003],
      ],
      'Hips',
      null,
      geometry,
      0.001,
    );
  for (let i = 0; i < 20; i++) {
    const corner = (a) => [
      0.063 * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6,
      0.976 + 0.047 * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.6,
      0.241,
    ];
    tube(gold, corner((TAU * i) / 20), corner((TAU * (i + 1)) / 20), 0.01, 'Hips', 8);
  }
  tube(gold, [-0.06, 0.976, 0.249], [0.021, 0.976, 0.249], 0.007, 'Hips', 8);
  // A soft-sided satchel with a folded flap and button tab.
  function pouch(surface, rows) {
    geometry.skinRings(
      surface,
      rows.map(([y, w, d, z]) =>
        Array.from({ length: 24 }, (_, i) => {
          const a = (i * TAU) / 24;
          const x = w * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6;
          return [0.254 + x + (0.95 - y) * 0.31, y + x * 0.18, z - x * 0.59 + d * Math.sin(a)];
        }),
      ),
      'Hips',
    );
  }
  pouch(belt, [
    [0.747, 0.04, 0.014, 0.182],
    [0.76, 0.079, 0.049, 0.186],
    [0.785, 0.092, 0.055, 0.189],
    [0.906, 0.085, 0.059, 0.177],
    [0.927, 0.077, 0.045, 0.168],
  ]);
  pouch(strapEdge, [
    [0.846, 0.069, 0.028, 0.224],
    [0.862, 0.089, 0.036, 0.221],
    [0.917, 0.086, 0.05, 0.197],
    [0.932, 0.077, 0.042, 0.167],
    [0.937, 0.067, 0.013, 0.158],
  ]);
  pouch(belt, [
    [0.814, 0.014, 0.006, 0.252],
    [0.827, 0.019, 0.011, 0.257],
    [0.891, 0.018, 0.009, 0.253],
  ]);
  ellipsoid(gold, [0.29, 0.847, 0.268], [0.013, 0.014, 0.008], 'Hips', 10, 6);
  for (const x of [0.12, 0.17])
    ellipsoid(gold, [x, 0.977, 0.237 - x * x * 1.35], [0.008, 0.008, 0.008], 'Hips', 8, 5);
}

function sculptMantle(part, { skinRings, vertex, ellipsoid, tube, region }) {
  const wool = part('WornWool'),
    gold = part('BurnishedBrass'),
    ink = part('BraidInk');
  const mantle = [wool, gold, ink].map((p) => region(p, 'mantle'));
  // Folds converge under the throat pin and open over both sleeves.
  const stations = [
    [1.276, 0.445, 0.282, 0.104],
    [1.288, 0.466, 0.299, 0.1],
    [1.32, 0.461, 0.301, 0.09],
    [1.365, 0.451, 0.295, 0.067],
    [1.38, 0.45, 0.297, 0.084],
    [1.421, 0.442, 0.291, 0.052],
    [1.462, 0.438, 0.284, 0.022],
    [1.476, 0.427, 0.263, 0.018],
    [1.509, 0.394, 0.258, -0.01],
    [1.54, 0.362, 0.245, -0.031],
    [1.574, 0.3, 0.229, -0.047],
    [1.599, 0.228, 0.191, -0.055],
    [1.59, 0.166, 0.142, -0.058],
    [1.535, 0.106, 0.109, -0.045],
  ];
  skinRings(
    wool,
    stations.map(([y, rx, rz, rise], row) =>
      Array.from({ length: 96 }, (_, i) => {
        const a = (TAU * i) / 96,
          x = Math.cos(a),
          z = Math.sin(a);
        const pinch = Math.max(z, 0) ** 5;
        const fold = 0.009 * Math.cos(8 * a + row * 0.2) + 0.006 * Math.sin(13 * a - row * 0.15);
        return [
          (rx + fold) * x,
          y + rise * pinch + 0.028 * x + fold - 0.032 * Math.max(0, -z),
          (rz + fold) * z - 0.026 - 0.018 * pinch,
        ];
      }),
    ),
    'Chest',
  );
  // Open, scalloped back panel. The hem follows the hips, the yoke the chest.
  const columns = 48;
  const start = wool.positions.length / 3;
  const fall = (u, v) => {
    const a = u * 2.13;
    const pleat =
      (0.026 * Math.cos(17 * u + v) + 0.015 * Math.sin(30 * u - 2 * v)) * (1.16 - 0.64 * v);
    return [
      Math.sin(a) * (0.405 - 0.051 * v + pleat) + 0.032 * (1 - v),
      0.455 + v * 1.045 + (1 - v) * (0.193 * u * u + pleat) + 0.023 * u,
      -(0.27 - 0.081 * v + pleat) * Math.cos(a) - 0.165 + 0.102 * v,
    ];
  };
  for (let j = 0; j <= 10; j++) {
    const v = j / 10;
    for (let i = 0; i <= columns; i++) {
      const u = (i / columns) * 2 - 1;
      const p = fall(u, v),
        before = fall(u - 0.003, v),
        after = fall(u + 0.003, v);
      vertex(
        wool,
        p,
        [after[2] - before[2], 0.0004, before[0] - after[0]],
        [u, v],
        'Hips',
        'Chest',
        v * v,
      );
      if (!i || !j) continue;
      const k = start + j * (columns + 1) + i;
      wool.indices.push(k - 1, k, k - columns - 1, k - 1, k - columns - 1, k - columns - 2);
    }
  }
  for (const [surface, r, z] of [
    [ink, 0.078, 0.272],
    [gold, 0.069, 0.287],
    [ink, 0.047, 0.3],
    [gold, 0.035, 0.309],
  ]) {
    ellipsoid(surface, [0.025, 1.377, z], [r, r * 0.9, 0.02], 'Chest', 24, 10);
  }
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8;
    ellipsoid(
      gold,
      [0.025 + 0.051 * Math.cos(a), 1.377 + 0.045 * Math.sin(a), 0.307],
      [0.007, 0.007, 0.007],
      'Chest',
      8,
      4,
    );
  }
  tube(gold, [-0.047, 1.363, 0.322], [0.09, 1.399, 0.322], 0.006, 'Chest', 8);
  for (const done of mantle) done();
}

function sculptLegs(part, geometry) {
  const { limbLoft, skinRings } = geometry;
  const trousers = part('DarkTrousers');
  const boots = part('BootLeather');
  const sole = part('Harness');
  const wrap = part('WrapLinen');
  for (const [side, x] of [
    ['L', -0.14],
    ['R', 0.14],
  ]) {
    const thigh = `UpperLeg.${side}`;
    const calf = `LowerLeg.${side}`;
    const foot = `Foot.${side}`;
    const leg = [
      [[x, 0.14, 0.005], 0.076, 0.075, 1],
      [[x, 0.24, 0.004], 0.082, 0.086, 1],
      [[x, 0.35, -0.003], 0.092, 0.095, 1],
      [[x, 0.404, 0.008], 0.099, 0.103, 0.98],
      [[x, 0.427, 0.014], 0.128, 0.128, 0.95],
      [[x, 0.454, 0.023], 0.138, 0.132, 0.9],
      [[x, 0.48, 0.023], 0.125, 0.122, 0.7],
      [[x, 0.528, 0.021], 0.134, 0.14, 0.39],
      [[x, 0.59, -0.012], 0.117, 0.124, 0.1],
      [[x * 0.94, 0.656, -0.015], 0.094, 0.09, 0.04],
      [[x * 0.8, 0.72, 0], 0.065, 0.061, 0],
    ];
    limbLoft(trousers, leg, 18, thigh, calf);
    const shoe = [
      [[x, 0, 0.073], 0.002, 0.002],
      [[x, 0, 0.073], 0.096, 0.158],
      [[x, 0.021, 0.077], 0.115, 0.181],
      [[x, 0.037, 0.078], 0.115, 0.179],
      [[x, 0.065, 0.07], 0.109, 0.168],
      [[x, 0.095, 0.044], 0.102, 0.137, 0.06],
      [[x, 0.128, 0.02], 0.096, 0.104, 0.13],
      [[x, 0.16, 0.001], 0.084, 0.087, 0.29],
      [[x, 0.184, 0.003], 0.074, 0.071, 0.92],
      [[x, 0.217, 0], 0.063, 0.064, 1],
    ];
    limbLoft(sole, shoe.slice(0, 4), 28, foot, calf, [0, 1, 0]);
    limbLoft(boots, shoe.slice(3), 28, foot, calf, [0, 1, 0]);
    limbLoft(
      wrap,
      [
        [[x, 0.148, 0], 0.086, 0.089],
        [[x, 0.279, 0], 0.098, 0.101],
        [[x, 0.417, 0.005], 0.11, 0.113],
      ],
      24,
      calf,
    );
    for (let coil = 0; coil < 7; coil++) {
      const bottom = 0.153 + coil * 0.037;
      const radius = 0.094 + coil * 0.0049;
      const rings = [
        [0, 0],
        [0.011, 0.009],
        [0.026, 0],
        [0.05, -0.005],
      ].map(([dy, dr]) =>
        Array.from({ length: 16 }, (_, sample) => {
          const a = (sample / 16) * TAU;
          return [
            x + (radius + dr) * Math.cos(a),
            bottom + dy + 0.019 * Math.sin(a + coil * 0.39 + (side === 'R' ? 0.5 : -0.8)),
            (radius + dr + 0.003) * Math.sin(a),
          ];
        }),
      );
      skinRings(wrap, rings, calf, null, []);
    }
  }
}

// Shape the back of the hand, then sweep each finger around the shaft.
// The cross section turns at every joint to keep the knuckles rounded and
// the finger pads flat against the wood. All coordinates are relative to the grip.
function sculptGrip(skin, hand, skinRings, sign) {
  const start = skin.positions.length;
  const palm = [
    [-0.079, 0.023, 0.017, -0.018, 0.013],
    [-0.063, 0.032, 0.039, -0.023, 0.025],
    [-0.034, 0.027, 0.049, -0.025, 0.034],
    [0.012, 0.014, 0.061, -0.03, 0.04],
    [0.046, 0.009, 0.063, -0.031, 0.045],
    [0.064, 0.004, 0.059, -0.032, 0.039],
    [0.078, -0.006, 0.044, -0.026, 0.026],
    [0.084, -0.015, 0.016, -0.022, 0.01],
  ];
  skinRings(
    skin,
    palm.map(([y, x, rx, z, rz]) =>
      Array.from({ length: 24 }, (_, j) => {
        const a = (2 * Math.PI * j) / 24;
        return [0.68 + x + rx * Math.cos(a), 1.16 + y, z + rz * Math.sin(a)];
      }),
    ),
    hand,
  );
  function digit(rows) {
    skinRings(
      skin,
      rows.map(([x, y, z, r, h], index) => {
        const prev = rows[Math.max(0, index - 1)],
          next = rows[Math.min(index + 1, rows.length - 1)];
        const dx = next[0] - prev[0],
          dz = next[2] - prev[2],
          dy = next[1] - prev[1];
        const length = Math.hypot(dx, dy, dz),
          horizontal = Math.hypot(dx, dz);
        const nx = dz / horizontal,
          nz = -dx / horizontal;
        return Array.from({ length: 10 }, (_, j) => {
          const a = (2 * Math.PI * j) / 10,
            across = Math.cos(a) * r,
            rise = Math.sin(a) * h;
          return [
            0.68 + x + nx * across - (nz * dy * rise) / length,
            1.16 + y - (horizontal * rise) / length,
            z + nz * across + (nx * dy * rise) / length,
          ];
        });
      }),
      hand,
    );
  }
  for (const [y, x, size] of [
    [0.055, 0, 1],
    [0.016, 0.002, 1.04],
    [-0.022, 0, 0.95],
    [-0.055, -0.004, 0.81],
  ]) {
    const r = 0.021 * size;
    digit([
      [0.037 + x, y - 0.007, -0.044, r * 0.86, r],
      [0.051 + x, y, -0.019, r * 1.12, r * 1.04],
      [0.055 + x, y + 0.003, 0.003, r * 1.12, r * 1.08],
      [0.044 + x, y + 0.002, 0.027, r * 0.89, r * 0.91],
      [0.029 + x, y - 0.002, 0.042, r * 1.13, r * 1.03],
      [0.014 + x, y - 0.005, 0.046, r * 0.91, r * 0.89],
      [-0.008, y - 0.007, 0.046, r * 0.88, r * 0.86],
      [-0.025, y - 0.01, 0.036, r * 0.86, r * 0.86],
      [-0.034, y - 0.011, 0.022, r * 0.79, r * 0.77],
      [-0.036, y - 0.011, 0.012, r * 0.45, r * 0.51],
      [-0.036, y - 0.011, 0.009, 0.002, 0.002],
    ]);
  }
  digit([
    [-0.018, 0.029, -0.045, 0.031, 0.037],
    [-0.039, 0.052, -0.025, 0.033, 0.038],
    [-0.051, 0.066, 0.003, 0.027, 0.029],
    [-0.049, 0.067, 0.038, 0.028, 0.028],
    [-0.034, 0.059, 0.059, 0.026, 0.027],
    [-0.014, 0.04, 0.073, 0.021, 0.023],
    [0.006, 0.03, 0.075, 0.018, 0.017],
    [0.012, 0.026, 0.071, 0.008, 0.008],
    [0.014, 0.025, 0.068, 0.002, 0.002],
  ]);
  // Rotate around the staff, keeping the thumb over the index finger
  // and the heel of the palm in line with the wrist.
  const c = Math.cos(0.69),
    s = Math.sin(0.69);
  for (let i = start; i < skin.positions.length; i += 3) {
    for (const buffer of [skin.positions, skin.normals]) {
      const center = buffer === skin.positions ? 0.68 : 0;
      const x = buffer[i] - center,
        z = buffer[i + 2];
      buffer[i] = sign * (center + x * c + z * s);
      buffer[i + 2] = z * c - x * s;
    }
  }
}

function sculptArms(part, { limbLoft, skinRings }) {
  const linen = part('Homespun');
  const trim = part('BraidOchre');
  const skin = part('Skin');
  const bracer = part('Harness');
  const edge = part('CutLeather');
  for (const [side, sign] of [
    ['L', -1],
    ['R', 1],
  ]) {
    const upper = `UpperArm.${side}`;
    const lower = `LowerArm.${side}`;
    const hand = `Hand.${side}`;
    const arm = (primitive, rows, joint, adjacent) => {
      if (primitive !== skin) {
        limbLoft(
          primitive,
          rows.map(([x, y, z, width, depth, mix]) => {
            const cuff = joint === lower;
            const size = cuff ? 0.87 : 0.91;
            const shortened = cuff ? 0 : Math.max(0, x - 0.35) * 0.25;
            return [[(x - shortened) * sign, y + shortened, z], width * size, depth * size, mix];
          }),
          28,
          joint,
          adjacent,
        );
        return;
      }
      // The long ridges turn around the radius toward the thumb. Keep the
      // smaller vein in the surface so it deforms with the elbow blend.
      const rings = rows.map(([x, y, z, width, depth], index) =>
        Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * TAU;
          const t = Math.max(0, Math.min(1, (index - 3) / 6));
          const flex = Math.sin(Math.PI * t);
          const surface = sign > 0 ? a : Math.PI - a;
          const ridgeAt = (angle, spread) =>
            Math.exp(-((Math.sin((surface - angle) / 2) / spread) ** 2));
          const extensor = 0.007 * ridgeAt(2.45 - 0.64 * t, 0.24);
          const vein = 0.004 * ridgeAt(2.96 - 0.8 * t + 0.07 * Math.sin(t * 7), 0.065);
          const tendon = 0.0045 * ridgeAt(2.11 - 0.46 * t, 0.09);
          const biceps = Math.max(0, 1 - Math.abs(index - 2) / 2);
          const ridge =
            flex *
              (extensor +
                vein +
                tendon -
                0.004 * ridgeAt(2.74 - 0.66 * t, 0.1) +
                0.003 * Math.sin(3 * surface + t)) +
            biceps * (0.006 * ridgeAt(1.42, 0.35) - 0.005 * ridgeAt(2.12, 0.14));
          const across = (width * 0.83 + ridge) * Math.cos(a);
          return [
            sign * x - 0.713 * across,
            y - 0.701 * sign * across,
            z + (depth * 0.88 + ridge) * Math.sin(a),
          ];
        }),
      );
      skinRings(
        primitive,
        rings,
        joint,
        adjacent,
        rows.map((row) => row[5]),
      );
    };
    arm(
      linen,
      [
        [0.245, 1.493, -0.018, 0.06, 0.09, 0],
        [0.292, 1.483, -0.013, 0.09, 0.105, 0],
        [0.35, 1.457, -0.006, 0.108, 0.113, 0],
        [0.415, 1.412, 0.004, 0.101, 0.105, 0.1],
        [0.446, 1.391, 0.008, 0.101, 0.103, 0.11],
        [0.465, 1.379, 0.008, 0.097, 0.097, 0.18],
        [0.469, 1.373, 0.008, 0.072, 0.071, 0.14],
        [0.46, 1.377, 0.007, 0.053, 0.053, 0.1],
      ],
      upper,
      lower,
    );
    arm(
      trim,
      [
        [0.437, 1.399, 0.008, 0.104, 0.107, 0.1],
        [0.453, 1.387, 0.008, 0.103, 0.104, 0.13],
      ],
      upper,
      lower,
    );
    // Offset biceps, elbow and extensor ridge. The outside contour peaks
    // just below the joint, while the underside runs into a narrow wrist.
    arm(
      skin,
      [
        [0.407, 1.432, 0, 0.064, 0.072, 0],
        [0.45, 1.39, 0.007, 0.084, 0.085, 0.05],
        [0.479, 1.364, 0.016, 0.084, 0.089, 0.18],
        [0.501, 1.345, 0.009, 0.072, 0.073, 0.43],
        [0.514, 1.328, -0.002, 0.061, 0.065, 0.79],
        [0.534, 1.313, 0.002, 0.074, 0.075, 0.92],
        [0.551, 1.296, 0.008, 0.075, 0.075, 1],
        [0.576, 1.267, 0.012, 0.071, 0.074, 1],
        [0.599, 1.246, 0.008, 0.061, 0.064, 1],
        [0.624, 1.217, 0.004, 0.05, 0.053, 1],
        [0.654, 1.182, -0.004, 0.05, 0.05, 1],
        [0.68, 1.16, -0.009, 0.042, 0.039, 1],
      ],
      upper,
      lower,
    );
    arm(
      bracer,
      [
        [0.59, 1.256, 0.008, 0.067, 0.069, 0],
        [0.594, 1.25, 0.007, 0.071, 0.072, 0],
        [0.621, 1.224, 0.001, 0.058, 0.061, 0.19],
        [0.632, 1.213, -0.004, 0.052, 0.056, 0.26],
      ],
      lower,
      hand,
    );
    arm(
      edge,
      [
        [0.598, 1.247, 0.007, 0.071, 0.073, 0.01],
        [0.604, 1.24, 0.006, 0.068, 0.07, 0.05],
      ],
      lower,
      hand,
    );
    // The finish pass reconciles mirrored winding with the reflected normals.
    sculptGrip(skin, hand, skinRings, sign);
  }
}

export function sculptSpearmanClothing(part, geometry) {
  sculptLegs(part, geometry);
  sculptTunic(part, geometry);
  sculptArms(part, geometry);
  // Leather quiver strap visible across an archer's uncovered tunic.
  const strap = part('Harness');
  const endStrap = geometry.region(strap, 'strap');
  const route = [
    [-0.293, 1.542, -0.035],
    [-0.29, 1.528, 0.12],
    [-0.24, 1.47, 0.19],
    [-0.18, 1.417, 0.222],
    [-0.104, 1.346, 0.243],
    [-0.042, 1.286, 0.258],
    [0.061, 1.195, 0.25],
    [0.148, 1.113, 0.214],
    [0.22, 1.043, 0.159],
    [0.249, 1.005, 0.106],
  ];
  ribbon(
    strap,
    route.map(([x, y, z]) => [
      [x - 0.032, y - 0.023, z],
      [x + 0.032, y + 0.023, z],
    ]),
    'Chest',
    geometry,
    'Spine',
    // Match the tunic weights as the shoulder turns into the draw.
    (index) => Math.max(0, Math.min(1, (1.48 - route[index][1]) / 0.5)),
  );
  endStrap();
  sculptMantle(part, geometry);
}
