import sharp from 'sharp';
export const width = 1200,
  height = 1400;
export async function tackProjection({ positions, faces, uv, image }, align) {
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
  return { points, depth, pixels, project };
}
export async function finishAtlas(pixels) {
  const atlas = await sharp(pixels, { raw: { width, height, channels: 3 } })
    .resize(1024, 1024, { fit: 'fill' })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer();
  return atlas;
}
