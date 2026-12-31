import { plus, cross, unit, tackGeometry } from './tack-geometry.mjs';

export const sequence = (steps, fn) =>
  Array.from({ length: steps + 1 }, (_, i) => fn(i / steps, i));
export const head = () => ['Head', 1];
export const iron = (t) => [436 + 92 * Math.min(t, 1 - t), 1190];
export const leather = (x, i) => [155 + x * 230, 550 + Math.abs(490 - ((i * 131) % 980))];
export const wood = (t, i) => [912 + 256 * t, 533 + i * 67];
export const cord = () => [691, 1180];
export function packGeometry(mesh) {
  const { join, strap } = tackGeometry(mesh);
  const { vertex, triangle, formation } = mesh;
  function belt(path, normal, width, thickness = 0.016, bind, uv = leather) {
    strap(path, normal, width, thickness, bind, uv);
  }
  // Sweep a closed section along a curved rail, thong, tassel or casting.
  function tube(path, normal, radius, uv, bind, steps = formation ? 5 : 10) {
    let prev;
    for (let i = 0; i < path.length; i++) {
      const tangent = unit(
        plus(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)], -1),
      );
      const b = unit(cross(tangent, normal)),
        a = cross(b, tangent);
      const r = typeof radius === 'number' ? radius : radius[i];
      const weights = bind?.(i, path[i]) ?? [];
      const row = sequence(steps, (t) => {
        const angle = t * 2 * Math.PI;
        return vertex(
          plus(plus(path[i], a, r * Math.cos(angle)), b, r * Math.sin(angle)),
          uv(t, i),
          ...weights,
        );
      });
      if (prev) join(prev, row);
      if (!i || i === path.length - 1) {
        const center = vertex(path[i], uv(0.5, i), ...weights);
        for (let j = 0; j < steps; j++) triangle(center, row[j], row[j + 1], !i);
      }
      prev = row;
    }
  }
  function buckle(center, side, half, angle = 0, bind) {
    if (formation) return;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const point = (y, z) => plus(center, [0, half * (y * c - z * s), half * (z * c + y * s)]);
    const outline = [
      [-1, -0.72],
      [-0.72, -1],
      [0.72, -1],
      [1, -0.72],
      [1, 0.72],
      [0.72, 1],
      [-0.72, 1],
      [-1, 0.72],
      [-1, -0.72],
    ];
    const axis = [side, 0, 0];
    tube(
      outline.map(([y, z]) => point(y, z)),
      axis,
      half * 0.16,
      iron,
      bind,
      7,
    );
    tube([point(-1, 0), point(0.44, 0)], axis, half * 0.113, iron, bind, 6);
  }
  return { tube, belt, buckle, join };
}
