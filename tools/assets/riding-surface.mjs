import sharp from 'sharp';

// Unwrap the visible half of the saddle about the barrel axis. Keep the
// outermost sample at each texel, including the raised pommel and cantle.
// The final 320 rows hold the iron and the strap / hardware swatches.
export const width = 1200,
  height = 1400;
export function align(x, y, z) {
  const forward = -878 * x + 479 * z;
  return [479 * x + 878 * z, 1000 * y - 0.045 * forward, forward];
}
export async function surface({ positions, faces, uv, image }) {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = Buffer.alloc(width * height * 3, 54);
  const depth = new Float32Array(width * height);
  const points = [];
  for (let i = 0; i < positions.length; i += 3) points.push(align(...positions.subarray(i, i + 3)));
  function project(transform, start, end) {
    const projected = points.map(transform);
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i],
        b = faces[i + 1],
        c = faces[i + 2];
      const [x, y, z] = projected[a],
        [r, t, u] = projected[b],
        [q, m, n] = projected[c];
      const det = (r - x) * (m - y) - (q - x) * (t - y);
      const bottom = Math.max(y, t, m),
        top = Math.min(y, t, m);
      if (Math.abs(det) < 1e-6 || bottom - top > 400 || bottom < start || top >= end) continue;
      const right = Math.min(width - 1, Math.max(x, r, q));
      for (let row = Math.max(start, Math.ceil(top)); row <= Math.min(end - 1, bottom); row++) {
        for (let col = Math.max(0, Math.ceil(Math.min(x, r, q))); col <= right; col++) {
          const p = ((col - x) * (m - y) - (row - y) * (q - x)) / det;
          const o = ((row - y) * (r - x) - (col - x) * (t - y)) / det,
            v = 1 - p - o;
          if (p < 0 || o < 0 || v < 0) continue;
          const k = row * width + col,
            d = v * z + p * u + o * n;
          if (d < depth[k]) continue;
          depth[k] = d;
          const sample = (axis) =>
            v * uv[2 * a + axis] + p * uv[2 * b + axis] + o * uv[2 * c + axis];
          const base =
            3 *
            (Math.floor(sample(0) * info.width) + Math.floor(sample(1) * info.height) * info.width);
          for (let j = 0; j < 3; j++) pixels[3 * k + j] = Math.min(255, data[base + j] * 1.17 + 6);
        }
      }
    }
  }
  project(
    ([x, y, z]) => [
      450 - 3 * z,
      150 + 400 * Math.atan2(x + 64, y - 32),
      Math.hypot(x + 64, y - 32),
    ],
    0,
    1050,
  );
  // The original hanging leather is baked into the flap. Continue the
  // neighbouring leather and pad grain behind the independently posed strap.
  for (let y = 521; y < 760; y++) {
    const centre = 519 - 0.1 * (y - 521);
    for (let x = Math.floor(centre - 55); x <= centre + 55; x++) {
      const blend = Math.min(1, (55 - Math.abs(x - centre)) / 9, (y - 521) / 5);
      if (blend <= 0) continue;
      const index = y * width + x;
      const donor = index + 120 - Math.round((y - 521) / 17) * width;
      depth[index] += (depth[donor] - depth[index]) * blend;
      for (let j = 0; j < 3; j++) {
        const k = index * 3 + j;
        pixels[k] += (pixels[donor * 3 + j] - pixels[k]) * blend;
      }
    }
  }
  project(([x, y, z]) => [70 - 3 * z, 955 - 3 * y, x], 1060, height);
  // Project the same iron face onto the reverse of the loop. Desaturate
  // the silhouette pixels where the source bake picked up the flank.
  for (let y = 1060; y < height; y++)
    for (let x = 0; x < 300; x++) {
      const k = y * width + x;
      const shade = depth[k] < 39 ? 98 : Math.min(220, 0.75 * pixels[k * 3 + 2] + 48);
      pixels[k * 3] = shade + 8;
      pixels[k * 3 + 1] = shade + 4;
      pixels[k * 3 + 2] = shade;
    }
  // Cut strap stock from the untooled leather of the skirt. Paired seams
  // and edge burnishing are in UV space so they follow the bent reins.
  for (let y = 1060; y < height; y++)
    for (let x = 320; x < width; x++) {
      const k = (y * width + x) * 3;
      const grain = pixels[3 * ((540 + (y % 72)) * width + 330 + (x % 125))] - 70;
      const edge = Math.abs(x - 500) / 150;
      const seam = Math.abs(edge - 0.76) < 0.038 && y % 24 < 14;
      let color = [83, 45, 28];
      if (x >= 710) color = x < 900 ? [218, 151, 72] : [186, 174, 157];
      else if (seam) color = [195, 147, 94];
      else if (edge > 0.9) color = [44, 24, 16];
      else if (edge > 0.83) color = [126, 75, 47];
      for (let j = 0; j < 3; j++)
        pixels[k + j] = Math.max(0, Math.min(255, color[j] + grain * 0.55));
    }
  const atlas = await sharp(pixels, { raw: { width, height, channels: 3 } })
    .resize(1024, 1024, { fit: 'fill' })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer();
  return { atlas, points, depthAt: (u, v) => depth[Math.round(v) * width + Math.round(u)] };
}
