export const plus = (p, q, scale = 1) => p.map((x, i) => x + q[i] * scale);
export const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
export const unit = (p) => p.map((x) => x / Math.hypot(...p));

export function tackGeometry({ vertex, triangle, formation }) {
  function join(p, q, flip = false) {
    for (let i = 1; i < p.length; i++) {
      triangle(p[i - 1], p[i], q[i - 1], flip);
      triangle(p[i], q[i], q[i - 1], flip);
    }
  }
  // A rounded rectangular cross-section gives the leather a dark cut edge
  // from below and a stitched face from either side.
  function strap(path, normal, width, thickness, attachment, material = 500) {
    let prev;
    // Thin straps become two-sided ribbons. Preserve the full continuous
    // path, including the turns of the reins and the open shaft tugs.
    const section = formation
      ? thickness >= 0.03
        ? [
            [-0.5, -0.4],
            [-0.5, 0.5],
            [0.5, 0.5],
            [0.5, -0.4],
            [-0.5, -0.4],
          ]
        : [
            [-0.5, 0.5],
            [0.5, 0.5],
          ]
      : [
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
          typeof material === 'function'
            ? material(x, i)
            : [
                material + (material === 500 ? x * (formation ? 150 : 300) : 0),
                i % 2 === 0 ? 1080 : 1350,
              ],
          joint,
          influence,
          lift,
        ),
      );
      if (prev) join(prev, row, true);
      prev = row;
      if (i === 0 || i === path.length - 1)
        for (let k = 1; k < section.length - 2; k++) triangle(row[0], row[k], row[k + 1], i === 0);
    }
  }
  const head = () => ['Head', 1];
  function ring(center, side, radius, thickness, attachment, metal = 1010) {
    const steps = formation ? 10 : 20;
    const path = Array.from({ length: steps + 1 }, (_, i) =>
      plus(
        center,
        [0, Math.sin((i * Math.PI) / (steps / 2)), Math.cos((i * Math.PI) / (steps / 2))],
        radius,
      ),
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

  function bridle(side) {
    const lateral = [side, 0, 0];
    const mirrored = (path) => path.map(([x, y, z]) => [x * side, y, z]);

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

    return bit;
  }
  function noseAndBrow() {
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
  return { join, strap, buckle, ring, bridle, noseAndBrow };
}
