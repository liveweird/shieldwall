import { bakeSculpt } from './bake-sculpt.mjs';

// The sword side of the original atlas contains white, black and stretched
// patches. Follow the sculpted garment boundaries in the level bind pose.
const wool = [42, 73, 73, 227],
  shadow = [31, 49, 49],
  ochre = [207, 147, 66, 182],
  braid = [122, 77, 32],
  thread = [232, 180, 94],
  linen = [154, 132, 108, 226],
  hide = [91, 57, 38, 172],
  welt = [55, 35, 27],
  skin = [198, 131, 92],
  iron = [140, 139, 139, 108, 185],
  edge = [190, 177, 157, 94, 186],
  bronze = [188, 137, 77, 110, 184];
const tint = ([r, g, b, a, m], f) => [r * f, g * f, b * f, a, m];
const { sin, cos, abs, hypot } = Math;
function border(height, along, width) {
  const v = height / width;
  if (v < 0.09 || v > 0.92) return shadow;
  if (v < 0.16 || v > 0.84) return thread;
  const zig = abs(((along / width + 60) % 1) - 0.5);
  if (abs(v - 0.23 - zig * 1.04) < 0.078 || abs(v - 0.77 + zig * 1.04) < 0.055) return braid;
  return ochre;
}
// Coordinates looking straight through the nasal guard. The two eyes and
// the rim of the helmet slope together in the supplied, turned head.
function facePlane(x, z) {
  return 0.842 * x - 0.54 * z;
}
function eye(u, v) {
  const iris = hypot(u + 0.7, v - 0.45);
  if (abs(u) > 9 || abs(v) > 4.1 - 0.04 * u * u) return undefined;
  if (v > 2.6 - 0.03 * u * u || (iris > 3.1 && iris < 4)) return [57, 34, 23];
  if (hypot(u + 1.4, v - 1.6) < 0.72) return [244, 223, 174];
  if (iris < 1.9) return [24, 19, 16];
  if (iris < 3.6) return [108, 72, 41];
  return [198, 168, 132];
}
export function strands(x, y, z) {
  const u = facePlane(x, z),
    f = 0.54 * x + 0.842 * z;
  if (y < 278 || y > 401 + 0.13 * u) return false;
  const plait = hypot(x + 67 - 0.13 * (y - 288), z + 14) < 16 && y > 278;
  if (y < 320 && z > -110) return plait;
  if (y < 333 && abs(x + 13) > 95) return false;
  if (y < 323 && z < -105) return y > 310 + Math.max(0, abs(x + 20) - 50) * 0.29;
  const cheeks = abs(u - 12);
  return (
    f < -18 ||
    cheeks > 48 ||
    (f > -19 && y < 357 + 0.18 * (u - 12) + 0.23 * cheeks) ||
    (y < 370 + 0.14 * (u - 12) && f > 5 && cheeks < 29)
  );
}
function head(x, y, z, r, g, b) {
  const u = facePlane(x, z),
    f = 0.54 * x + 0.842 * z;
  const brow = y - 410 - 0.139 * u - 0.11 * f;
  const band = abs(u - 8 + 0.115 * (y - 410));
  if (brow > 0 || (band < 11 && y > 370 && f > 21)) {
    const rim = brow < 21 || band < 11;
    const wear =
      0.86 +
      0.018 * sin(2.33 * x + 1.4 * z) +
      0.025 * sin(0.34 * x - 0.79 * y) +
      0.02 * cos(y * 1.3 + z);
    const rivet = abs(abs(u - 8) - 40) < 3 && abs(brow - 10) < 3;
    return tint(
      rivet ? edge : rim ? [157, 150, 143, 128, 172] : iron,
      wear * (rim ? 1 : 0.75) * (brow > 19 && brow < 21 ? 0.6 : 1),
    );
  }
  if (strands(x, y, z)) {
    const texture =
      0.96 +
      0.055 * sin(x * 0.93 + z * 0.87 + sin(y * 0.19)) +
      0.05 * sin(x * 0.34 - z * 0.4 - y * 0.11);
    if (r > 80 && r < 213 && g > r * 0.63 && g < r * 0.83 && b < g * 0.81 && x > -47)
      return [r * 1.08, g * 1.1, b * 1.09];
    return tint([182, 130, 73], texture);
  }
  if (f > -15 && y > 392 && y < 419) {
    const dx = u - (u < 10 ? -12 : 36),
      dy = y - (u < 10 ? 402.9 : 409.7) - 0.14 * dx;
    const color = eye(dx, dy);
    if (color) return color;
    if (abs(dx) < 14 && dy > 1.5 && dy < 6) return [76, 45, 29];
    if (abs(dx) < 12 && abs(dy) < 6) return [143, 82, 52];
  }
  if (x > -39 && z > -43 && r > 50 && r < 242 && g < r * 0.84 && b < g * 0.93) return [r, g, b];
  return skin;
}
function shieldPaint(x, y, z, r, g, b) {
  const side = 0.792 * x - 0.61 * z - 111,
    radius = hypot(side, y + 7);
  const depth = 0.61 * x + 0.792 * z - 0.092 * y;
  if (radius > 171 || (radius < 37 && depth > 130)) {
    const polish = radius > 189 || radius < 30 ? 0.88 : 0.73;
    return tint(edge, polish + 0.08 * sin(4 * side + y));
  }
  const grain =
    0.94 + 0.055 * sin(side * 0.6 + sin(y * 0.08)) + 0.04 * cos(side * 2.9 + sin(y * 0.05));
  if (depth < 126) return tint(hide, grain);
  if (r > 103 && r > 1.17 * g && b < g * 0.64) return tint(ochre, grain);
  return tint([40, 65, 66, 171], grain * (0.92 + 0.08 * sin(side * 0.14)));
}
function tunic(x, y, z) {
  const hem = y + 201 - 0.00085 * (x + 20) ** 2;
  if (z > -40 && abs(x + 36 - 0.19 * y) < 13 && y > 43)
    return abs(x + 36 - 0.19 * y) > 10 ? welt : hide;
  if (y < 55 && z > -99) {
    const buckle = hypot((x + 12) * 0.97, y - 35);
    if (buckle < 29 && z > 27) return buckle > 16 ? edge : welt;
    if (
      y > 14 - 0.04 * x ||
      (y > -118 && abs(x + 85 - 0.18 * y) < 13) ||
      (y > -82 && abs(x + 129 - 0.29 * y) < 12)
    ) {
      const seam = Math.min(
        abs(y - 19),
        abs(abs(x + 85 - 0.18 * y) - 10),
        abs(abs(x + 129 - 0.29 * y) - 12),
      );
      return seam < 1 ? braid : hide;
    }
  }
  if (hem < 23 && hem > -4) return border(hem, x + z * 0.3, 23);
  if (y < 20 && abs(x + 37) < 15 && z > 5) return border(15 + (x + 37), y, 30);
  return linen;
}
export function paintSword(source, partAt, along, mantle) {
  return bakeSculpt(source, (x, y, z, r, g, b, region) => {
    const p = [x, y, z],
      part = partAt(p),
      d = along(p);
    if (part === 'Shield') return shieldPaint(x, y, z, r, g, b);
    if (part === 'Sword') {
      if (d < 48) return d < 23 ? iron : hide;
      if (d < 146) return edge;
      const half = abs((x + 291) * 0.57 + (y + 25) * 0.82 + 0.083 * (z + 90));
      return half > 17
        ? [219, 216, 208, 82, 204]
        : half > 7
          ? [173, 176, 183, 95, 191]
          : [127, 133, 145, 124, 165];
    }
    if (
      y > 334 ||
      (y > 324 && abs(x + 13) <= 95) ||
      strands(x, y, z) ||
      (y > 306 && abs(x - 12) < 42 && z > -13)
    )
      return head(x, y, z, r, g, b);
    if (y > 264 + abs(x + 10) * 0.46 && hypot(x + 10, z + 49) < 52 && z < -8) return skin;
    const cloth =
      1 +
      0.036 * sin(x * 1.71 + z * 1.45) * cos(y * 1.85) +
      0.03 * sin(y * 0.13 + z * 0.11) * cos(0.19 * x);
    // Folds converge at the gilt brooch. The woven borders diverge to the cuffs.
    const clasp = hypot(x + 70, y - 216);
    if (clasp < 31 && z > 24) return clasp > 26 || clasp < 9 ? edge : bronze;
    const left = x < -70;
    const dist = abs(x + 70);
    const fold = y - (182 - (left ? 0.42 : 0.76) * dist - (left ? 0.00094 : -0.0013) * dist * dist);
    if (region.grip && y < 10) return y < -18 - 0.21 * (x + 228) ? skin : hide;
    if (mantle(x, y, z) || (y < -193 && y > -361 && (z < -166 || (x > 135 && z < -124)))) {
      if (x < -248 && y < -231 && y + 271 - (x + 296) * 0.42 < 23 && y + 271 - (x + 296) * 0.42 > 0)
        return border(y + 271 - (x + 296) * 0.42, z, 23);
      return tint(wool, cloth);
    }
    if (
      (y > 40 && fold > 0) ||
      (y > 183 && z < -82) ||
      y > 225 ||
      (z < -78 && y > 76 && x < -170)
    ) {
      if (fold < 29 && fold >= 0 && z > -83 && y < 220) return border(fold, x + 0.47 * z, 29);
      return tint(wool, cloth);
    }
    if (
      (x < -153 && y >= 10 && z > -110) ||
      (x > 153 && y < 118 && z > -96 && y > -42 && 0.61 * x + 0.792 * z > 65)
    ) {
      const armY = y - 0.32 * (x + 214);
      if (x > 0 && y < 20) return 0.61 * x + 0.792 * z > 83 ? skin : hide;
      if (armY < 12) return armY < -15 || armY > 6 ? welt : hide;
      if (armY < 32) return border(armY - 12, x + z, 20);
      return tint(linen, cloth);
    }
    if ((y < -190 && z < -16) || y < -205) {
      if (y < -373) return y < -422 ? welt : tint(hide, 1 + 0.025 * sin(z * 0.44));
      if (y < -257) return tint([190, 159, 121], cloth);
      return tint([121, 102, 83], cloth);
    }
    return tint(tunic(x, y, z), cloth);
  });
}
