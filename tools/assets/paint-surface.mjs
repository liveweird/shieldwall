// Project local corrections into the original atlas, including across UV seams.
export function paintSurface({ uv, point, faces, info: { width, height } }, inRegion, correct) {
  for (let j = 0; j < faces.length; j += 3) {
    const a = faces[j],
      b = faces[j + 1],
      d = faces[j + 2];
    const A = point(a),
      [x, y, z] = A;
    if (!inRegion(x, y, z)) continue;
    const B = point(b),
      D = point(d);
    const u = uv[2 * a] * width - 0.5,
      v = uv[2 * a + 1] * height - 0.5;
    const bu = (uv[2 * b] - uv[2 * a]) * width,
      bv = (uv[2 * b + 1] - uv[2 * a + 1]) * height;
    const du = (uv[2 * d] - uv[2 * a]) * width,
      dv = (uv[2 * d + 1] - uv[2 * a + 1]) * height;
    const det = bu * dv - bv * du;
    if (!det) continue;
    for (let row = Math.ceil(v + Math.min(0, bv, dv)); row <= v + Math.max(0, bv, dv); row++) {
      for (let col = Math.ceil(u + Math.min(0, bu, du)); col <= u + Math.max(0, bu, du); col++) {
        const t = ((col - u) * dv - (row - v) * du) / det,
          h = ((row - v) * bu - (col - u) * bv) / det;
        if (t < 0 || h < 0 || t + h > 1) continue;
        correct(
          3 * (row * width + col),
          ...A.map((value, k) => value * (1 - t - h) + t * B[k] + h * D[k]),
        );
      }
    }
  }
}
