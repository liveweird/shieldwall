// Estimate ambient occlusion on the full-resolution surface. Project the dense
// point cloud from a Fibonacci sphere and count the directions open to the sky.
function exposure(points) {
  const size = 512,
    steps = 48;
  const depths = new Float32Array(size * size),
    pixels = new Uint32Array(points.length / 3),
    distance = new Float32Array(pixels.length),
    light = new Float32Array(pixels.length);
  for (let j = 0; j < steps; j++) {
    const azimuth = j * 2.39996323,
      c = Math.cos(azimuth),
      s = Math.sin(azimuth);
    const up = (2 * (j + 0.5)) / steps - 1,
      side = Math.sqrt(1 - up * up);
    depths.fill(-1000);
    for (let i = 0; i < light.length; i++) {
      const x = points[i * 3],
        y = points[i * 3 + 1],
        z = points[i * 3 + 2],
        h = x * c - z * s;
      const pixel =
        Math.floor(256 + (x * s + z * c) * 0.4) +
        size * Math.floor(256 + (y * side - h * up) * 0.4);
      const depth = h * side + y * up;
      pixels[i] = pixel;
      distance[i] = depth;
      if (depth > depths[pixel]) depths[pixel] = depth;
    }
    for (let i = 0; i < light.length; i++) {
      const gap = depths[pixels[i]] - distance[i];
      light[i] += gap < 3 ? 1 : gap < 12 ? (12 - gap) / 9 : 0;
    }
  }
  return light.map((n) => Math.min(1, n / (steps * 0.51)));
}

// Repaint the simplified mesh in object space. Faces that share positions
// see the same patterns even when their UVs lie on different atlas islands.
export function bakeSculpt({ albedo, info, uv, point, indices, regions }, surface) {
  const { width, height } = info;
  const points = new Float32Array((uv.length / 2) * 3);
  for (let i = 0; i < uv.length / 2; i++) points.set(point(i), 3 * i);
  const light = exposure(points);
  const orm = Buffer.alloc(albedo.length),
    bump = Buffer.alloc(albedo.length);
  const valid = new Uint8Array(width * height);
  for (let j = 0; j < indices.length; j += 3) {
    const a = indices[j],
      b = indices[j + 1],
      d = indices[j + 2];
    const region = regions?.get(a);
    const u = uv[2 * a] * width - 0.5,
      v = uv[2 * a + 1] * height - 0.5;
    const bu = (uv[2 * b] - uv[2 * a]) * width,
      bv = (uv[2 * b + 1] - uv[2 * a + 1]) * height;
    const du = (uv[2 * d] - uv[2 * a]) * width,
      dv = (uv[2 * d + 1] - uv[2 * a + 1]) * height;
    const det = bu * dv - bv * du;
    if (!det) continue;
    const left = Math.max(0, Math.ceil(u + Math.min(0, bu, du))),
      right = Math.min(width - 1, Math.floor(u + Math.max(0, bu, du)));
    const top = Math.max(0, Math.ceil(v + Math.min(0, bv, dv))),
      bottom = Math.min(height - 1, Math.floor(v + Math.max(0, bv, dv)));
    for (let row = top; row <= bottom; row++)
      for (let col = left; col <= right; col++) {
        const t = ((col - u) * dv - (row - v) * du) / det,
          h = ((row - v) * bu - (col - u) * bv) / det,
          p = 1 - t - h;
        if (t < 0 || h < 0 || p < 0) continue;
        const index = row * width + col,
          k = 3 * index;
        const axis = (n) => points[3 * a + n] * p + points[3 * b + n] * t + points[3 * d + n] * h;
        const x = axis(0),
          y = axis(1),
          z = axis(2);
        const ao = light[a] * p + light[b] * t + light[d] * h;
        const [r, g, blue, rough = 204, metal = 0] = surface(
          x,
          y,
          z,
          albedo[k],
          albedo[k + 1],
          albedo[k + 2],
          region,
        );
        // Deterministic fine grain in the paint and a restrained fibre normal.
        let hash = Math.imul(index ^ 0x56aa, 0x45d9f3b);
        hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
        const grain = (hash & 255) / 255 - 0.5;
        const f = (0.69 + 0.38 * ao) * (1 + 0.18 * grain);
        albedo[k] = Math.min(255, r * f);
        albedo[k + 1] = Math.min(255, g * f);
        albedo[k + 2] = Math.min(255, blue * f);
        orm[k] = 115 + 140 * ao;
        orm[k + 1] = Math.min(255, rough + 24 * grain);
        orm[k + 2] = metal;
        bump[k] = 128 + grain * 21;
        bump[k + 1] = 118 + ((hash >>> 10) & 255) * 0.08;
        bump[k + 2] = 254;
        valid[index] = 1;
      }
  }
  // Pad the seams before the shared texture downsample and mip generation.
  for (let pass = 1; pass <= 6; pass++) {
    for (let i = 0; i < valid.length; i++) {
      if (valid[i]) continue;
      for (const n of [i - 1, i + 1, i - width, i + width]) {
        if (!valid[n] || valid[n] > pass) continue;
        for (let k = 0; k < 3; k++) {
          albedo[3 * i + k] = albedo[3 * n + k];
          orm[3 * i + k] = orm[3 * n + k];
          bump[3 * i + k] = bump[3 * n + k];
        }
        valid[i] = pass + 1;
        break;
      }
    }
  }
  return [albedo, orm, bump];
}
