import { paintSurface } from './paint-surface.mjs';
import { smooth } from './import-sculpt.mjs';

// Coordinates across the tilted brow, above the eye line and out from the face.
function face(x, y, z) {
  const u = 0.814 * x - 0.581 * z - 26;
  return [u, y - 416 - 0.136 * u, 0.581 * x + 0.814 * z];
}

// Relax the folded outer brow across UV seams. Keep the nose and cheek
// planes intact, then project the eyelids onto the finished geometry.
export function shapeBrow(nodes, brow) {
  for (const [key, p] of nodes) {
    const [u, v, f] = face(...p.xyz),
      a = Math.abs(u);
    const strength =
      smooth((a - 3) / 10) *
      smooth((49 - a) / 10) *
      smooth((v + 16) / 9) *
      smooth((24 - v) / 10) *
      smooth((f + 15) / 14);
    if (!strength) continue;
    p.strength = strength;
    p.shaped = p.xyz;
    brow.set(key, p);
  }
  for (let pass = 0; pass < 14; pass++) {
    const next = [];
    for (const p of brow.values()) {
      const avg = [0, 0, 0];
      for (const n of p.neighbors)
        for (let k = 0; k < 3; k++) avg[k] += (n.shaped ?? n.xyz)[k] / p.neighbors.size;
      next.push(p.shaped.map((v, k) => v + 0.48 * p.strength * (avg[k] - v)));
    }
    let i = 0;
    for (const p of brow.values()) p.shaped = next[i++];
  }
  for (const p of brow.values()) {
    const [u, v, f] = face(...p.shaped);
    const d =
      p.strength * (14 - 0.013 * u * u + 5 * smooth((v + 1) / 11) + 2 * smooth((-v - 2) / 11) - f);
    p.shaped[0] += 0.581 * d;
    p.shaped[2] += 0.814 * d;
    const normal = [
      -0.581 - 0.814 * 0.026 * u,
      -0.29 * Math.sin((v + 2) * 0.24),
      0.814 - 0.581 * 0.026 * u,
    ];
    p.normal = normal.map((v) => v / Math.hypot(...normal));
  }
}
function hair(x, y, z, r, g, b) {
  if (
    y < 302 ||
    y > 451 ||
    x < -122 ||
    x > 99 ||
    r > 148 ||
    g < r * 0.58 ||
    b > r * 0.89 ||
    b < r * 0.45
  )
    return false;
  const [u, v, f] = face(x, y, z);
  // Exclude the cheeks, the underside of the nose and the cap binding.
  if (f > -23 && v > -18) return false;
  if (Math.abs(u) < 14 && v > -25 && f > 14) return false;
  if (v > 8 && f < -20 && r > 100) return false;
  return (y > 319 && v < -16 && f > -30) || (y > 314 && f < -26 && v < 22);
}
export function hairMask(body, albedo, info) {
  const strands = [];
  for (const [i, p] of body.points.entries()) {
    const u = Math.floor(body.uvs[i * 2] * info.width),
      v = Math.floor(body.uvs[i * 2 + 1] * info.height);
    const k = (v * info.width + u) * 3;
    if (hair(...p, albedo[k], albedo[k + 1], albedo[k + 2])) strands.push(i);
  }
  // A vertex on the beard boundary can also tint a whole triangle of
  // light skin. Keep a one-edge transition at the cheek and ear.
  const dark = new Set(strands);
  const border = new Set();
  for (let i = 0; i < body.indices.length; i += 3) {
    const tri = body.indices.slice(i, i + 3);
    if (tri.some((v) => !dark.has(v))) for (const v of tri) border.add(v);
  }
  return strands.filter((i) => !border.has(i));
}
function eye(u, v, f, r, g, b) {
  const a = Math.abs(u);
  if (f < -12 || a > 47 || v < -13 || v > 23) return;
  const x = u - (u < 0 ? -22 : 22),
    y = v + 0.7;
  if (Math.abs(x) < 11.6 && Math.abs(y) < 6) {
    const arch = 1 - (x / 11.6) ** 2,
      top = 2.95 * arch + Math.sign(u) * 0.065 * x,
      bottom = -3.05 * arch;
    if (y > bottom - 0.92 && y < top + 1.35) {
      if (y > top) return [45, 25, 18];
      if (y < bottom) return [119, 67, 48];
      if (Math.hypot(x + 1.15, y - 1.6) < 0.8) return [247, 226, 194];
      const d = Math.hypot(x, y - 0.68);
      if (d < 1.92) return [22, 13, 9];
      if (d < 3.36) return [102, 59, 28];
      if (d < 4.2) return [47, 25, 16];
      return [172, 142, 116];
    }
  }
  // Repaint the brows as two separate tapered arcs above the sockets.
  const h = 7.6 + 0.23 * (a - 11) - 0.014 * Math.max(0, a - 25) ** 2;
  const taper = smooth((a - 4) / 8) * smooth((45 - a) / 15);
  if (Math.abs(v - h) < 4.6 * taper) {
    const grain = 4 * Math.sin(2.6 * u - v * 0.78) + 3 * Math.sin(v * 0.9 + 0.35 * u);
    return [73 + grain, 46 + grain, 32 + grain];
  }
  if ((a > 7 && v > -10 && v < 16) || r < 132 || b > r * 0.74) {
    const shade =
      181 +
      7 * smooth((v + 4) / 12) -
      14 * smooth((a - 26) / 18) -
      28 * smooth((6 - Math.abs(v)) / 6);
    const t = Math.max(
      r < 131 && v > 2 ? 1 : 0,
      smooth((a - 4) / 8) * smooth((47 - a) / 11) * smooth((v + 12) / 8) * smooth((22 - v) / 6),
    );
    return [r + (shade - r) * t, g + (shade * 0.676 - g) * t, b + (shade * 0.49 - b) * t];
  }
}

