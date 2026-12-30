import { plus, cross, unit, tackGeometry } from './tack-geometry.mjs';

// Dimensions in metres on the corrected horse, +Z toward the muzzle.
export function fitHarness(mesh, depthAt) {
  const { join, strap, buckle, ring, bridle, noseAndBrow } = tackGeometry(mesh);
  const neck = (_, p) => ['Neck', Math.min(0.88, Math.max(0, (p[1] - 1.07) * 2.6))];
  for (const side of [1, -1]) {
    const lateral = [side, 0, 0];
    const mirror = (path) => path.map(([x, y, z]) => [x * side, y, z]);
    const bit = bridle(side);
    if (mesh.formation) {
      ring([side * 0.29, 0.977, 0.498], side, 0.038, 0.016);
      strap(
        mirror([
          [0.29, 1.01, 0.498],
          [0.29, 1.05, 0.51],
        ]),
        lateral,
        0.023,
        0.01,
        undefined,
        1010,
      );
    }
    // Bend the embossed leather around the chest. Sample a complete
    // cross-section between the two fleece rolls, removing the slope of
    // the source view but keeping the raised centre of the breast pad.
    const collar = mirror([
      [0, 0.978, 0.738],
      [0.057, 0.981, 0.735],
      [0.108, 0.991, 0.721],
      [0.151, 1.008, 0.697],
      [0.187, 1.033, 0.67],
      [0.209, 1.062, 0.637],
      [0.224, 1.1, 0.599],
      [0.228, 1.142, 0.56],
      [0.224, 1.19, 0.522],
      [0.214, 1.241, 0.484],
      [0.204, 1.29, 0.45],
      [0.191, 1.34, 0.414],
      [0.17, 1.387, 0.383],
      [0.139, 1.426, 0.352],
      [0.096, 1.455, 0.329],
      [0.049, 1.474, 0.314],
      [0, 1.479, 0.308],
    ]);
    const rolls = [[], []];
    let prev;
    for (let i = 0; i < collar.length; i++) {
      const center = collar[i];
      const along =
        i === 0
          ? lateral
          : i === collar.length - 1
            ? [-side, 0, 0]
            : unit(
                plus(collar[Math.min(i + 1, collar.length - 1)], collar[Math.max(i - 1, 0)], -1),
              );
      const normal = unit(cross(along, [0, 0.615 * side, 0.79 * side]));
      const across = unit(cross(normal, along)).map((v) => v * side);
      const u = 220 + 35 * (1 - Math.cos(i * 1.6));
      const start = 609 - 0.0045 * (u - 240) ** 2;
      const a = depthAt(u, start),
        b = depthAt(u, start + 123);
      const row = [];
      const half = 0.069 - (0.016 * i) / 16;
      for (let j = 0; j <= 16; j += mesh.formation ? 4 : 1) {
        const t = j / 16,
          v = start + 123 * t;
        const relief = depthAt(u, v) - (a + (b - a) * t);
        const point = plus(
          plus(center, across, half * (1 - 2 * t)),
          normal,
          0.012 + relief * 0.002,
        );
        row.push(mesh.vertex(point, [u, v], ...neck(i, center)));
      }
      for (const [j, sign] of [1, -1].entries()) {
        const seam = plus(center, across, sign * half);
        rolls[j].push(seam);
        const underside = mesh.vertex(
          plus(seam, normal, -0.045),
          [u, start + 60],
          ...neck(i, center),
        );
        if (j) row.push(underside);
        else row.unshift(underside);
      }
      if (prev) join(prev, row, side < 0);
      prev = row;
    }
    for (const path of rolls)
      strap(
        path,
        ([x, y]) => [x, y - 1.22, 1.22 - y],
        0.035,
        0.036,
        neck,
        (x, i) => [145 + x * 213, 1080 + (i % 2) * 250],
      );
    // Curved hardwood hames carry the pull above the iron trace rings.
    const hame = mirror([
      [0.269, 0.996, 0.503],
      [0.275, 1.018, 0.513],
      [0.277, 1.064, 0.518],
      [0.275, 1.116, 0.494],
      [0.268, 1.18, 0.453],
      [0.255, 1.252, 0.413],
      [0.236, 1.318, 0.382],
      [0.211, 1.386, 0.351],
      [0.193, 1.44, 0.329],
    ]);
    strap(hame, lateral, 0.054, 0.041, neck, (x, i) => [
      390 + 31 * (i % 2) + x * 27,
      655 - 40 * (i % 2) + x * 19,
    ]);
    ring(hame.at(-1), side, 0.026, 0.012, () => neck(0, hame.at(-1)));
    for (const i of [3, 6]) {
      const p = hame[i];
      const band = mirror([
        [0.004, 0.003, 0.035],
        [0.021, 0.009, 0.029],
        [0.028, 0.002, 0.008],
        [0.028, -0.008, -0.013],
        [0.017, -0.015, -0.029],
        [0, -0.018, -0.033],
      ]).map((v) => plus(p, v));
      strap(band, lateral, 0.03, 0.01, () => neck(i, p), 1010);
    }
    strap(
      mirror([
        [0.29, 1.048, 0.529],
        [0.297, 1.052, 0.511],
        [0.299, 1.05, 0.487],
        [0.285, 1.042, 0.477],
      ]),
      lateral,
      0.022,
      0.012,
      undefined,
      1010,
    );
    strap(
      mirror([
        [0.275, 0.974, 0.47],
        [0.286, 0.975, 0.447],
        [0.278, 0.974, 0.41],
      ]),
      lateral,
      0.038,
      0.015,
      undefined,
      1010,
    );
    // Trace, keeper tabs and the return around the hindquarters.
    strap(
      mirror([
        [0.273, 0.976, 0.486],
        [0.269, 0.973, 0.35],
        [0.266, 0.966, 0.208],
        [0.267, 0.961, 0.09],
        [0.268, 0.959, 0.015],
        [0.264, 0.957, -0.14],
        [0.262, 0.955, -0.26],
        [0.282, 0.954, -0.365],
      ]),
      lateral,
      0.062,
      0.017,
    );
    strap(
      mirror([
        [0.27, 0.953, -0.312],
        [0.277, 0.946, -0.376],
        [0.288, 0.941, -0.463],
        [0.267, 0.941, -0.551],
        [0.242, 0.95, -0.613],
        [0.208, 0.963, -0.67],
        [0.156, 0.977, -0.714],
        [0.091, 0.988, -0.726],
        [0, 0.995, -0.733],
      ]),
      ([x, , z]) => [x, 0, z + 0.46],
      0.088,
      0.02,
    );
    for (const [x, y, z] of [
      [0.28, 0.966, 0.182],
      [0.283, 0.955, -0.321],
    ]) {
      strap(
        mirror([
          [x - 0.016, y + 0.049, z],
          [x, y + 0.033, z],
          [x, y - 0.032, z],
          [x - 0.01, y - 0.047, z],
        ]),
        lateral,
        0.041,
        0.018,
      );
      buckle([side * (x + 0.009), y + 0.008, z], side, 0.018);
    }
    // Hip strap and back strap, with a separate buckle above the breeching.
    strap(
      mirror([
        [0.284, 0.95, -0.473],
        [0.287, 1.03, -0.456],
        [0.29, 1.115, -0.436],
        [0.274, 1.196, -0.422],
        [0.239, 1.252, -0.413],
        [0.18, 1.293, -0.406],
        [0.11, 1.313, -0.401],
        [0.056, 1.324, -0.396],
        [0, 1.328, -0.395],
      ]),
      ([x, y]) => [x, y - 1.058, 0],
      0.052,
      0.016,
    );
    buckle([side * 0.297, 1.133, -0.435], side, 0.025);
    strap(
      mirror([
        [0.063, 1.29, 0.01],
        [0.061, 1.284, -0.122],
        [0.055, 1.295, -0.205],
        [0.052, 1.314, -0.296],
        [0.05, 1.334, -0.394],
        [0.048, 1.314, -0.49],
        [0.046, 1.302, -0.58],
        [0.043, 1.255, -0.684],
      ]),
      [0, 1, 0],
      0.054,
      0.015,
    );
    // Padded back band and girth. Leave an open tug for the vehicle shaft.
    const pad = mirror([
      [0, 1.297, 0],
      [0.062, 1.29, 0],
      [0.119, 1.27, 0],
      [0.164, 1.242, 0],
      [0.191, 1.214, 0],
    ]);
    const out = ([x, y]) => [x, y - 1.026, 0];
    strap(pad, out, 0.258, 0.047, undefined, 540);
    strap(
      pad.map((p) => plus(p, unit(out(p)), 0.029)),
      out,
      0.217,
      0.021,
    );
    strap(
      mirror([
        [0.174, 1.237, 0.015],
        [0.21, 1.183, 0.015],
        [0.234, 1.12, 0.015],
        [0.251, 1.051, 0.015],
        [0.255, 0.994, 0.015],
        [0.253, 0.932, 0.015],
        [0.237, 0.868, 0.015],
        [0.209, 0.803, 0.015],
        [0.167, 0.759, 0.015],
        [0.124, 0.727, 0.015],
        [0.069, 0.707, 0.015],
        [0, 0.701, 0.015],
      ]),
      out,
      0.08,
      0.018,
    );
    buckle([side * 0.265, 1.064, 0.015], side, 0.038);
    strap(
      mirror([
        [0.257, 1.041, 0.015],
        [0.295, 1.011, 0.015],
        [0.347, 0.986, 0.015],
        [0.361, 0.96, 0.015],
        [0.361, 0.918, 0.015],
        [0.345, 0.899, 0.015],
        [0.302, 0.894, 0.015],
        [0.277, 0.905, 0.015],
        [0.266, 0.946, 0.015],
        [0.265, 0.993, 0.015],
      ]),
      ([x, y]) => [x - side * 0.315, y - 0.94, 0],
      0.043,
      0.014,
    );
    // Paired lines run outside the hames to the two brass terrets.
    for (const z of [0.085, -0.085]) {
      const top = mirror([
        [0.092, 1.299, z],
        [0.105, 1.331, z],
        [0.124, 1.339, z],
        [0.15, 1.328, z],
        [0.167, 1.3, z],
        [0.169, 1.252, z],
      ]);
      strap(top, [0, 0, 1], 0.015, 0.014, undefined, 798);
    }
    for (const offset of [0, 0.024]) {
      const path = [
        plus(bit, [0, -0.017, -0.026]),
        ...mirror([
          [0.149, 1.183, 0.831],
          [0.206, 1.167, 0.74],
          [0.26, 1.161, 0.654],
          [0.293, 1.163, 0.562],
          [0.31, 1.173, 0.474],
          [0.307, 1.19, 0.407],
          [0.28, 1.214, 0.343],
          [0.247, 1.245, 0.279],
          [0.205, 1.277, 0.199],
          [0.161, 1.302, 0.129],
          [0.133, 1.303, 0.085],
          [0.137, 1.288, 0],
          [0.132, 1.3, -0.084],
          [0.111, 1.305, -0.126],
          [0.07, 1.309, -0.13],
          [0, 1.309, -0.129],
        ]),
      ];
      strap(
        path.map(([x, y, z], i) => [x, y + offset * Math.min(i / 3, 1), z]),
        lateral,
        0.017,
        0.009,
        (i) =>
          i < 5
            ? ['Head', [1, 0.74, 0.46, 0.24, 0.1][i]]
            : ['Neck', Math.max(0, 0.35 - 0.055 * (i - 5))],
      );
    }
  }
  noseAndBrow();
}
