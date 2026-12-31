import { weights } from './dog-fit.mjs';
import { cross, plus, unit } from './tack-geometry.mjs';

const tau = Math.PI * 2;
export const buckleAngle = 1.16;
// Radial sections of the fitted dog's ruff in millimetres, every 20 degrees
// from the throat. The lower edge flares out over the breast and shoulders.
const lower = [
  146, 135, 125, 128, 128, 123, 110, 100, 102, 104, 108, 107, 116, 121, 122, 119, 128, 144,
];
const upper = [
  125, 120, 115, 118, 112, 107, 99, 94, 101, 99, 104, 101, 114, 110, 105, 109, 122, 128,
];
function radius(samples, a) {
  const u = (1 + a / tau) * samples.length;
  const i = Math.floor(u),
    t = u - i;
  const at = (k) => samples[(i + k) % samples.length];
  return (
    at(0) * (1 - t) +
    at(1) * t +
    0.5 * t * (1 - t) * ((1 - t) * (2 * at(0) - at(-1) - at(1)) + t * (2 * at(1) - at(0) - at(2)))
  );
}
// Angle along strap, width offset, relief above the outside face.
function surface(a, s, h = 0) {
  const r = (radius(lower, a) * (0.5 - s / 40) + radius(upper, a) * (0.5 + s / 40) + h) / 1000;
  const f = r * Math.cos(a);
  return [r * Math.sin(a), 0.565 + 0.000842 * s - 0.54 * f, 0.268 + 0.00054 * s + 0.842 * f];
}
const anchor = surface(0, -19, 7);
export const ringCentre = plus(anchor, [0, -0.032, 0.002]);
const iron = [1870, 144],
  cut = [200, 144],
  leather = [755, 144];
export function fitCollar({ vertex, triangle, formation }) {
  function add(p, uv, bind = p) {
    const w = weights(bind);
    return vertex(p, uv, 'Neck', w.Neck, w.Head);
  }
  function join(a, b, closed = false) {
    for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % a.length;
      triangle(a[i], b[i], a[j]);
      triangle(a[j], b[i], b[j]);
    }
  }
  // Bevel both edges and recess the dark lining into the coat.
  const profile = formation
    ? [
        [-20, 0, 85],
        [20, 0, 40],
      ]
    : [
        [-20, -11, 119],
        [-20, -2, 114],
        [-18.5, 0, 109],
        [0, 0, 64],
        [18.5, 0, 19],
        [20, -2, 14],
        [20, -11, 10],
      ];
  const steps = formation ? 32 : 96;
  let previous;
  for (let i = 0; i <= steps; i++) {
    const a = tau * (i / steps - 0.5);
    const row = profile.map(([s, h, v]) => add(surface(a, s, h), [(2047 * i) / steps, v]));
    if (previous) join(previous, row);
    previous = row;
  }

  // Sweep a closed section around the bent frame, keeper and connector.
  function tube(path, normal, r, texel, closed = true, bind) {
    const n = formation ? 4 : 10;
    const rows = path.map((p, i) => {
      const next = path[i + 1] ?? (closed ? path[0] : p),
        last = path[i - 1] ?? (closed ? path.at(-1) : p);
      const tangent = unit(plus(next, last, -1));
      const b = unit(cross(normal, tangent)),
        out = cross(tangent, b);
      return Array.from({ length: n }, (_, k) => {
        const theta = (k * tau) / n;
        const q = plus(plus(p, out, r * Math.cos(theta)), b, r * Math.sin(theta));
        const reflection = 1536 + 434 * Math.cos(theta) + (52 * (q[1] - p[1])) / r;
        return add(q, texel === iron ? [reflection, 144] : texel, bind ?? p);
      });
    });
    for (let i = 1; i < rows.length; i++) join(rows[i - 1], rows[i], true);
    if (closed) join(rows.at(-1), rows[0], true);
  }
  function loop(n, fn) {
    return Array.from({ length: n }, (_, i) => fn((i * tau) / n));
  }
  const normal = [
    Math.sin(buckleAngle),
    -0.54 * Math.cos(buckleAngle),
    0.842 * Math.cos(buckleAngle),
  ];
  const buckle = (u, s, h) => surface(buckleAngle + u / 120, s, h);
  const corners = [];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j <= (formation ? 0 : 3); j++) {
      const a = ((i + (formation ? 0.5 : j / 3)) * Math.PI) / 2;
      corners.push(
        buckle(
          (i === 0 || i === 3 ? 1 : -1) * 19 + 5 * Math.cos(a),
          (i < 2 ? 1 : -1) * 20 + 5 * Math.sin(a),
          5,
        ),
      );
    }
  }
  tube(corners, normal, formation ? 0.005 : 0.0039, iron);
  if (formation) {
    // Keep the entire casting on the same weights as the inspection ring.
    tube(
      loop(12, (t) => plus(ringCentre, [0.019 * Math.cos(t), 0.019 * Math.sin(t), 0])),
      [0, 0, 1],
      0.005,
      iron,
      true,
      ringCentre,
    );
    tube([surface(0, -11, 4), plus(ringCentre, [0, 0.019, 0])], [1, 0, 0], 0.005, iron, false);
    return;
  }
  // A prong sitting in the first hole, with one leather keeper behind it.
  tube(
    [buckle(-24, 0, 5), buckle(-21, 0, 10), buckle(-13, 0, 6), buckle(-10, 0, -1)],
    normal,
    0.0025,
    iron,
    false,
  );
  const keeper = [
    [-19, -4],
    [-22, 1],
    [-20, 6],
    [-15, 8],
    [0, 8],
    [15, 8],
    [20, 6],
    [22, 1],
    [19, -4],
  ];
  let keeperRow;
  for (const [s, h] of keeper) {
    const row = [
      [-7, -3],
      [-7, -1],
      [-5, 1],
      [5, 1],
      [7, -1],
      [7, -3],
    ].map(([u, d]) => add(buckle(38 + u, s, h + d), d < 0 ? cut : leather));
    if (keeperRow) join(row, keeperRow);
    keeperRow = row;
  }
  // Two domed rivets on a rounded throat plate.
  let last;
  for (const [u, w] of [
    [-25, 5],
    [-22, 12],
    [-16, 15],
    [0, 15],
    [16, 15],
    [22, 12],
    [25, 5],
  ]) {
    const row = [
      [-w, -2],
      [-w, 2],
      [-w + 2, 4],
      [w - 2, 4],
      [w, 2],
      [w, -2],
    ].map(([s, h]) => add(surface(u / 137, s, h), h < 3 ? cut : leather));
    if (last) join(last, row);
    last = row;
  }
  for (const side of [-1, 1]) {
    let prev;
    for (const [r, h] of [
      [9, 2],
      [9, 5],
      [7, 7],
      [4, 9],
      [0.8, 10],
    ]) {
      const row = loop(12, (t) =>
        add(surface((side * 11 + r * Math.cos(t)) / 137, 2 + r * Math.sin(t), h), [
          1250 + 80 * (h - 2) + 180 * Math.sin(t),
          144,
        ]),
      );
      if (prev) join(row, prev, true);
      prev = row;
    }
    for (let i = 1; i < prev.length - 1; i++) triangle(prev[0], prev[i], prev[i + 1]);
  }
  tube(
    loop(16, (t) => plus(anchor, [0, 0.014 * Math.cos(t), 0.009 * Math.sin(t)])),
    [1, 0, 0],
    0.0038,
    iron,
    true,
    ringCentre,
  );
}
