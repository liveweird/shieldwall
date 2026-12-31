// Coordinates are measured in thousandths of the sculpt unit after yaw alignment.
// Each row gives source height, lateral and forward centres and target forward
// centre (metres). Keep toe volumes intact below the last joint.
const limbs = {
  FL: [
    [-310, 9, 214, 0.233],
    [-260, 0, 207, 0.237],
    [-170, -8, 198, 0.213],
    [-95, -13, 192, 0.197],
    [-32, -18, 207, 0.221],
  ],
  FR: [
    [-317, -140, 300, 0.233],
    [-263, -144, 290, 0.237],
    [-168, -156, 270, 0.213],
    [-95, -161, 259, 0.197],
    [-32, -155, 255, 0.221],
  ],
  HL: [
    [-323, 104, -297, -0.258],
    [-280, 87, -294, -0.272],
    [-211, 69, -284, -0.281],
    [-145, 56, -237, -0.221],
    [-70, 44, -205, -0.176],
    [-28, 39, -196, -0.177],
  ],
  HR: [
    [-341, -105, -144, -0.258],
    [-280, -105, -165, -0.272],
    [-219, -108, -183, -0.281],
    [-145, -130, -155, -0.221],
    [-70, -132, -166, -0.176],
    [-28, -128, -180, -0.177],
  ],
};
const sole = { FL: -353, FR: -362, HL: -368, HR: -386 };
const stride = { FL: -0.018, FR: 0.018, HL: -0.034, HR: 0.034 };
export const pivots = {
  Root: [null, 0, 0, 0],
  Neck: ['Root', 0, 0.475, 0.177],
  Head: ['Neck', 0, 0.63, 0.318],
  Tail: ['Root', 0, 0.48, -0.308],
};
for (const leg of Object.keys(limbs)) {
  const front = leg[0] === 'F',
    x = (leg[1] === 'L' ? 1 : -1) * (front ? 0.078 : 0.073);
  const offset = stride[leg];
  pivots['Upper.' + leg] = ['Root', x, 0.454, front ? 0.252 : -0.221];
  pivots['Lower.' + leg] = [
    'Upper.' + leg,
    x,
    front ? 0.298 : 0.311,
    (front ? 0.197 : -0.176) + offset * 0.5,
  ];
  pivots['Ankle.' + leg] = [
    'Lower.' + leg,
    x,
    front ? 0.112 : 0.166,
    (front ? 0.237 : -0.281) + offset,
  ];
  pivots['Paw.' + leg] = ['Ankle.' + leg, x, 0.046, (front ? 0.233 : -0.258) + offset];
}
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (t) => Math.max(0, Math.min(1, t));
function ramp(a, b, v) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export function aligned(x, y, z) {
  return [435 * x + 900 * z, 1000 * y, -900 * x + 435 * z];
}

function legPoint(leg, x, y, z, up) {
  const chain = limbs[leg];
  let i = 1;
  while (i < chain.length - 1 && y > chain[i][0]) i++;
  const a = chain[i - 1],
    b = chain[i],
    t = clamp((y - a[0]) / (b[0] - a[0]));
  const dx = x - mix(a[1], b[1], t),
    dz = z - mix(a[2], b[2], t);
  // The near toes splay away from the limb. Return them beneath the wrist.
  const angle =
    (leg === 'HL' ? 0.42 : leg === 'FL' ? 0.33 : leg === 'FR' ? 0.16 : 0.01) * ramp(-266, -327, y);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const foot = Math.max(0, y - sole[leg] - 0.07 * dx - 1.6) * 0.00104;
  return [
    pivots['Upper.' + leg][1] + 0.00098 * (dx * c - dz * s),
    mix(foot, up, ramp(-319, -102, y)),
    mix(a[3], b[3], t) + stride[leg] * ramp(0, -168, y) + 0.00104 * (dx * s + dz * c),
  ];
}
export function fit([x, y, z]) {
  // The rump, ribcage and base of the neck drift laterally in opposite directions.
  const haunch = ramp(-48, -195, z);
  const center = -91 + 42 * haunch + 61 * ramp(-241, -385, z) + 12 * ramp(135, 300, z);
  const lateral = (x - center) * mix(0.001, 0.00077, haunch);
  const up =
    0.38 +
    0.001 * y -
    0.013 * haunch * ramp(-142, 130, y) +
    0.062 * ramp(-290, -446, z) * ramp(93, 271, y);
  const forward = 0.001075 * z + 0.027 * ramp(-320, -540, z);
  // Turn the skull as a unit about the neck. The sculpt looked 45 degrees
  // off axis, with the nose beyond the outside shoulder.
  const head = ramp(13, 177, y + 0.25 * (z - 281)) * ramp(119, 265, z);
  const u = x + 66,
    v = z - 298;
  const yaw = -0.58;
  const body = [
    mix(lateral, 0.00103 * (Math.cos(yaw) * u + Math.sin(yaw) * v), head),
    up + 0.073 * head,
    mix(forward, 0.321 + 0.00106 * (Math.cos(yaw) * v - Math.sin(yaw) * u), head),
  ];
  const front = z > 0;
  // Keep the low sternum between the two forelegs attached to the chest.
  const chest = mix(1, ramp(8, 51, Math.abs(x + 86)), ramp(-141, -105, y));
  const reach = front ? ramp(62, 157, z) * chest : ramp(-53, -104, z);
  const mask = ramp(25, -107, y) * mix(1, reach, ramp(-208, -114, y));
  if (mask === 0) return body;
  const side = front ? ramp(-112, -61, x) : ramp(-71, -12, x);
  const left = legPoint(front ? 'FL' : 'HL', x, y, z, up),
    right = legPoint(front ? 'FR' : 'HR', x, y, z, up);
  return body.map((value, i) => mix(value, mix(right[i], left[i], side), mask));
}

export function weights([x, y, z]) {
  const tail = ramp(-0.267, -0.362, z) * ramp(0.352, 0.437, y);
  const neck = ramp(0.43, 0.604, y + 0.44 * (z - 0.195)) * ramp(0.045, 0.222, z);
  const head = ramp(0.241, 0.374, z + 0.46 * (y - 0.618));
  const front = z > 0;
  const id = (front ? 'F' : 'H') + (x > 0 ? 'L' : 'R');
  // Fade into the barrel on the inner thighs and between the elbows.
  // Overlap the shoulder and hip with the neck and tail gradients so that
  // surface triangles straddling a joint follow both sides of the motion.
  const torso = ramp(0.044, 0.174, Math.abs(z)) * ramp(0.008, 0.061, Math.abs(x));
  const upper = (1 - neck - tail) * ramp(0.485, 0.278, y) * mix(1, torso, ramp(0.185, 0.25, y));
  const lower = ramp(0.064, -0.064, y - pivots['Lower.' + id][2]);
  const ankle = ramp(0.038, -0.038, y - pivots['Ankle.' + id][2]);
  const paw = ramp(0.069, 0.033, y);
  return {
    Root: 1 - upper - neck - tail,
    Tail: tail,
    Neck: neck * (1 - head),
    Head: neck * head,
    ['Upper.' + id]: upper * (1 - lower),
    ['Lower.' + id]: upper * lower * (1 - ankle),
    ['Ankle.' + id]: upper * lower * ankle * (1 - paw),
    ['Paw.' + id]: upper * lower * ankle * paw,
  };
}
