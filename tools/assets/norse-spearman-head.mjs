// Original Reed spearman head. All surfaces are part of the skinned Body mesh.
// Coordinates are in the shared WarriorRig bind pose: Y up, face toward +Z.

export const spearmanHeadMaterials = {
  SpearHairShadow: { color: [0.197, 0.071, 0.021], roughness: 0.9 },
  SpearHair: { color: [0.465, 0.204, 0.061], roughness: 0.86 },
  SpearEyeSocket: { color: [0.11, 0.067, 0.045], roughness: 1 },
  SpearEyeWhite: { color: [0.57, 0.51, 0.405], roughness: 0.94 },
  SpearIris: { color: [0.164, 0.274, 0.253], roughness: 0.75 },
  SpearPupil: { color: [0.017, 0.014, 0.013], roughness: 0.75 },
  SpearLid: { color: [0.616, 0.255, 0.14], roughness: 0.91 },
  SpearLips: { color: [0.36, 0.18, 0.13], roughness: 0.98 },
  SpearIron: { color: [0.32, 0.343, 0.39], roughness: 0.43, metallic: 0.39 },
  SpearIronDark: { color: [0.07, 0.078, 0.084], roughness: 0.67, metallic: 0.72 },
  SpearIronEdge: { color: [0.51, 0.48, 0.445], roughness: 0.46, metallic: 0.44 },
  SpearIronRivet: { color: [0.85, 0.69, 0.42], roughness: 0.39, metallic: 0.43 },
};

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, n) => [a[0] * n, a[1] * n, a[2] * n];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));

// A continuous facial surface. Ring height rises from chin to forehead; the
// side contour, cheekbone, eye hollow, brow, and nose are all in this topology.
function facialRings(skinRings, primitive, culture, faction) {
  const frankish = culture === 'frankish';
  const hill = faction === 'hill';
  const profiles = [
    [1.546, 0.051, 0.071, 0.028],
    [1.559, 0.076, 0.088, 0.026],
    [1.583, 0.096, 0.108, 0.025],
    [1.612, 0.117, 0.125, 0.021],
    [1.64, 0.132, 0.139, 0.018],
    [1.652, 0.137, 0.14, 0.017],
    [1.659, 0.141, 0.142, 0.016],
    [1.666, 0.145, 0.143, 0.014],
    [1.677, 0.149, 0.145, 0.012],
    [1.689, 0.151, 0.144, 0.009],
    [1.695, 0.152, 0.142, 0.008],
    [1.699, 0.152, 0.141, 0.007],
    [1.703, 0.152, 0.14, 0.006],
    [1.709, 0.153, 0.138, 0.005],
    [1.718, 0.152, 0.135, 0.004],
    [1.727, 0.151, 0.133, 0.004],
    [1.737, 0.15, 0.139, 0.003],
    [1.747, 0.149, 0.141, 0.002],
    [1.769, 0.146, 0.142, -0.001],
    [1.792, 0.135, 0.133, -0.004],
    [1.817, 0.113, 0.114, -0.007],
    [1.836, 0.073, 0.077, -0.009],
    [1.842, 0.024, 0.026, -0.009],
  ];
  const columns = 112;
  const gaussian = (x, mean, width) => Math.exp(-(((x - mean) / width) ** 2));
  const rings = profiles.map(([y, width, depth, forward]) =>
    Array.from({ length: columns }, (_, column) => {
      const angle = (column / columns) * Math.PI * 2;
      const x = width * (frankish ? (hill ? 1.025 : 0.96) : hill ? 1.025 : 1) * Math.cos(angle);
      const front = Math.max(0, Math.sin(angle));
      const cheek =
        (frankish ? 0.015 : hill ? 0.024 : 0.021) *
        gaussian(Math.abs(x), 0.098, 0.036) *
        gaussian(y, 1.683, 0.019);
      const socket = -0.017 * gaussian(Math.abs(x), 0.063, 0.038) * gaussian(y, 1.714, 0.014);
      const brow =
        0.021 *
        gaussian(Math.abs(x), 0.059, 0.046) *
        gaussian(y, 1.731 + Math.abs(x) * 0.103, 0.016);
      // A shallow crescent under the eye is cut into the same skin as
      // the cheek. The ends fade out before meeting the temple or nose.
      const orbit = gaussian(Math.abs(x), 0.065, 0.036);
      const hollow = 1.695 + 4 * (Math.abs(x) - 0.062) ** 2;
      const lowerLid =
        orbit * (0.01 * gaussian(y, hollow + 0.006, 0.006) - 0.004 * gaussian(y, hollow, 0.003));
      const noseBridge =
        (frankish ? 0.049 : hill ? 0.061 : 0.057) *
          gaussian(x, 0, frankish ? 0.023 : 0.026) *
          gaussian(y, 1.695, 0.065) +
        0.019 * gaussian(x, 0, 0.033) * gaussian(y, 1.664, 0.015);
      const noseWing = 0.023 * gaussian(Math.abs(x), 0.029, 0.015) * gaussian(y, 1.659, 0.011);
      const lip = 0.007 * gaussian(x, 0, 0.044) * gaussian(y, 1.626, 0.013);
      const chin = 0.012 * gaussian(x, 0, 0.061) * gaussian(y, 1.587, 0.025);
      return [
        x,
        y,
        forward +
          depth * Math.sin(angle) +
          0.017 * front * gaussian(Math.abs(x), 0.104, 0.04) * gaussian(y, 1.67, 0.038) +
          front * (cheek + lowerLid + socket + brow + noseBridge + noseWing + lip + chin),
      ];
    }),
  );
  skinRings(primitive, rings, 'Head');
}

