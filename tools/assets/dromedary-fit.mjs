// Source coordinates in thousandths after yaw alignment. Each row tracks the centre
// of one limb (height, lateral, forward) and the desired forward position in metres.
const limbs = {
  FL: [
    [-321, 58, 69, 0.68],
    [-259, 52, 71, 0.65],
    [-165, 41, 76, 0.63],
    [-90, 37, 76, 0.615],
    [-35, 39, 81, 0.617],
    [32, 35, 90, 0.62],
  ],
  FR: [
    [-321, -38, 226, 0.68],
    [-259, -42, 212, 0.65],
    [-165, -55, 186, 0.63],
    [-90, -66, 162, 0.615],
    [-35, -83, 148, 0.617],
    [32, -91, 147, 0.62],
  ],
  HL: [
    [-333, 85, -398, -0.805],
    [-276, 73, -395, -0.873],
    [-168, 48, -390, -0.93],
    [-91, 47, -353, -0.816],
    [-35, 37, -327, -0.765],
    [37, 30, -316, -0.74],
  ],
  HR: [
    [-333, -57, -215, -0.805],
    [-276, -58, -237, -0.873],
    [-168, -62, -282, -0.93],
    [-91, -86, -274, -0.816],
    [-35, -92, -271, -0.765],
    [37, -90, -279, -0.74],
  ],
};
const sole = { FL: -379.54, FR: -382.82, HL: -397.53, HR: -407.9 };
const turnout = { FL: 0.61, FR: 0.06, HL: 0.45, HR: -0.06 };
const stagger = { FL: -0.04, FR: 0.04, HL: -0.055, HR: 0.055 };
export const pivots = {
  Root: [null, 0, 0, 0],
  Neck: ['Root', 0, 1.51, 0.65],
  Head: ['Neck', 0, 2.24, 1.1],
  Tail: ['Root', 0, 1.63, -1.03],
};
for (const id of Object.keys(limbs)) {
  const f = id[0] === 'F',
    x = (id[1] === 'L' ? 1 : -1) * (f ? 0.188 : 0.192),
    step = stagger[id];
  pivots['Upper.' + id] = ['Root', x, f ? 1.36 : 1.43, f ? 0.62 : -0.74];
  pivots['Lower.' + id] = ['Upper.' + id, x, f ? 0.74 : 0.745, (f ? 0.63 : -0.93) + step * 0.52];
  pivots['Ankle.' + id] = ['Lower.' + id, x, f ? 0.274 : 0.229, (f ? 0.68 : -0.805) + step];
  pivots['Paw.' + id] = ['Ankle.' + id, x, f ? 0.112 : 0.108, (f ? 0.705 : -0.766) + step];
}
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (t) => Math.min(1, Math.max(0, t));
function ramp(a, b, v) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export function aligned(x, y, z) {
  return [390 * x + 921 * z, 1000 * y, -921 * x + 390 * z];
}

function limb(id, x, y, z, up) {
  const chain = limbs[id];
  let i = 1;
  while (i < chain.length - 1 && y > chain[i][0]) i++;
  const a = chain[i - 1],
    b = chain[i],
    t = clamp((y - a[0]) / (b[0] - a[0]));
  const dx = x - mix(a[1], b[1], t),
    dz = z - mix(a[2], b[2], t);
  // Undo the splay around each ankle while keeping both toes and the heel pad together.
  const angle = turnout[id] * ramp(-275, -349, y);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const pad = Math.max(0, y - sole[id] - 0.079 * dx - 3.1) * 0.00314;
  return [
    pivots['Upper.' + id][1] + 0.00273 * (dx * c - dz * s),
    mix(pad, up, ramp(-346, -140, y)),
    mix(a[3], b[3], t) + stagger[id] * ramp(0, -320, y) + 0.00313 * (dx * s + dz * c),
  ];
}

// The brush hangs beside the near hock in the source projection.
function tailMask(y, z) {
  const edge = -412 + 29 * ramp(35, 137, y) - 29 * ramp(-70, -155, y);
  return ramp(edge + 8, edge - 9, z);
}

