import { packGeometry, sequence, iron, cord, wood, head, leather } from './dromedary-gear.mjs';
import { weights } from './dromedary-fit.mjs';

export function fitHarness(mesh) {
  const { formation, vertex } = mesh;
  const { tube, belt, buckle, join } = packGeometry(mesh);
  const neck = (_, p) => ['Neck', weights(p, [0, 0, 0]).Neck];
  const up = [0, 1, 0];
  // Sew two hanging side panels into the pads underneath the crossbars.
  // Leave the raised centre open so the tufted hump comes through.
  for (const side of [1, -1]) {
    const normal = [side, 0, 0];
    const mirror = (path) => path.map(([x, y, z]) => [x * side, y, z]);
    const near = side > 0;
    const drape = (t, x, y) => {
      const z = 0.495 - t * 1.25;
      const hem = Math.max(0, (1.55 - y) * 3.1);
      const ripple = 0.006 * Math.cos(t * 75 + y * 2.7) + 0.004 * Math.sin(129 * t);
      // Bend each end over its saddle pad and turn the upper edge under
      // the crossbars. The leading edge sits lower on the narrow shoulder.
      const taper = Math.max(0, 1 - 5.2 * Math.min(t, 1 - t));
      const roll = Math.max(0, Math.min(1, (y - 1.57) / 0.32));
      const shoulder = near ? 0 : 0.039 * Math.max(0, 1 - Math.abs(y - 1.76) / 0.43) * taper;
      const drop = t < 0.5 ? (near ? 0.098 : 0.057) : 0.09;
      // Join the panels under the bows, following the rise of the spine on
      // each end. The central portion stays below the tufted hump.
      const rise = Math.min(t, 1 - t);
      const ridge =
        t < 0.5
          ? Math.min(2.102, 1.925 + 1.36 * rise, 1.99 + 0.45 * rise)
          : Math.min(2.12, 1.931 + 1.58 * rise);
      if (x === 0) return [0, ridge, z];
      const crest = Math.max(0, (0.21 - x) / 0.123);
      return [
        side *
          (x * (1 - taper * (0.032 + 0.036 * roll)) -
            0.022 * crest * taper +
            shoulder +
            ripple +
            0.008 * hem),
        y +
          0.022 * Math.sin(t * 5 + 0.6) * hem +
          0.009 * Math.sin(t * 15) * hem -
          taper * drop * roll +
          crest * (ridge - 0.024 - y + taper * drop * roll),
        z + 0.028 * Math.sin(Math.PI * t) * hem,
      ];
    };
    const rows = formation
      ? [
          [0, 2.03, 6],
          [0.1, 1.998, 15],
          [0.291, 1.929, 69],
          [0.36, 1.706, 192],
          [0.365, 1.268, 450],
        ]
      : [
          [0, 2.03, 6],
          [0.087, 2.008, 13],
          [0.2, 1.978, 38],
          [0.274, 1.94, 68],
          [0.307, 1.909, 96],
          [0.334, 1.85, 127],
          [0.353, 1.766, 163],
          [0.362, 1.663, 217],
          [0.368, 1.51, 298],
          [0.367, 1.374, 384],
          [0.365, 1.292, 435],
          [0.365, 1.268, 450],
          [0.357, 1.261, 454],
          [0.341, 1.264, 460],
        ];
    // Keep distinct coloured yarns at formation distance.
    const columns = formation
      ? [
          0, 0.035, 0.057, 0.073, 0.109, 0.118, 0.15, 0.166, 0.19, 0.207, 0.28, 0.4, 0.5, 0.6, 0.72,
          0.793, 0.81, 0.834, 0.85, 0.882, 0.891, 0.927, 0.943, 0.965, 1,
        ]
      : sequence(46, (t) => t);
    // The wool bridges the spine only under the two padded bows. Leave
    // a real opening between them, including in the formation mesh.
    const front = columns.findLastIndex((t) => t <= 0.195);
    const rear = columns.findIndex((t) => t >= 0.9);
    let prev;
    for (const [x, y, v] of rows) {
      const row = columns.map((t, i) => {
        if (x === 0 && i > front && i < rear) return undefined;
        const inset = x > 0 && x < 0.2 && i > front && i < rear;
        return vertex(drape(t, inset ? (formation ? 0.202 : 0.187) : x, y), [40 + 1120 * t, v]);
      });
      if (prev && x <= 0.1) {
        join(prev.slice(0, front + 1), row.slice(0, front + 1), near);
        join(prev.slice(rear), row.slice(rear), near);
      } else if (prev) join(prev, row, near);
      prev = row;
    }
    for (const edge of [0, 1]) {
      const hem = rows.slice(0, formation ? 5 : 12).map(([x, y]) => drape(edge, x, y));
      // A folded wool facing closes each arch over the shoulder and croup.
      const outside = hem.map((p) => vertex(p, [765, 1160]));
      const inside = hem.map(([x, y, z]) =>
        vertex(
          [
            x * 0.66,
            y - 0.132 * Math.max(0, Math.min(1, (y - 1.6) * 5)),
            z + (edge ? 0.034 : -0.034),
          ],
          [764, 1160],
        ),
      );
      join(outside, inside, near === (edge === 0));
      tube(hem, [0, 0, 1], 0.012, () => [764, 1190], undefined, formation ? 4 : 7);
    }
    if (!formation) {
      tube(
        sequence(45, (t) => drape(t, 0.364, 1.266)),
        up,
        0.008,
        cord,
        undefined,
        6,
      );
      for (let j = 0; j < 53; j++) {
        const t = (j + 0.5) / 53;
        const [x, y, z] = drape(t, 0.362, 1.265);
        const length = 0.067 + 0.009 * Math.sin(j * 137);
        tube(
          [
            [x, y, z],
            [x + 0.004 * side, y - 0.015, z],
            [x - 0.003 * side, y - length, z + 0.006 * Math.cos(21 * j)],
          ],
          normal,
          [0.006, 0.009, 0.011],
          (a) => (a < 0.22 || a > 0.8 ? cord() : [842, 1180]),
          undefined,
          5,
        );
      }
    }
    // Long split rails on the blanket rolls, capped with rounded end grain.
    const rail = (x, y) =>
      mirror([
        [x, y, -0.708],
        [x, y, -0.694],
        [x, y, 0.325],
        [x, y, 0.339],
      ]);
    tube(rail(0.259, 1.935), up, [0.021, 0.045, 0.045, 0.021], (t) => [591 + 35 * t, 155]);
    tube(
      rail(0.257, 2.035).map(([x, y, z]) => [x, y, z * 0.894 - 0.025]),
      up,
      0.019,
      cord,
    );
    if (!formation) {
      // The rope is wrapped around the frame in a shallow spiral.
      for (let winding = 0; winding < 2; winding++)
        tube(
          sequence(79, (t) => {
            const angle = (t * 22 + winding) * Math.PI;
            return [
              side * (0.257 + 0.014 * Math.cos(angle)),
              2.035 + 0.014 * Math.sin(angle),
              -0.646 + t * 0.916,
            ];
          }),
          [0, 1, 0],
          0.006,
          () => [842, 1180],
          undefined,
          4,
        );
    }
    tube(rail(0.31, 2.004), up, [0.033, 0.046, 0.046, 0.033], wood);
    for (const z of [-0.646, 0.254]) {
      // Raise the rear crown over the steeper slope at the base of the hump.
      const rise = z < 0 ? 0.025 : 0;
      // Padded bearing surface between the timber bow and the folded wool.
      tube(
        mirror([
          [0.297, 1.957, z],
          [0.221, 1.992, z],
          [0.149, 2.025, z],
          [0.08, 2.039 + rise, z],
          [0, 2.054 + rise, z],
        ]),
        [0, 0, 1],
        0.043,
        () => [764, 1180],
      );
      tube(
        mirror([
          [0.31, 2.007, z],
          [0.264, 2.045, z],
          [0.184, 2.078, z],
          [0.099, 2.102 + rise, z],
          [0, 2.125 + rise, z],
        ]),
        [0, 0, 1],
        0.042,
        wood,
      );
      for (const x of [0.164, 0.283]) {
        const h = x < 0.2 ? 2.085 : 2.029;
        tube(
          mirror([
            [x - 0.035, h + 0.012, z],
            [x + 0.035, h - 0.015, z],
          ]),
          [0, 0, 1],
          0.051,
          (t, i) => leather(i ? 0.35 : -0.35, t * 6),
        );
      }
    }
    // Snug girth around the belly behind the front legs.
    belt(
      mirror([
        [0.307, 1.65, 0.208],
        [0.312, 1.488, 0.208],
        [0.296, 1.374, 0.208],
        [0.237, 1.303, 0.208],
        [0.172, 1.217, 0.208],
        [0.102, 1.162, 0.208],
        [0.044, 1.128, 0.208],
        [0, 1.121, 0.208],
      ]),
      ([x, y]) => [x, y - 1.52, 0],
      0.089,
      0.018,
    );
    buckle([side * 0.195, 1.228, 0.208], side, 0.047);
    // Breeching passes under the brush at the back of the haunches.
    const rump = near
      ? [
          [0.31, 1.583, -0.613],
          [0.321, 1.552, -0.727],
          [0.31, 1.526, -0.804],
          [0.284, 1.508, -0.9],
          [0.258, 1.494, -0.966],
          [0.208, 1.49, -1.018],
          [0.143, 1.488, -1.044],
          [0.06, 1.487, -1.055],
          [0, 1.487, -1.055],
        ]
      : [
          [0.31, 1.583, -0.613],
          [0.313, 1.552, -0.727],
          [0.327, 1.526, -0.804],
          [0.33, 1.508, -0.9],
          [0.321, 1.494, -0.966],
          [0.284, 1.49, -1.018],
          [0.211, 1.488, -1.047],
          [0.106, 1.487, -1.056],
          [0, 1.487, -1.055],
        ];
    belt(mirror(rump), ([x, , z]) => [x, 0, Math.min(0, z + 0.91)], 0.071);
    buckle([side * (near ? 0.313 : 0.348), 1.52, -0.86], side, 0.042, 1.42);
    // The asymmetric shoulders are much wider than the base of the neck.
    const breast = near
      ? [
          [0.268, 1.703, 0.386],
          [0.291, 1.657, 0.5],
          [0.296, 1.586, 0.6],
          [0.292, 1.54, 0.65],
          [0.268, 1.495, 0.689],
          [0.181, 1.451, 0.728],
          [0.122, 1.407, 0.778],
          [0.115, 1.38, 0.829],
          [0.098, 1.363, 0.876],
          [0.069, 1.353, 0.901],
          [0, 1.35, 0.917],
        ]
      : [
          [0.301, 1.703, 0.386],
          [0.343, 1.657, 0.5],
          [0.35, 1.586, 0.6],
          [0.34, 1.54, 0.65],
          [0.31, 1.495, 0.696],
          [0.273, 1.451, 0.736],
          [0.179, 1.407, 0.77],
          [0.125, 1.38, 0.827],
          [0.094, 1.363, 0.876],
          [0.063, 1.353, 0.901],
          [0, 1.35, 0.917],
        ];
    belt(mirror(breast), ([x, , z]) => [x, -0.072, Math.max(0, z - 0.69)], 0.085, 0.019, neck);
    buckle([side * (near ? 0.314 : 0.36), 1.578, 0.608], side, 0.049, 0.96, neck);
    belt(
      mirror([
        [near ? 0.267 : 0.307, 1.495, 0.69],
        [near ? 0.142 : 0.175, 1.526, 0.735],
        [0.129, 1.573, 0.774],
        [0.128, 1.622, 0.797],
        [0.102, 1.698, 0.802],
        [0.059, 1.744, 0.804],
        [0, 1.76, 0.804],
      ]),
      ([x, y]) => [x, Math.max(0, y - 1.56), 0.03],
      0.05,
      0.014,
      neck,
    );

    // Independent cheek and crown measurements keep both eyes uncovered.
    const bit = near ? 0.127 : 0.088;
    const cheek = near
      ? [
          [bit, 2.269, 1.389],
          [0.122, 2.274, 1.347],
          [0.129, 2.292, 1.266],
          [0.14, 2.312, 1.2],
          [0.171, 2.337, 1.132],
          [0.185, 2.362, 1.082],
          [0.157, 2.401, 1.024],
          [0.15, 2.435, 0.995],
          [0.13, 2.46, 0.939],
          [0.087, 2.46, 0.899],
          [0, 2.459, 0.88],
        ]
      : [
          [bit, 2.269, 1.389],
          [0.089, 2.274, 1.347],
          [0.099, 2.292, 1.266],
          [0.112, 2.312, 1.2],
          [0.147, 2.337, 1.132],
          [0.16, 2.362, 1.082],
          [0.159, 2.401, 1.024],
          [0.168, 2.435, 0.995],
          [0.166, 2.46, 0.939],
          [0.097, 2.468, 0.899],
          [0, 2.459, 0.88],
        ];
    belt(
      mirror(cheek),
      ([x, y, z]) => [x, Math.max(0, y - 2.404), Math.min(0, z - 0.972)],
      0.041,
      0.012,
      head,
    );
    const throat = near
      ? [
          [bit, 2.259, 1.389],
          [0.119, 2.245, 1.342],
          [0.101, 2.229, 1.268],
          [0.085, 2.211, 1.218],
          [0.054, 2.19, 1.196],
          [0, 2.184, 1.192],
        ]
      : [
          [bit, 2.259, 1.389],
          [0.083, 2.245, 1.342],
          [0.068, 2.229, 1.268],
          [0.059, 2.211, 1.218],
          [0.037, 2.19, 1.196],
          [0, 2.184, 1.192],
        ];
    belt(mirror(throat), ([x, y]) => [x, y - 2.278, 0], 0.029, 0.01, head);
    buckle([side * (near ? 0.183 : 0.156), 2.329, 1.159], side, 0.027, 1.16, head);
    tube(
      sequence(formation ? 8 : 18, (t) => [
        side * bit,
        2.269 + 0.027 * Math.sin(t * Math.PI * 2),
        1.389 + 0.027 * Math.cos(t * Math.PI * 2),
      ]),
      normal,
      0.006,
      iron,
      head,
      formation ? 4 : 7,
    );
  }
  belt(
    [
      [-0.088, 2.269, 1.389],
      [-0.084, 2.326, 1.402],
      [-0.069, 2.364, 1.407],
      [-0.045, 2.388, 1.413],
      [-0.018, 2.4, 1.414],
      [0.019, 2.402, 1.414],
      [0.056, 2.394, 1.414],
      [0.084, 2.376, 1.41],
      [0.105, 2.352, 1.404],
      [0.119, 2.317, 1.399],
      [0.127, 2.269, 1.389],
    ],
    ([x, y]) => [x - 0.014, y - 2.284, 0],
    0.041,
    0.011,
    head,
  );
}
