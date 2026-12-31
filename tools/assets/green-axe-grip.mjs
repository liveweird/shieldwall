import { cross, plus, unit } from './tack-geometry.mjs';

// The captured lead fused to the thumb and ran through the knuckles.
// Preserve the heel of the palm and curl the fingers around the new lead.
export function fitGrip({ parts, nodeByJoint }, scale) {
  const body = parts.get('Body');
  const ring = 9;
  function finger(path, thumb = false) {
    let prev;
    for (const [j, point] of path.entries()) {
      const tangent = unit(
        plus(path[Math.min(path.length - 1, j + 1)].slice(0, 3), path[Math.max(0, j - 1)], -1),
      );
      const side = unit(cross(tangent, [0, 1, 0])),
        up = cross(side, tangent);
      const start = body.positions.length / 3;
      for (let i = 0; i < ring; i++) {
        const angle = (2 * Math.PI * i) / ring;
        const n = up.map((v, k) => v * Math.cos(angle) + side[k] * Math.sin(angle));
        const p = plus(point.slice(0, 3), n, point[3]);
        body.positions.push(p[0] * scale, (419 + p[1]) * scale, p[2] * scale);
        body.normals.push(...n);
        body.tangents.push(...tangent, 1);
        body.uvs.push(
          (5.5 + (0.33 * j) / (path.length - 1) - 0.17) / 16,
          (12.5 + (thumb ? 0.099 : -0.099) + 0.088 * (thumb ? n[2] : Math.cos(angle))) / 16,
        );
        body.weights.push(1, 0, 0, 0);
        body.joints.push(nodeByJoint.get('Hand.L'), 0, 0, 0);
        const next = (i + 1) % ring;
        if (j > 0)
          body.indices.push(prev + i, prev + next, start + i, start + i, prev + next, start + next);
        if (i > 0 && i < ring - 1) {
          if (!j) body.indices.push(start, start + i + 1, start + i);
          if (j === path.length - 1) body.indices.push(start, start + i, start + i + 1);
        }
      }
      prev = start;
    }
  }
  for (const [y, r, reach] of [
    [88, 8.4, -1],
    [73, 8.6, 1],
    [59, 8.1, 0],
    [47.5, 6.7, -6],
  ]) {
    finger([
      [204, y + 6, 144 + reach, r * 1.12],
      [211 + reach * 0.45, y + 2, 161 + reach, r * 1.14],
      [213 + reach * 0.62, y - 2, 174 + reach, r * 1.03],
      [209 + reach * 0.36, y - 2, 183 + reach, r],
      [200, y, 187 + reach, r * 0.98],
      [190, y + 1, 188 + reach, r * 1.03],
      [182, y + 3, 186 + reach, r * 0.95],
      [177, y + 4, 179 + reach, r * 0.88],
      [177, y + 6, 168 + reach, r * 0.72],
      [179, y + 7, 163 + reach, r * 0.4],
    ]);
  }
  finger(
    [
      [173, 75, 137, 13],
      [171, 87, 152, 12.5],
      [171, 94, 165, 10.1],
      [172, 97, 178, 9.6],
      [175, 97, 188, 9],
      [179, 94, 194, 8.4],
      [184, 89, 197, 8.9],
      [189, 84, 198, 7.75],
      [193, 81, 197, 6.6],
      [195, 80, 196, 3],
    ],
    true,
  );
}

// Reuse an unused tile of the discarded animal's atlas for the restored
// fingers. Keep the centre of each knuckle lighter than the creases.
export function gripTexture(layer, map) {
  const size = map ? 32 : 64;
  const patch = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const t = (x / size - 0.16) / 0.66;
      const v = (y / size - (y < size / 2 ? 0.302 : 0.698)) / 0.176;
      const folds = Math.exp(-((t - 0.43) ** 2) / 0.001) + Math.exp(-((t - 0.66) ** 2) / 0.001);
      const shade =
        6 * Math.sin(x * 0.29) + 3 * Math.cos(0.53 * x + y) - 30 * v * v + 10 * v - 19 * folds;
      const nail = y >= size / 2 && ((t - 0.81) / 0.13) ** 2 + ((v - 0.9) / 0.38) ** 2 < 1;
      const rgb =
        map === 2
          ? [128, 128, 255]
          : map === 1
            ? [255, 192, 0]
            : nail
              ? [208, 151, 115]
              : [192 + shade, 116 + shade * 0.85, 76 + shade * 0.73];
      patch.set(rgb, (y * size + x) * 3);
    }
  return layer.composite([
    {
      input: patch,
      raw: { width: size, height: size, channels: 3 },
      left: size * 10.5,
      top: size * 24.5,
    },
  ]);
}
