import { width } from './tack-projection.mjs';
import { packGeometry, sequence, wood, leather } from './dromedary-gear.mjs';

// Horizontal cuts through the front face of the intact vessel in projection
// pixels. Retain the rounded gusset and stop before the baked girth below it.
const outlines = [
  [652, 542, 640],
  [665, 533, 653],
  [689, 496, 696],
  [710, 466, 734],
  [747, 421, 788],
  [780, 388, 818],
  [820, 367, 835],
  [857, 351, 841],
  [888, 349, 841],
  [925, 355, 836],
  [960, 367, 820],
  [990, 392, 798],
  [1010, 418, 778],
  [1031, 453, 749],
  [1052, 517, 688],
  [1064, 567, 629],
];
const center = -0.136;
const level = (v) => 1.9 - (v - 533) * 0.00121;
export function fitWater(mesh, depth) {
  const { formation, vertex, triangle } = mesh;
  const { tube, belt, buckle, join } = packGeometry(mesh);
  const sections = formation ? 8 : 40;
  const rows = formation
    ? outlines.filter((_, i) => [0, 2, 4, 6, 8, 10, 12, 14, 15].includes(i))
    : outlines;
  for (const side of [1, -1]) {
    let prev;
    for (const [v, left, right] of rows) {
      const span = (right - left) / 2,
        mid = (right + left) / 2;
      const radius = 0.119 * Math.pow(span / 246, 0.64);
      const row = sequence(2 * sections, (t) => {
        const angle = t * 2 * Math.PI;
        const u = mid + span * Math.cos(angle);
        const front = Math.max(0, Math.sin(angle));
        // Correct the lateral rake of the projection. Keep the high relief
        // of the sewn front and buckle, and close the fused back against wool.
        const d = depth[width * v + Math.round(u)] - 330 + 0.15 * (u - 600);
        const relief = Math.max(-0.014, Math.min(0.014, (d - 155) * 0.00089)) * front;
        const x = 0.476 + radius * Math.sin(angle) + relief;
        const z = center + (598 - u) * 0.00119;
        const uv = t > 0.5 ? [505 + 53 * Math.cos(angle), 875 + (v - 875) * 0.49] : [u, v];
        return vertex([side * x, level(v), z], uv);
      });
      if (prev) join(prev, row, side < 0);
      if (v === rows[0][0] || v === rows.at(-1)[0]) {
        const end = vertex([side * 0.476, level(v), center], [606, 1150]);
        for (let j = 0; j < row.length - 1; j++)
          triangle(end, row[j], row[j + 1], side > 0 === (v === rows[0][0]));
      }
      prev = row;
    }
    const normal = [side, 0, 0];
    const neck = (y) => [0.476 * side, y, center + 0.006];
    tube(
      [1.745, 1.773, 1.809, 1.815, 1.833, 1.844, 1.851].map(neck),
      normal,
      [0.062, 0.052, 0.049, 0.061, 0.061, 0.054, 0.041],
      (t, i) => [552 + t * 78, 644 - i * 9],
      undefined,
      formation ? 7 : 16,
    );
    tube(
      [1.84, 1.866, 1.871, 1.892, 1.9].map(neck),
      normal,
      [0.039, 0.039, 0.051, 0.051, 0.042],
      wood,
      undefined,
      formation ? 7 : 16,
    );
    if (!formation) {
      tube(
        sequence(16, (t) => [
          side * (0.48 + 0.014 * Math.sin(t * Math.PI)),
          1.882 - 0.126 * Math.sin(t * Math.PI) ** 1.5 - 0.023 * t,
          center - 0.034 - 0.09 * Math.sin(t * Math.PI) + 0.014 * Math.sin(2 * Math.PI * t),
        ]),
        normal,
        0.005,
        () => [849, 1150],
      );
      // Follow the embossed keeper across the high point of the flask.
      buckle([side * 0.601, 1.535, center - 0.061], side, 0.037, 0.035);
    }
    for (const end of [-1, 1]) {
      const z = center + end * 0.216;
      const path = [
        [0.254, 1.951],
        [0.261, 2.033],
        [0.286, 2.061],
        [0.34, 2.058],
        [0.368, 2.03],
        [0.385, 1.966],
        [0.427, 1.872],
        [0.463, 1.775],
        [0.499, 1.687],
        [0.522, 1.62],
        [0.493, 1.564],
      ];
      belt(
        path.map(([x, y], i) => [side * x, y, z + end * Math.max(0, i - 6) * 0.007]),
        ([x, y], i) => (i < 5 ? [x - side * 0.308, y - 2.002, 0] : normal),
        0.062,
        0.017,
      );
      buckle([side * 0.479, 1.778, z + end * 0.007], side, 0.038);
      if (!formation)
        belt(
          [
            [0.453, 1.831],
            [0.47, 1.798],
            [0.49, 1.739],
            [0.507, 1.707],
          ].map(([x, y]) => [side * x, y, z + end * 0.006]),
          normal,
          0.043,
          0.012,
          undefined,
          leather,
        );
    }
    // Trace the edges of the stitched gusset, turning the strap across the
    // bottom and up to both keepers. Leave the decorated front exposed.
    const bottom = [
      [0.498, 1.643, 0.234],
      [0.48, 1.595, 0.276],
      [0.476, 1.535, 0.297],
      [0.47, 1.45, 0.292],
      [0.468, 1.382, 0.268],
      [0.461, 1.326, 0.216],
      [0.462, 1.287, 0.142],
      [0.466, 1.259, 0.068],
      [0.469, 1.251, 0],
    ];
    const cradle = [
      ...bottom,
      ...bottom
        .slice(0, -1)
        .reverse()
        .map(([x, y, z]) => [x, y, -z]),
    ];
    belt(
      cradle.map(([x, y, z]) => [side * x, y, center + z]),
      ([, , z], i) => [0, Math.min(0, cradle[i][1] - 1.46), z - center],
      0.074,
      0.019,
    );
  }
}