// An elliptical swept strand with an oval cross section that follows its own
// tangent. End sections taper to a real point instead of ending in a sphere.
function sweptLock(skinRings, primitive, centers, widths, depths, sides = 8) {
  const direction = unit(sub(centers.at(-1), centers[0]));
  const reference = Math.abs(direction[0]) > 0.61 ? [0, 1, 0] : [1, 0, 0];
  const rings = centers.map((center, row) => {
    const tangent = unit(
      sub(centers[Math.min(row + 1, centers.length - 1)], centers[Math.max(0, row - 1)]),
    );
    const side = unit(
      sub(reference, mul(tangent, reference[0] * tangent[0] + reference[1] * tangent[1])),
    );
    const front = unit(cross(side, tangent));
    return Array.from({ length: sides }, (_, column) => {
      const angle = (column / sides) * Math.PI * 2;
      return add(
        center,
        add(mul(side, Math.cos(angle) * widths[row]), mul(front, Math.sin(angle) * depths[row])),
      );
    });
  });
  skinRings(primitive, rings, 'Head');
}

// A curved almond inset with the iris and pupil clipped by both eyelids.
// This keeps the gaze fixed under the brow even in a three-quarter view.
function sculptEye(part, sign, vertex) {
  const center = 0.061;
  const half = 0.031;
  const aperture = sign > 0 ? 0.0061 : 0.0071;
  function patch(material, radius, depth) {
    const first = material.positions.length / 3;
    for (let i = 0; i <= 24; i++) {
      const u = i / 12 - 1;
      const x = center + u * radius;
      const t = (x - center) / half;
      const height = aperture * (1 - t * t);
      const cap = radius === half ? height : radius * Math.sqrt(Math.max(0, 1 - u * u));
      const axis = 1.712 + 0.003 * t;
      for (let j = 0; j <= 4; j++) {
        const dy = Math.min(height, cap) * (j / 2 - 1);
        const z = 0.143 - 0.01 * t - 0.005 * t * t - 24 * dy * dy;
        vertex(
          material,
          [sign * x, axis + dy, z + depth],
          [sign * (0.34 + 0.39 * t), dy * 45, 1],
          [i / 24, j / 4],
          'Head',
        );
        if (!i || !j) continue;
        const k = first + i * 5 + j;
        material.indices.push(k - 6, k - 1, k, k - 6, k, k - 5);
      }
    }
  }
  patch(part('SpearEyeWhite'), half, 0);
  patch(part('SpearIris'), 0.0105, 0.00055);
  patch(part('SpearPupil'), 0.0059, 0.0011);
}