export function fit([x, y, z]) {
  const tail = tailMask(y, z);
  const rump = ramp(50, -260, z);
  const hump = ramp(140, 337, y) * ramp(120, -70, z);
  const neck = ramp(130, 245, z);
  const mid = mix(
    -34 - 11 * ramp(55, -90, z) + 13 * ramp(-247, -360, z) + 14 * ramp(-45, 124, z),
    -76,
    hump,
  );
  const center = mix(mix(mid, -29 - 0.105 * (y - 120), neck), -40 + 0.314 * (130 - y), tail);
  const lateral = (x - center) * mix(0.00309, 0.00328, neck);
  const up = 1.272 + 0.00332 * y - 0.055 * rump + 0.04 * neck - 0.066 * hump;
  const forward = 0.00327 * z + 0.191 + 0.0008 * (x - center) * ramp(170, 29, y) * (1 - tail);
  // Correct the skull's yaw and roll together, blending down the curved neck.
  const head = neck * ramp(122, 256, y + 0.24 * (z - 282));
  const u = x + 30,
    v = z - 349,
    across = 0.919 * u - 0.394 * v;
  const along = 0.919 * v + 0.394 * u,
    crown = y - 316 - 0.078 * across;
  // Raise the flattened ear tips and draw the protruding upper lids back
  // toward the skull. The far ear starts lower than the near one.
  const ear = ramp(23, 51, Math.abs(across)) * ramp(-43, -69, along) * ramp(313, 361, y);
  const lid = ramp(-43, -17, along) * ramp(21, 8, along) * ramp(299, 311, y) * ramp(338, 327, y);
  const cheek =
    across + Math.sign(across) * (10 * ear - 0.73 * lid * Math.max(0, Math.abs(across) - 47));
  const body = [
    mix(lateral, cheek * 0.0031, head),
    mix(
      up,
      2.392 + 0.0028 * crown - 0.00061 * Math.max(0, crown) + ear * (across < 0 ? 0.045 : 0.022),
      head,
    ),
    mix(forward, 1.217 + 0.00315 * along, head),
  ];
  // The far legs are displaced fore and aft by nearly a full leg width.
  // Fade the correction into the upper shoulder and pelvis, leaving the belly fixed.
  const front = z > 0;
  const split = front ? mix(-20, 12, ramp(-75, -306, y)) : -8;
  const side = ramp(split - 20, split + 20, x);
  const reach = front ? ramp(16, 54, z) : ramp(-119, -214, z);
  const separate = ramp(8, 51, Math.abs(x - split));
  const mask = (1 - tail) * ramp(95, -99, y) * mix(1, reach * separate, ramp(-97, -42, y));
  if (!mask) return body;
  const left = limb(front ? 'FL' : 'HL', x, y, z, up),
    right = limb(front ? 'FR' : 'HR', x, y, z, up);
  const result = body.map((a, k) => mix(a, mix(right[k], left[k], side), mask));
  // Tuck the spur between the thighs back against the flank.
  const tuck =
    ramp(55, 16, Math.abs(x + 32)) *
    ramp(-156, -205, z) *
    ramp(-266, -223, z) *
    ramp(15, -38, y) *
    ramp(-85, -46, y);
  result[1] += 0.096 * tuck;
  result[2] -= 0.058 * tuck;
  return result;
}

export function weights([x, y, z], [, sy, sz]) {
  const tail = tailMask(sy, sz);
  const neck = ramp(0.57, 0.98, z + 0.19 * (y - 1.6)) * ramp(1.16, 1.48, y);
  const head = ramp(2.07, 2.32, y + 0.28 * (z - 1.11));
  const front = z > 0,
    id = (front ? 'F' : 'H') + (x > 0 ? 'L' : 'R');
  const side = ramp(0.025, 0.143, Math.abs(x)) * ramp(0.19, 0.54, Math.abs(z));
  const upper = (1 - tail - neck) * ramp(1.61, 1.0, y) * mix(1, side, ramp(0.82, 1.07, y));
  const lower = ramp(0.138, -0.138, y - pivots['Lower.' + id][2]);
  const ankle = ramp(0.083, -0.083, y - pivots['Ankle.' + id][2]);
  const paw = ramp(0.157, 0.074, y);
  return {
    Root: 1 - tail - neck - upper,
    Tail: tail,
    Neck: neck * (1 - head),
    Head: neck * head,
    ['Upper.' + id]: upper * (1 - lower),
    ['Lower.' + id]: upper * lower * (1 - ankle),
    ['Ankle.' + id]: upper * lower * ankle * (1 - paw),
    ['Paw.' + id]: upper * lower * ankle * paw,
  };
}
