import { jointIndex, loft } from './driver-loft.mjs';
const skin = 0;
const shadedSkin = 1;
const leather = 3;

function addHand(body, patch, grip, side) {
  const sign = side === 'R' ? 1 : -1;
  const hand = jointIndex.get('Hand.' + side);
  const forearm = jointIndex.get('LowerArm.' + side);
  const vertical = [sign * -0.22, 1, 0.04];
  const point = ([x, y, z]) => [grip[0] + sign * (x - 0.22 * y), grip[1] + y, grip[2] + z];
  const section = ([x, y, z, width, height]) => [point([x, y, z]), width, height];
  const wrist = [
    [0.003, -0.018, -0.086, 0.014, 0.018],
    [0.007, -0.017, -0.069, 0.02, 0.024],
    [0.01, -0.017, -0.054, 0.021, 0.024],
    [0.013, -0.018, -0.042, 0.026, 0.029],
    [0.018, -0.02, -0.03, 0.025, 0.035],
    [0.02, -0.021, -0.02, 0.022, 0.037],
    [0.02, -0.021, -0.009, 0.018, 0.035],
    [0.022, -0.019, 0.001, 0.012, 0.03],
  ];
  patch(skin, () =>
    loft(body, wrist.map(section), vertical, (row) => [hand, forearm, [1, 0.73, 0.3][row] ?? 0]),
  );
  const fingers = [
    { height: 0.006, curl: 0.93, width: 0.0111 },
    { height: -0.014, curl: 1, width: 0.0105 },
    { height: -0.033, curl: 0.92, width: 0.0098 },
    { height: -0.05, curl: 0.77, width: 0.0085 },
  ];
  for (const { height, curl, width } of fingers) {
    const sections = [
      [0.024, 0, -0.029, 1, 1],
      [0.028, -0.0005, -0.014, 1.03, 1],
      [0.028, -0.001, 0.002, 0.94, 1],
      [0.021, -0.002, 0.014, 1.04, 0.99],
      [0.011, -0.0035, 0.017, 0.94, 0.96],
      [-0.001, -0.0045, 0.012, 0.77, 0.89],
      [-0.006, -0.0045, 0.003, 0.77, 0.85],
      [-0.004, -0.0038, -0.006, 0.62, 0.63],
    ].map(([x, y, z, depth, thickness]) =>
      section([x, height + y, z * curl, width * depth, width * thickness]),
    );
    patch(skin, () => loft(body, sections, vertical, () => [hand, 0, 0]));
  }
  // The thumb lies on the index finger and pins the rein against it.
  const thumb = [
    [-0.006, 0.004, -0.042, 0.016, 0.015],
    [-0.01, 0.013, -0.03, 0.016, 0.014],
    [-0.013, 0.02, -0.018, 0.014, 0.013],
    [-0.014, 0.023, -0.006, 0.0115, 0.0118],
    [-0.011, 0.021, 0.006, 0.011, 0.01],
    [-0.005, 0.016, 0.014, 0.01, 0.0085],
    [0.001, 0.011, 0.016, 0.007, 0.006],
  ];
  patch(shadedSkin, () => loft(body, thumb.map(section), vertical, () => [hand, 0, 0]));
}

function addSlack(body, patch, grips) {
  // The two animated leads exit forward from the fists. Between the hands,
  // the spare length hangs toward the lap and blends between both wrist joints.
  const sections = Array.from({ length: 19 }, (_, i) => {
    const t = i / 18;
    const sag = Math.sin(Math.PI * t);
    return [
      [
        grips.L[0] + (grips.R[0] - grips.L[0]) * (t - 0.13 * Math.sin(2 * Math.PI * t)),
        grips.L[1] + (grips.R[1] - grips.L[1]) * t - 0.12 * sag,
        grips.L[2] + (grips.R[2] - grips.L[2]) * t - 0.057 * sag,
      ],
      0.0057,
      0.0027,
    ];
  });
  const left = jointIndex.get('Hand.L');
  const right = jointIndex.get('Hand.R');
  patch(leather, () =>
    loft(body, sections, [0, 0, 1], (row) => [left, right, row / (sections.length - 1)], 6),
  );
}

/** Rebuild the fists and the slack of the reins at the measured hand joints. */
export function addDriverHands(body, patch, grips) {
  addHand(body, patch, grips.L, 'L');
  addHand(body, patch, grips.R, 'R');
  addSlack(body, patch, grips);
}
