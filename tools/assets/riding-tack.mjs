const mix = (a, b, t) => a + (b - a) * t;
const plus = (p, q, scale = 1) => p.map((x, i) => x + q[i] * scale);
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const unit = (p) => p.map((x) => x / Math.hypot(...p));
function curve(samples, x) {
  let i = 1;
  while (i < samples.length - 1 && x > samples[i][0]) i++;
  const a = samples[i - 1],
    b = samples[i];
  return mix(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
}

// The near edge of the pad is visible in the cylindrical projection.
// Crop its wool border before mirroring so no coat or mane is transferred.
const front = [
  [150, 375],
  [200, 340],
  [280, 280],
  [350, 235],
  [450, 202],
  [540, 181],
  [650, 169],
  [685, 180],
  [720, 210],
  [760, 255],
];
const back = [
  [150, 1006],
  [225, 977],
  [350, 920],
  [460, 903],
  [580, 918],
  [621, 912],
  [650, 886],
  [693, 820],
  [760, 740],
];
const hem = [
  [0, 683],
  [0.04, 718],
  [0.1, 737],
  [0.25, 745],
  [0.51, 745],
  [0.76, 710],
  [0.93, 678],
  [1, 635],
];
export function fitTack({ depthAt, triangle, vertex }) {
  function join(p, q, flip = false) {
    for (let i = 1; i < p.length; i++) {
      triangle(p[i - 1], p[i], q[i - 1], flip);
      triangle(p[i], q[i], q[i - 1], flip);
    }
  }
  function saddle(side) {
    const perimeter = [],
      start = [],
      end = [];
    let previous;
    for (let j = 0; j <= 42; j++) {
      const row = [];
      for (let i = 0; i <= 58; i++) {
        const s = i / 58,
          t = j / 42;
        const v = mix(150, curve(hem, s), t);
        const u = mix(curve(front, v), curve(back, v), s);
        const angle = (v - 150) / 400;
        const ridge = depthAt(u, v);
        // Straighten the diagonal twist about the spine. The original pommel
        // and cantle run downhill toward the near shoulder.
        const z = (635 - u - 132 * t) * 0.00076;
        const radius = 0.00219 * ridge;
        const p = [side * Math.sin(angle) * radius, 0.982 + Math.cos(angle) * radius, z];
        const id = vertex(p, [u, v]);
        row.push(id);
        const edge = { id, p, u, v };
        if (i === 0) start.push(edge);
        if (i === 58) end.push(edge);
        if (j === 42 && i > 0 && i < 58) perimeter.push(edge);
      }
      if (previous) join(previous, row, side > 0);
      previous = row;
    }
    const edge = [...start, ...perimeter, ...end.reverse()];
    const rim = edge.map(({ p, u, v }) =>
      vertex([p[0] * 0.74, 0.982 + (p[1] - 0.982) * 0.73, p[2] * 0.94], [u, v - 12]),
    );
    join(
      edge.map(({ id }) => id),
      rim,
      side > 0,
    );
  }
  // A rounded rectangular cross-section gives the leather a dark cut edge
  // from below and a stitched face from either side.
  function strap(path, normal, width, thickness, attachment, material = 500) {
    let prev;
    const section = [
      [-0.5, -0.35],
      [-0.5, 0.28],
      [-0.44, 0.5],
      [0.44, 0.5],
      [0.5, 0.28],
      [0.5, -0.35],
      [0.43, -0.5],
      [-0.43, -0.5],
      [-0.5, -0.35],
    ];
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      const tangent = unit(
        plus(path[Math.min(i + 1, path.length - 1)], path[Math.max(0, i - 1)], -1),
      );
      const across = unit(cross(tangent, typeof normal === 'function' ? normal(p, i) : normal));
      const out = cross(across, tangent);
      const [joint, influence, lift] = attachment?.(i, p) ?? ['Root', 0];
      const row = section.map(([x, y]) =>
        vertex(
          plus(plus(p, across, x * width), out, y * thickness),
          [material + (material === 500 ? x * 300 : 0), i % 2 === 0 ? 1080 : 1350],
          joint,
          influence,
          lift,
        ),
      );
      if (prev) join(prev, row, true);
      prev = row;
      if (i === 0 || i === path.length - 1)
        for (let k = 1; k < 7; k++) triangle(row[0], row[k], row[k + 1], i === 0);
    }
  }
  const head = () => ['Head', 1];
  function ring(center, side, radius, thickness, attachment, metal = 1010) {
    const path = Array.from({ length: 21 }, (_, i) =>
      plus(center, [0, Math.sin((i * Math.PI) / 10), Math.cos((i * Math.PI) / 10)], radius),
    );
    strap(path, [side, 0, 0], thickness, thickness, attachment, metal);
  }
  function buckle([x, y, z], side, size, attachment) {
    const path = [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ].map(([dy, dz]) => [x, y + size * dy, z + size * dz]);
    strap(path, [side, 0, 0], 0.008, 0.009, attachment, 798);
    strap(
      [
        [x, y - size, z],
        [x, y + 0.006, z],
      ],
      [side, 0, 0],
      0.005,
      0.008,
      attachment,
      798,
    );
  }
  for (const side of [1, -1]) {
    saddle(side);
    const lateral = [side, 0, 0];
    const iron = side > 0 ? 'Iron.L' : 'Iron.R';
    const mirrored = (path) => path.map(([x, y, z]) => [x * side, y, z]);
    // Girth follows the underbelly and joins the bottom of both skirts.
    strap(
      mirrored([
        [0.249, 1.104, 0.095],
        [0.249, 1.014, 0.092],
        [0.24, 0.936, 0.087],
        [0.216, 0.85, 0.082],
        [0.181, 0.782, 0.077],
        [0.142, 0.741, 0.071],
        [0.09, 0.711, 0.07],
        [0.043, 0.698, 0.068],
        [0, 0.692, 0.068],
      ]),
      ([x, y]) => [x, y - 0.97, 0],
      0.076,
      0.016,
    );
    buckle([side * 0.25, 0.925, 0.087], side, 0.034);
    const loop = mirrored([
      [0.254, 1.194, -0.016],
      [0.288, 1.128, -0.02],
      [0.3, 1.058, -0.024],
      [0.308, 0.993, -0.032],
      [0.304, 0.917, -0.04],
      [0.303, 0.847, -0.049],
      [0.303, 0.796, -0.05],
    ]);
    const turn = [0, 0, 0, 0.12, 0.43, 0.83, 1];
    strap(loop, lateral, 0.05, 0.014, (i) => [iron, turn[i]]);
    buckle([side * 0.315, 0.985, -0.031], side, 0.029, () => [iron, 0.12]);
    // Bridle crown, cheekpiece and throat lash. The two sides of the head
    // have different contours, including a slightly off-centre muzzle.
    const near = side > 0;
    const bit = [near ? 0.108 : -0.076, 1.245, 0.924];
    const cheek = near
      ? [
          [0.108, 1.27, 0.925],
          [0.097, 1.317, 0.91],
          [0.122, 1.379, 0.887],
          [0.141, 1.452, 0.854],
          [0.156, 1.536, 0.819],
          [0.149, 1.615, 0.79],
          [0.13, 1.672, 0.752],
          [0.06, 1.696, 0.741],
          [0, 1.69, 0.738],
        ]
      : [
          [-0.071, 1.269, 0.925],
          [-0.084, 1.316, 0.904],
          [-0.102, 1.387, 0.877],
          [-0.115, 1.46, 0.83],
          [-0.12, 1.536, 0.798],
          [-0.099, 1.604, 0.782],
          [-0.097, 1.677, 0.736],
          [-0.058, 1.696, 0.733],
          [0, 1.69, 0.738],
        ];
    strap(cheek, lateral, 0.034, 0.011, head);
    strap(
      [
        cheek[5],
        ...mirrored([
          [near ? 0.145 : 0.09, 1.527, 0.725],
          [near ? 0.144 : 0.083, 1.424, 0.708],
          [near ? 0.118 : 0.082, 1.359, 0.736],
          [near ? 0.075 : 0.072, 1.314, 0.79],
          [0.01, 1.303, 0.815],
        ]),
      ],
      lateral,
      0.023,
      0.01,
      head,
    );
    buckle([near ? 0.145 : -0.117, 1.456, near ? 0.853 : 0.832], side, 0.021, head);
    ring(bit, side, 0.031, 0.009, head);
    ring([near ? 0.155 : -0.109, 1.609, 0.793], side, 0.012, 0.009, head, 795);
    // The slack loop hangs outside the neck on the empty saddle. Its
    // upper end gathers toward the rider's left fist as he mounts.
    const path = [
      plus(bit, [0, -0.013, -0.024]),
      [side * 0.14, 1.17, 0.82],
      [side * 0.179, 1.12, 0.728],
      [side * 0.216, 1.096, 0.64],
      [side * 0.24, 1.086, 0.56],
      [side * 0.253, 1.083, 0.473],
      [side * 0.25, 1.09, 0.38],
      [side * 0.238, 1.118, 0.3],
      [side * 0.204, 1.165, 0.235],
      [side * 0.16, 1.216, 0.178],
      [side * 0.122, 1.279, 0.146],
      [side * 0.077, 1.335, 0.124],
      [side * 0.012, 1.355, 0.124],
    ];
    // Lift the far rein over the mane before it crosses to the shield
    // hand. Pulling both sides straight to the fist cuts through the neck.
    const grip = near
      ? [0, 0, 0, 0, 0, 0, 0, 0, 0.03, 0.19, 0.41, 0.69, 1]
      : [0, 0, 0, 0, 0, 0, 0.07, 0.19, 0.34, 0.5, 0.68, 0.85, 1];
    const lift = near
      ? [0, 0, 0, 0, 0.07, 0.17, 0.31, 0.48, 0.61, 0.66, 0.54, 0.31, 0]
      : [0, 0, 0, 0, 0.04, 0.1, 0.18, 0.23, 0.25, 0.23, 0.17, 0.08, 0];
    strap(path, lateral, 0.029, 0.009, (i) =>
      i < 4 ? ['Head', [1, 0.74, 0.5, 0.26][i]] : ['Rein', grip[i], lift[i]],
    );
  }
  strap(
    [
      [-0.073, 1.263, 0.923],
      [-0.07, 1.293, 0.958],
      [-0.062, 1.323, 0.995],
      [-0.042, 1.345, 1.025],
      [-0.02, 1.354, 1.05],
      [0.004, 1.357, 1.069],
      [0.027, 1.357, 1.075],
      [0.053, 1.352, 1.066],
      [0.077, 1.341, 1.047],
      [0.098, 1.318, 1.024],
      [0.106, 1.29, 0.984],
      [0.105, 1.267, 0.925],
    ],
    ([x, y, z]) => [x - 0.014, y - 1.26, z - 0.944],
    0.036,
    0.012,
    head,
  );
  strap(
    [
      [-0.104, 1.609, 0.779],
      [-0.106, 1.615, 0.84],
      [-0.101, 1.611, 0.886],
      [-0.079, 1.609, 0.927],
      [-0.037, 1.606, 0.96],
      [0.01, 1.606, 0.978],
      [0.067, 1.606, 0.955],
      [0.116, 1.606, 0.918],
      [0.146, 1.606, 0.856],
      [0.15, 1.609, 0.788],
    ],
    ([x, , z]) => [x - 0.02, 0, z - 0.813],
    0.032,
    0.012,
    head,
  );
}