export function paintRedSword(source) {
  const { albedo } = source;
  const original = Buffer.from(albedo);
  const painted = [],
    coverage = new Uint8Array(albedo.length / 3);
  const point = (i) => source.regions.get(i).shaped ?? source.point(i);
  paintSurface(
    { ...source, faces: source.indices, point },
    () => true,
    (i, x, y, z) => {
      coverage[i / 3] = 1;
      const r = original[i],
        g = original[i + 1],
        b = original[i + 2];
      if (y > 300) {
        const corrected = eye(...face(x, y, z), r, g, b);
        if (corrected) {
          albedo.set(corrected, i);
          painted.push(i / 3);
        } else if (hair(x, y, z, r, g, b)) {
          const light = Math.max(0.35, Math.min(1.38, (r + g) / 139));
          albedo.set([100 * light, 65 * light, 43 * light], i);
        }
        return;
      }
      // Recover the raised ivory cross on the oxblood shield, preserving
      // its source stitching, rivets and iron boss.
      const radius = Math.hypot(0.8 * x - 0.6 * z - 121, y);
      if (
        0.6 * x + 0.8 * z - 0.04 * y > 114 &&
        radius < 173 &&
        radius > 44 &&
        g > 45 &&
        b < r * 0.84
      ) {
        const value = Math.min(237, 1.34 * r + 20);
        albedo.set([value, value * 0.867, value * 0.68], i);
        return;
      }
      if (Math.hypot(x + 63, y - 246) < 30 && z > 13 && g > 80) {
        albedo.set([Math.min(248, r * 1.12), g * 0.93, b * 0.63], i);
        return;
      }
      const fibre = 3 * Math.sin(x * 5 + 0.68 * y) + 2 * Math.cos(y * 4 - 0.44 * x);
      // Remove pale projections of the trim through the mantle, and steel
      // fragments projected from the blade onto the hem and the boots.
      if (y < -135 && y > -260 && z < -179 && x > -140 && x < 94 && g > 0.39 * r) {
        const value = 79 + fibre + 5 * Math.sin(0.133 * x + 0.015 * y);
        albedo.set([value, 0.26 * value, 0.365 * value], i);
      } else if (y < -365 && b > 0.76 * r && r > 40) {
        const value = 72 + fibre + 0.22 * (r - 75);
        albedo.set([value, 0.55 * value, 0.32 * value], i);
      } else if (y < -155 && y > -254 && z > -58 && z < 30 && Math.abs(x) < 55 && b > r * 0.79) {
        const value = 78 + fibre;
        albedo.set([value, 0.29 * value, 0.37 * value], i);
      }
    },
  );
  // Pad the repaired eye islands before filtering down to game resolution.
  const w = source.info.width;
  let start = 0;
  for (let pass = 0; pass < 6; pass++) {
    const end = painted.length;
    for (; start < end; start++) {
      const i = painted[start];
      for (const n of [i - 1, i + 1, i - w, i + w]) {
        if (n < 0 || n >= coverage.length || coverage[n]) continue;
        coverage[n] = 1;
        albedo.copy(albedo, n * 3, i * 3, i * 3 + 3);
        painted.push(n);
      }
    }
  }
}
