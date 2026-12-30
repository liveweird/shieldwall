import { plus, tackGeometry } from './tack-geometry.mjs';
const mix = (a, b, t) => a + (b - a) * t;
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
  const { join, strap, buckle, bridle, noseAndBrow } = tackGeometry({ vertex, triangle });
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
    const near = side > 0;
    const bit = bridle(side);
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
  noseAndBrow();
}
