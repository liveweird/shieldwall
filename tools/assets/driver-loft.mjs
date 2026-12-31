import { JOINTS } from './generate-warriors.mjs';

export const jointIndex = new Map(JOINTS.map(([name], index) => [name, index]));
const subtract = (a, b) => a.map((value, i) => value - b[i]);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (vector) => {
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
};

function addVertex(body, point, normal, uv, influence) {
  let [primary, secondary = 0, blend = 0] = influence;
  if (blend > 0.5) {
    [primary, secondary] = [secondary, primary];
    blend = 1 - blend;
  }
  body.positions.push(...point);
  body.normals.push(...unit(normal));
  body.uvs.push(...uv);
  body.joints.push(primary, blend ? secondary : 0, 0, 0);
  body.weights.push(1 - blend, blend, 0, 0);
}

// Each section is [centre, half width, half height]. Use finite differences
// along and around the curved surface so normals follow bent knuckles.
export function loft(
  body,
  sections,
  vertical,
  influences,
  sides = 12,
  shape = (p) => p,
  caps = true,
) {
  const rings = sections.map(([centre, width, height], row) => {
    const before = sections[Math.max(0, row - 1)][0];
    const after = sections[Math.min(row + 1, sections.length - 1)][0];
    const along = unit(subtract(after, before));
    const across = unit(cross(vertical, along));
    const up = cross(along, across);
    return Array.from({ length: sides }, (_, column) => {
      const angle = (column / sides) * 2 * Math.PI;
      return shape(
        centre.map(
          (value, axis) =>
            value + across[axis] * width * Math.cos(angle) + up[axis] * height * Math.sin(angle),
        ),
        angle,
        row,
      );
    });
  });
  const start = body.positions.length / 3;
  const stride = sides + 1;
  for (const [row, ring] of rings.entries()) {
    const before = rings[Math.max(0, row - 1)];
    const after = rings[Math.min(row + 1, rings.length - 1)];
    for (let column = 0; column <= sides; column++) {
      const i = column % sides;
      const around = subtract(ring[(i + 1) % sides], ring[(i + sides - 1) % sides]);
      const along = subtract(after[i], before[i]);
      addVertex(
        body,
        ring[i],
        cross(around, along),
        [column / sides, row / (rings.length - 1)],
        influences(row),
      );
    }
    if (row === 0) continue;
    for (let column = 0; column < sides; column++) {
      const a = start + (row - 1) * stride + column;
      const b = a + stride;
      body.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  if (!caps) return;
  for (const row of [0, rings.length - 1]) {
    const next = row === 0 ? 1 : row - 1;
    const axis = unit(subtract(sections[row][0], sections[next][0]));
    const [centre, width, height] = sections[row];
    const point = centre.map((value, i) => value + axis[i] * Math.min(width, height) * 0.4);
    const tip = body.positions.length / 3;
    addVertex(body, point, axis, [0.5, row === 0 ? 0 : 1], influences(row));
    for (let column = 0; column < sides; column++) {
      const a = start + row * stride + column;
      body.indices.push(tip, row === 0 ? a + 1 : a, row === 0 ? a : a + 1);
    }
  }
}
