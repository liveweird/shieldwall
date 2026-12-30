// Landmarks measured on the owner's bare_horse.glb after aligning its long axis.
// Source coordinates are in thousandths of the sculpt unit. Rig pivots are in metres.
const limbs = {
  // For each landmark: source height, lateral centre, forward centre, fitted forward centre.
  FL: [
    [-395, 63, 230, 0.48],
    [-310, 49, 204, 0.44],
    [-210, 42, 216, 0.46],
    [-115, 42, 218, 0.47],
    [-50, 50, 219, 0.48],
  ],
  FR: [
    [-397, -10, 350, 0.62],
    [-310, -22, 315, 0.56],
    [-210, -39, 291, 0.54],
    [-115, -59, 269, 0.52],
    [-50, -88, 247, 0.51],
  ],
  HL: [
    [-390, 119, -292, -0.59],
    [-305, 105, -317, -0.64],
    [-180, 81, -291, -0.65],
    [-95, 70, -245, -0.52],
    [-50, 65, -228, -0.48],
  ],
  HR: [
    [-404, -49, -119, -0.42],
    [-305, -51, -170, -0.49],
    [-180, -62, -209, -0.55],
    [-95, -87, -196, -0.46],
    [-50, -94, -194, -0.44],
  ],
};

export const pivots = {
  Root: [null, 0, 0, 0],
  Neck: ['Root', 0, 1.12, 0.41],
  Head: ['Neck', 0, 1.57, 0.745],
  Tail: ['Root', 0, 1.22, -0.67],
};
for (const [leg, chain] of Object.entries(limbs)) {
  const front = leg[0] === 'F';
  const x = (leg[1] === 'L' ? 1 : -1) * (front ? 0.127 : 0.143);
  pivots['Upper.' + leg] = ['Root', x, front ? 0.99 : 1.03, chain[4][3]];
  pivots['Lower.' + leg] = ['Upper.' + leg, x, front ? 0.44 : 0.49, chain[2][3]];
  pivots['Hoof.' + leg] = ['Lower.' + leg, x, 0.16, chain[1][3]];
}
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (t) => Math.max(0, Math.min(1, t));
function ramp(a, b, v) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function aligned(x, y, z) {
  const forward = -858 * x + 514 * z;
  return [514 * x + 858 * z, 1000 * y - 0.085 * forward, forward];
}

function tailMask(y, z) {
  // The hock and the tail overlap in profile near the top of the leg.
  // Below the bend the tail clears the back of the pastern entirely.
  const low = ramp(-151, -217, y);
  return ramp(mix(-334, -301, ramp(-104, 80, y)) - 32 * low, -360 - 30 * low, z);
}
// With a single oblique reference, depth errors vary from the nose to the croup.
// Recenter the barrel, reduce the high croup and recover the jaw's centre line.
export function fit([x, y, z]) {
  const face = ramp(263, 375, z) * ramp(50, 119, y);
  const mid = -43 + 16 * ramp(64, 222, Math.abs(z));
  const tail = tailMask(y, z);
  const center = mix(
    mix(mid, 4 + 0.31 * (z - 390) + 0.062 * (235 - y), face),
    -23 + 0.32 * (188 - y),
    tail,
  );
  const width = mix(0.00196, 0.00231, Math.max(face, tail, ramp(84, 224, y)));
  const lateral = (x - center) * width;
  const up =
    (y + 397) * 0.0023 -
    0.09 * ramp(-64, -223, z) * ramp(-98, 159, y) +
    0.117 * ramp(92, 293, y) * ramp(75, 274, z);
  // The far eye was 7 cm ahead of the near one. Undo the shear across
  // the brow, fading into the neck and tapering off toward the nostrils.
  const brow = face * ramp(105, 218, y) * ramp(332, 265, y);
  const forward = z * 0.00211 + 0.094 * ramp(280, 463, z) + 0.35 * lateral * brow;
  const level = up - 0.096 * lateral * brow;
  const front = z > 0;
  // At the belly only pull the outside of each haunch. Keep the tail separate
  // where it hangs beside the near hock and blend through the fleshy shoulder.
  const legMask = (front ? ramp(108, 171, z) : ramp(-17, -72, z) * (1 - tail)) * ramp(20, -124, y);
  if (!legMask) return [lateral, level, forward];
  const split = front ? mix(-12, 23, ramp(-155, -384, y)) : 5;
  const side = ramp(
    split - 16,
    split + 16,
    front ? x - 0.4 * (z - mix(241, 288, ramp(-136, -393, y))) : x,
  );
  function leg(id) {
    const chain = limbs[id];
    let i = 1;
    while (i < chain.length - 1 && y > chain[i][0]) i++;
    const a = chain[i - 1],
      b = chain[i],
      t = clamp((y - a[0]) / (b[0] - a[0]));
    const dx = x - mix(a[1], b[1], t);
    const dz = z - mix(a[2], b[2], t);
    // Flatten only the contact patch. Preserve the angle of the pastern.
    const height = y - chain[0][0] - 0.067 * dx;
    const foot = Math.max(0, height - 2) * 0.00231;
    const scale = front ? 0.00219 : 0.002;
    return [
      pivots['Upper.' + id][1] + scale * dx,
      mix(foot, up, ramp(-330, -135, y)),
      mix(a[3], b[3], t) + scale * dz,
    ];
  }
  const right = leg(front ? 'FR' : 'HR'),
    left = leg(front ? 'FL' : 'HL');
  return [lateral, up, forward].map((v, i) => mix(v, mix(right[i], left[i], side), legMask));
}

export function weights([x, y, z], [, rawY, rawZ]) {
  const tail = tailMask(rawY, rawZ);
  if (tail > 0) return { Root: 1 - tail, Tail: tail };
  const neck = ramp(1.05, 1.42, y + 0.43 * (z - 0.42)) * ramp(0.035, 0.38, z);
  if (neck > 0) {
    const head = ramp(0.592, 0.78, z + 0.35 * (1.56 - y));
    return { Root: 1 - neck, Neck: neck * (1 - head), Head: neck * head };
  }
  const front = z > 0;
  const limb = (front ? 'F' : 'H') + (x > 0 ? 'L' : 'R');
  // The toe of the forward hind hoof reaches under the belly in profile.
  // Restrict the torso mask to the height of the shoulder/haunch blend.
  const upper =
    ramp(1.13, 0.718, y) *
    mix(1, ramp(0.17, 0.398, Math.abs(z)), ramp(0.33, 0.59, y)) *
    mix(1, ramp(0.008, 0.127, Math.abs(x)), ramp(0.7, 0.94, y));
  const lower = ramp(0.13, -0.13, y - pivots['Lower.' + limb][2]);
  const hoof = ramp(0.227, 0.107, y);
  return {
    Root: 1 - upper,
    ['Upper.' + limb]: upper * (1 - lower),
    ['Lower.' + limb]: upper * lower * (1 - hoof),
    ['Hoof.' + limb]: upper * hoof,
  };
}