export function sculptSpearmanHead(
  part,
  { ellipsoid, skinRings, limbLoft, vertex, region },
  { culture = 'norse', faction = 'reed' } = {},
) {
  const frankish = culture === 'frankish';
  const hill = faction === 'hill';
  const skin = part('Skin');
  const hairShadow = part('SpearHairShadow');
  const hair = part('SpearHair');
  const socket = part('SpearEyeSocket');
  const white = part('SpearEyeWhite');
  const lid = part('SpearLid');
  const lips = part('SpearLips');
  const iron = part('SpearIron');
  const ironDark = part('SpearIronDark');
  const edge = part('SpearIronEdge');
  const rivet = part('SpearIronRivet');

  // Neck eases into a jaw broad enough to carry the beard silhouette.
  limbLoft(
    skin,
    [
      [[0, 1.49, 0], 0.071, 0.076],
      [[0, 1.53, 0], 0.072, 0.076],
      [[0, 1.574, 0.006], 0.078, 0.084],
    ],
    16,
    'Neck',
  );
  const face = region(skin, 'face');
  facialRings(skinRings, skin, culture, faction);
  face();

  // Ear planes sit just below the helmet skirt. Their helix is an inset arc.
  for (const side of [-1, 1]) {
    ellipsoid(skin, [side * 0.148, 1.684, 0.006], [0.023, 0.038, 0.028], 'Head', 12, 8);
    sweptLock(
      skinRings,
      hairShadow,
      [
        [side * 0.165, 1.704, 0.021],
        [side * 0.169, 1.689, 0.031],
        [side * 0.166, 1.673, 0.031],
      ],
      [0.003, 0.004, 0.001],
      [0.003, 0.003, 0.001],
      6,
    );
  }

  // Swept lids and eyebrows follow the curvature of the temple. The crease
  // slopes down toward the nose, leaving a small triangle of light in the eye.
  for (const sign of [-1, 1]) {
    const sweep = (surface, rows, sides = 10) =>
      sweptLock(
        skinRings,
        surface,
        rows.map(([x, y, z]) => [x * sign, y, z]),
        rows.map((r) => r[3]),
        rows.map((r) => r[4]),
        sides,
      );
    sculptEye(part, sign, vertex);
    ellipsoid(white, [sign * 0.061 + 0.002, 1.714, 0.1456], [0.0016, 0.0014, 0.0009], 'Head', 6, 4);
    // Fleshy lower lid and a fine dark line under the overhanging top lid.
    sweep(lid, [
      [0.029, 1.707, 0.147, 0.001, 0.002],
      [0.046, 1.703, 0.145, 0.0035, 0.004],
      [0.065, 1.702, 0.137, 0.004, 0.005],
      [0.083, 1.707, 0.128, 0.003, 0.004],
      [0.095, 1.716, 0.113, 0.001, 0.001],
    ]);
    sweep(socket, [
      [0.027, 1.71, 0.147, 0.001, 0.002],
      [0.047, 1.718, 0.147, 0.0026, 0.0025],
      [0.067, 1.72, 0.142, 0.0025, 0.0025],
      [0.086, 1.719, 0.133, 0.0028, 0.0026],
      [0.102, 1.718, 0.115, 0.0005, 0.0005],
    ]);
    sweep(lid, [
      [0.026, 1.714, 0.146, 0.002, 0.004],
      [0.046, 1.725, 0.142, 0.007, 0.006],
      [0.068, 1.727, 0.135, 0.006, 0.006],
      [0.091, 1.724, 0.124, 0.005, 0.006],
      [0.104, 1.72, 0.105, 0.001, 0.001],
    ]);
    const brow = region(hairShadow, 'brow');
    const lift = sign === 1 ? 0 : 0.003;
    sweep(hairShadow, [
      [0.019, 1.727, 0.163, 0.002, 0.005],
      [0.035, 1.728, 0.154, 0.007, 0.01],
      [0.057, 1.733 + lift, 0.147, 0.0085, 0.01],
      [0.085, 1.738 + lift, 0.128, 0.008, 0.01],
      [0.104, 1.738, 0.109, 0.005, 0.008],
      [0.119, 1.731, 0.08, 0.001, 0.001],
    ]);
    brow();
    sweep(
      socket,
      [
        [0.013, 1.654, 0.208, 0.001, 0.001],
        [0.022, 1.654, 0.198, 0.003, 0.0035],
        [0.033, 1.655, 0.181, 0.001, 0.001],
      ],
      8,
    );
    const locks = region(hair, 'locks'),
      shade = region(hairShadow, 'shade');
    // Locks form a continuous curtain behind the ears with a turned-up hem.
    for (let i = 0; i < 8; i++) {
      const a = i * 0.226;
      const x = 0.157 * Math.sin(a),
        z = -0.14 * Math.cos(a);
      const end = 1.503 + 0.021 * Math.sin(i * 3.6 + sign + (hill ? 1 : 0)) + 0.046 * (i / 7);
      sweep(i % 3 === 0 ? hairShadow : hair, [
        [x * 0.86, 1.82, z * 0.87, 0.026, 0.034],
        [x, 1.738, z, 0.042, 0.039],
        [x * 1.04, 1.654, z - 0.007, 0.047, 0.039],
        [x * 1.16, end + 0.041, z - 0.029, frankish ? 0.029 : 0.042, frankish ? 0.028 : 0.038],
        [x * 1.39, end + 0.015, z - 0.044, frankish ? 0.016 : 0.022, frankish ? 0.015 : 0.022],
        [x * 1.46, end + 0.025, z - 0.042, 0.002, 0.002],
      ]);
    }
    sweep(hair, [
      [0.134, 1.779, 0.076, 0.017, 0.02],
      [0.145, 1.722, 0.071, 0.024, 0.027],
      [0.148, frankish ? 1.686 : 1.648, 0.072, 0.025, 0.026],
      [0.17, frankish ? 1.653 : hill ? 1.627 : 1.603, 0.051, 0.004, 0.004],
    ]);
    locks();
    shade();
  }

  // Wool cap with a separate turned edge. Keep its silhouette smooth so it
  // reads differently from the hair that sweeps back from an axeman's brow.
  const cap = region(hair, 'cap');
  const capPoint = (y, w, d, a) => [
    w * Math.cos(a),
    y + Math.max(0, 1.9 - y) * 0.12 * Math.sin(a),
    d * Math.sin(a) - 0.011 - (y - 1.74) * 0.14,
  ];
  skinRings(
    hair,
    [
      [1.737, 0.154, 0.144],
      [1.741, 0.186, 0.18],
      [1.752, 0.19, 0.184],
      [1.774, 0.19, 0.184],
      [1.782, 0.185, 0.18],
      [1.785, 0.18, 0.171],
      [1.802, 0.18, 0.172],
      [1.846, 0.171, 0.17],
      [1.882, 0.147, 0.148],
      [1.914, 0.101, 0.111],
      [1.932, 0.063, 0.065],
      [1.938, 0.001, 0.001],
    ].map(([y, w, d]) =>
      Array.from({ length: 64 }, (_, i) => capPoint(y, w, d, (i * Math.PI) / 32)),
    ),
    'Head',
  );
  cap();
  const braid = region(hair, 'band');
  skinRings(
    hair,
    [
      [1.746, 0.19, 0.184],
      [1.75, 0.193, 0.187],
      [1.77, 0.193, 0.187],
      [1.774, 0.191, 0.185],
    ].map(([y, w, d]) =>
      Array.from({ length: 96 }, (_, i) => capPoint(y, w, d, (i * Math.PI) / 48)),
    ),
    'Head',
  );
  braid();

  const crownHair = region(hair, 'crown');
  skinRings(
    hair,
    [
      [1.748, 0.138, 0.129],
      [1.768, 0.153, 0.145],
      [1.803, 0.158, 0.145],
      [1.849, 0.142, 0.137],
      [1.886, 0.108, 0.11],
      [1.903, 0.068, 0.067],
      [1.91, 0.001, 0.001],
    ].map(([y, rx, rz]) =>
      Array.from({ length: 40 }, (_, i) => {
        const a = (i * Math.PI) / 20;
        return [
          rx * Math.cos(a),
          y + Math.max(0, 1.87 - y) * 0.24 * Math.sin(a),
          rz * Math.sin(a) - 0.008,
        ];
      }),
    ),
    'Head',
  );
  crownHair();
  const forelock = region(hair, 'forelock');
  for (let i = -6; i <= 6; i++) {
    const u = i / 6,
      x = u * 0.129,
      curve = Math.sqrt(1 - u * u * 0.84);
    const crest = 0.007 * Math.cos(i * 1.3);
    const root = 0.019 * Math.abs(Math.sin(u * Math.PI)) + 0.006 * Math.sin(i * 2.7);
    const centers = [
      [x, 1.77 + root - 0.022 * u * u, 0.123 * curve],
      [x * 1.06, 1.793 + root - 0.014 * u * u, 0.141 * curve],
      [x * 1.065 + 0.017, 1.843 - 0.046 * u * u + crest, 0.132 * curve],
      [x * 1.05 + 0.026, 1.889 - 0.059 * u * u + crest, 0.077],
      [x * 0.99 + 0.019, 1.911 - 0.066 * u * u + crest, -0.004],
      [x * 0.88 + 0.011, 1.9 - 0.065 * u * u, -0.086],
      [x * 0.71, 1.837 - 0.051 * u * u, -0.151],
      [x * 0.6 - 0.004, 1.75 + crest, -0.193],
    ];
    sweptLock(
      skinRings,
      hair,
      centers,
      [0.005, 0.018, 0.025, 0.024, 0.023, 0.027, 0.024, 0.002],
      [0.004, 0.009, 0.014, 0.015, 0.014, 0.016, 0.011, 0.002],
      10,
    );
  }
  forelock();

  const beard = region(hair, 'beard');
  // Comb shallow, curved grooves into one wraparound beard. The top edge
  // rises at the sideburns, leaving the cheeks and lower lip exposed.
  const jaw = [
    [1.473, 0.025, 0.019, 0.137, 0],
    [1.478, 0.07, 0.056, 0.132, 0.013],
    [1.495, 0.104, 0.076, 0.126, 0.019],
    [1.517, 0.12, 0.091, 0.115, 0.024],
    [1.553, 0.126, 0.096, 0.109, 0.026],
    [1.576, 0.136, 0.096, 0.104, 0.039],
    [1.595, 0.139, 0.093, 0.101, 0.045],
    [1.616, 0.139, 0.09, 0.096, 0.064],
    [1.618, 0.132, 0.086, 0.083, 0.08],
    [1.614, 0.111, 0.067, 0.07, 0.083],
  ];
  skinRings(
    hair,
    jaw.map(([y, rx, rz, zc, rise], row) =>
      Array.from({ length: 96 }, (_, i) => {
        const a = (i * Math.PI) / 48,
          x = Math.cos(a),
          z = Math.sin(a);
        const flow = a + x * (0.2 - row * 0.024) + 0.018 * Math.cos(row * 0.53 + 4 * a);
        const groove = 0.0075 * Math.sin(21 * flow) + 0.0035 * Math.sin(33 * flow);
        const plane = (v) => Math.sign(v) * Math.abs(v) ** 0.79;
        return [
          (rx * (frankish ? 0.93 : 1) + groove) * plane(x),
          y + rise * x ** 4 + groove * (row < 4 ? 1.45 : 0.39),
          zc + (rz * (frankish ? 0.88 : 1) + groove) * plane(z),
        ];
      }),
    ),
    'Head',
  );
  beard();
  // Tie the longest chin locks under the jaw. Two small brass bindings
  // separate the gathered tail from the flared fan of hair at its end.
  const tail = region(hair, 'tail');
  for (const sign of [-1, 1]) {
    sweptLock(
      skinRings,
      hair,
      [
        [sign * 0.016, 1.518, 0.182],
        [sign * 0.014, 1.477, 0.208],
        [sign * 0.008, 1.451, 0.231],
        [sign * 0.009, 1.426, 0.244],
        [sign * 0.013, 1.401, 0.252],
        [sign * 0.008, 1.381, 0.263],
        [sign * 0.004, 1.37, 0.263],
      ],
      [0.026, 0.021, 0.015, 0.013, 0.018, 0.013, 0.001],
      [0.021, 0.024, 0.016, 0.016, 0.019, 0.011, 0.001],
      10,
    );
  }
  tail();
  const ties = region(hair, 'tie');
  for (const [y, z] of [
    [1.452, 0.231],
    [1.436, 0.24],
  ]) {
    skinRings(
      hair,
      [-0.007, -0.004, 0.004, 0.007].map((d) =>
        Array.from({ length: 16 }, (_, i) => {
          const a = (i * Math.PI) / 8,
            r = Math.abs(d) < 0.006 ? 0.031 : 0.026;
          return [r * Math.cos(a), y + d, z + 0.83 * r * Math.sin(a) - 0.55 * d];
        }),
      ),
      'Head',
    );
  }
  ties();
  const lip = region(lips, 'mouth'),
    mouthLine = region(socket, 'mouth');
  // A compressed lower lip and downturned corners, partly covered by the
  // moustache. Leave a dark triangular break below the centre of the lip.
  const mouth = [
    [-0.049, 1.608, 0.175],
    [-0.035, 1.617, 0.189],
    [-0.013, 1.621, 0.196],
    [0.012, 1.621, 0.196],
    [0.035, 1.618, 0.189],
    [0.05, 1.609, 0.175],
  ];
  sweptLock(
    skinRings,
    lips,
    mouth.map(([x, y, z]) => [x, y - 0.007, z - 0.003]),
    [0.001, 0.006, 0.007, 0.007, 0.005, 0.001],
    [0.002, 0.005, 0.007, 0.007, 0.005, 0.002],
    10,
  );
  sweptLock(
    skinRings,
    socket,
    mouth,
    [0.001, 0.002, 0.0027, 0.0025, 0.002, 0.001],
    [0.001, 0.003, 0.004, 0.004, 0.003, 0.001],
    8,
  );
  lip();
  mouthLine();
  const whiskers = region(hair, 'moustache');
  for (const sign of [-1, 1]) {
    const wing = [
      [0.001, 1.64, 0.184],
      [0.018, 1.639, 0.192],
      [0.044, 1.633, 0.191],
      [0.065, 1.622, 0.185],
      [0.082, 1.604, 0.179],
      [0.091, frankish ? 1.598 : 1.579, 0.167],
      [0.101, frankish ? 1.583 : 1.561, 0.153],
    ];
    sweptLock(
      skinRings,
      hair,
      wing.map(([x, y, z]) => [x * sign, y, z]),
      [0.009, 0.014, 0.017, 0.019, 0.017, 0.009, 0.001],
      [0.011, 0.017, 0.018, 0.02, 0.019, 0.013, 0.001],
      14,
    );
  }

  whiskers();
  const helmet = [iron, ironDark, edge, rivet].map((surface) => region(surface, 'helmet'));
  if (frankish) {
    // Six iron plates under raised, riveted straps. The pointed crown and
    // flared cheek lames leave the whole bridge of the nose exposed.
    const crown = [
      [1.745, 0.181, 0.174],
      [1.796, 0.188, 0.18],
      [1.834, 0.177, 0.17],
      [1.877, 0.156, 0.15],
      [1.915, 0.125, 0.121],
      [1.951, 0.085, 0.083],
      [1.984, 0.039, 0.038],
      [1.998, 0.008, 0.008],
      [2, 0.001, 0.001],
    ];
    const point = ([y, rx, rz], a, lift = 0) => {
      const tilt = Math.max(0, 1.91 - y) * 0.128;
      return [(rx + lift) * Math.cos(a), y + tilt * Math.sin(a), (rz + lift) * Math.sin(a) - 0.005];
    };
    const bands = (surface, rows) =>
      skinRings(
        surface,
        rows.map((row) => Array.from({ length: 60 }, (_, i) => point(row, (i * Math.PI) / 30))),
        'Head',
      );
    bands(iron, crown);
    // Flat sides, chamfered margins and a narrow spine catch different
    // highlights along each strap. The front strap flares into the brow.
    const section = [
      [-1, -0.003],
      [-1, 0.005],
      [-0.8, 0.01],
      [-0.24, 0.011],
      [0, 0.016],
      [0.24, 0.011],
      [0.8, 0.01],
      [1, 0.005],
      [1, -0.003],
      [0, -0.004],
    ];
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 3;
      const rib = crown.slice(0, 7).map((row, j) => {
        const halfWidth = (i === 0 || i === 3 ? 0.024 : 0.017) * (j === 1 ? 1.26 : 1 - 0.058 * j);
        return section.map(([width, lift]) => point(row, a + (width * halfWidth) / row[1], lift));
      });
      skinRings(edge, rib, 'Head');
      for (const row of [crown[2], crown[4]]) {
        ellipsoid(rivet, point(row, a, 0.015), [0.0075, 0.0075, 0.0075], 'Head', 8, 5);
      }
    }
    bands(ironDark, [
      [1.734, 0.161, 0.153],
      [1.739, 0.199, 0.192],
      [1.794, 0.201, 0.193],
      [1.799, 0.183, 0.173],
    ]);
    bands(edge, [
      [1.745, 0.199, 0.191],
      [1.75, 0.205, 0.197],
      [1.784, 0.205, 0.197],
      [1.79, 0.198, 0.19],
    ]);
    bands(rivet, [
      [1.747, 0.202, 0.194],
      [1.75, 0.207, 0.199],
      [1.754, 0.206, 0.198],
    ]);
    for (let i = 0; i < 18; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 9;
      const r = i % 3 === 0 ? 0.0105 : 0.0065;
      ellipsoid(rivet, point([1.769, 0.205, 0.197], a), [r, r, r], 'Head', 10, 5);
    }
    bands(edge, [
      [1.968, 0.055, 0.054],
      [1.974, 0.062, 0.061],
      [1.992, 0.042, 0.041],
      [2.001, 0.019, 0.019],
    ]);
    ellipsoid(rivet, [0, 2.001, -0.005], [0.022, 0.012, 0.021], 'Head', 14, 6);
    for (const sign of [-1, 1]) {
      // An angled hinge and tapered iron cheek plate frame the beard.
      const plate = [
        [1.595, 0.149, 0.094, 0.004, 0.004],
        [1.611, 0.157, 0.088, 0.012, 0.03],
        [1.663, 0.174, 0.067, 0.018, 0.054],
        [1.71, 0.183, 0.056, 0.019, 0.052],
        [1.749, 0.181, 0.058, 0.016, 0.044],
        [1.76, 0.175, 0.058, 0.011, 0.039],
      ];
      skinRings(
        iron,
        plate.map(([y, x, z, thickness, width]) =>
          Array.from({ length: 10 }, (_, i) => {
            const a = (i * Math.PI) / 5;
            return [
              sign * x + thickness * Math.cos(a) - sign * 0.32 * width * Math.sin(a),
              y,
              z + width * Math.sin(a),
            ];
          }),
        ),
        'Head',
      );
      for (const [x, y, z] of [
        [0.185, 1.718, 0.09],
        [0.166, 1.62, 0.103],
      ]) {
        ellipsoid(rivet, [sign * x, y, z], [0.007, 0.007, 0.007], 'Head', 8, 4);
      }
    }
  } else {
    // Dish the brim over the temples. Four raised straps sit on the bowl.
    const bowl = [
      [1.757, 0.177, 0.17],
      [1.805, 0.181, 0.175],
      [1.838, 0.171, 0.164],
      [1.875, 0.154, 0.148],
      [1.909, 0.127, 0.124],
      [1.94, 0.094, 0.092],
      [1.965, 0.06, 0.059],
      [1.977, 0.035, 0.036],
      [1.98, 0.001, 0.001],
    ];
    function point([y, rx, rz], a, lift = 0) {
      return [
        (rx + lift) * Math.cos(a),
        y + Math.sin(a) * Math.max(0, 1.9 - y) * 0.12,
        (rz + lift) * Math.sin(a) - 0.005,
      ];
    }
    const rings = (material, rows) =>
      skinRings(
        material,
        rows.map((r) => Array.from({ length: 64 }, (_, i) => point(r, (i * Math.PI) / 32))),
        'Head',
      );
    rings(iron, bowl);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      skinRings(
        edge,
        bowl.map(([y, rx, rz]) =>
          Array.from({ length: 12 }, (_, j) => {
            const b = (j * Math.PI) / 6;
            return point(
              [y, rx, rz],
              a + Math.cos(b) * Math.min(0.65, 0.017 / rx),
              0.002 + 0.006 * Math.sin(b),
            );
          }),
        ),
        'Head',
      );
    }
    rings(ironDark, [
      [1.746, 0.162, 0.155],
      [1.748, 0.188, 0.182],
      [1.795, 0.189, 0.183],
      [1.8, 0.18, 0.173],
    ]);
    rings(edge, [
      [1.75, 0.187, 0.18],
      [1.755, 0.193, 0.187],
      [1.788, 0.193, 0.187],
      [1.793, 0.187, 0.181],
    ]);
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      ellipsoid(
        rivet,
        point([1.771, 0.193, 0.187], a, 0.001),
        [0.009, 0.009, 0.009],
        'Head',
        10,
        6,
      );
    }
    // Forged nasal flares at the bridge and at its rolled lower lip.
    {
      const profile = [
        [1.677, 0.024, 0.213],
        [1.681, 0.027, 0.215],
        [1.687, 0.024, 0.212],
        [1.735, 0.019, 0.192],
        [1.76, 0.024, 0.186],
        [1.777, 0.044, 0.179],
        [1.796, 0.029, 0.18],
        [1.812, 0.023, 0.177],
      ];
      skinRings(
        edge,
        profile.map(([y, r, z]) =>
          Array.from({ length: 12 }, (_, i) => {
            const a = (i * Math.PI) / 6;
            return [r * Math.cos(a), y, z + 0.012 * Math.sin(a)];
          }),
        ),
        'Head',
      );
    }
    ellipsoid(rivet, [0, 1.795, 0.193], [0.009, 0.009, 0.006], 'Head', 10, 6);
  }
  for (const done of helmet) done();
}
