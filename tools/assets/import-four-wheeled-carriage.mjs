import sharp from 'sharp';
import { tackProjection, width } from './tack-projection.mjs';
import { paintSurface } from './paint-surface.mjs';
import { writeVehicle } from './draft-vehicle-mesh.mjs';
import { readTack } from './tack-mesh.mjs';

const source = await readTack(
  process.argv[2],
  'e519105aaf89a2dbd68dc079020e013f336b1f2eb43a9d8a1cd9ad9223f6c048',
);
const { positions, faces } = source;
// Align with the long grain of the rails and the upright corner posts.
function align(x, y, z) {
  return [654 * x - 92 * y + 751 * z, -24 * x + 988 * y + 146 * z, -755 * x - 113 * y + 646 * z];
}
const points = [];
for (let i = 0; i < positions.length; i += 3) {
  points.push(align(positions[i], positions[i + 1], positions[i + 2]));
}
function ramp(x, a, b) {
  return Math.max(0, Math.min(1, (x - a) / (b - a)));
}

// Use the undamaged near rear wheel as the pattern for all four. Measure
// only the outer half of the tyre, clear of the two riveted body brackets.
const radius = ([, y, z]) => Math.hypot(y + 109, z + 309);
const bins = 64;
const angle = ([, y, z]) => (Math.atan2(y + 109, z + 309) / (2 * Math.PI) + 0.5) * bins;
const edge = new Float64Array(bins);
for (const p of points) {
  if (p[0] < 208 || radius(p) > 148) continue;
  const j = Math.round(angle(p)) % bins;
  edge[j] = Math.max(edge[j], radius(p));
}
if (edge.some((r) => r < 128 || r > 147)) throw Error('Incomplete rear tyre');
function rim(p) {
  const a = angle(p),
    j = Math.floor(a),
    f = a - j;
  return (1 - f) * edge[j % bins] + f * edge[(j + 1) % bins];
}
function wheelFit(p) {
  const [x, y, z] = p;
  const depth = x - 204 + 0.018 * (z + 309) - 0.009 * (y + 109);
  const r = 0.62 / Math.max(radius(p), rim(p));
  return [depth * 0.00318 - Math.max(0, depth - 14) * 0.00228, (y + 109) * r, (z + 309) * r];
}

// The tailgate is offset from the crest of the roof. Split through the
// middle of the sound vertical brace, easing back to the crown above it.
function centre(y, z) {
  return 15 + 20 * ramp(z, 35, -148) * ramp(y, 225, 122);
}
const body = [],
  wheel = [],
  shaft = [];
for (let i = 0; i < faces.length; i += 3) {
  const a = faces[i],
    b = faces[i + 1],
    c = faces[i + 2];
  const p = points[a].map((v, j) => (v + points[b][j] + points[c][j]) / 3);
  const [x, y, z] = p;
  // Allow some overlap for clipping. The phantom fifth wheel under the
  // rear axle and the white lump in the rear opening are on the bad side.
  if (x < centre(y, z) - 9) continue;
  if (z > 232 && y < -86 && x > 97) shaft.push(a, b, c);
  else if (z < -160 && x > 185 - (z + 310) * 0.035 && radius(p) < rim(p) + 2.4) wheel.push(a, b, c);
  else if (!(x > 169 - (z - 60) * 0.025 && Math.hypot(y + 115, z - 57) < 141)) body.push(a, b, c);
}

function frame([x, y, z]) {
  const t = ramp(z, -470, 100),
    mid = centre(y, z);
  // Restore parallel sides and level the sagging front of the linen roof.
  const lateral = ((x - mid) * 0.546) / (178 - 22 * t - mid);
  const roof = ramp(y, 109, 282);
  const floor = y + 56 + t * 6;
  const seat = ramp(z, 75, 110) * ramp(y, -48, 0);
  const step = ramp(z, 151, 192) * ramp(y, -23, -49);
  const sideHeight = 0.8 + floor * (floor < 0 ? 0.00346 : 0.00405);
  const bench = 1.19 + (y - 15) * 0.00385;
  // Close the socket around the base of each shaft just under the step.
  const foot = y < -70 ? 0.7234 + (y + 70) * 0.00218 : 0.79 + (y + 52) * 0.0037;
  const roofHeight = 2.4 + (y - 312 + 22 * t) * 0.00445;
  const h = sideHeight + seat * (bench - sideHeight) + step * (foot - sideHeight);
  const height = h + roof * (roofHeight - h);
  const forward =
    z < -309
      ? -0.806 + (z + 309) * 0.00322
      : z < 100
        ? 0.707 + ((z - 100) * (0.707 + 0.806)) / 409
        : 0.707 + (z - 100) * 0.00407;
  return [lateral, height, forward + step * (1.343 + (z - 240) * 0.0043 - forward)];
}

function pole([x, y, z]) {
  // Extend the wooden section for the 2.95 m simulated hitch spacing.
  // Keep the leather wrapping and iron ring at their natural proportions.
  const t = (z - 232) / 211;
  const length = z < 390 ? -0.017 + ((z - 232) * 0.912) / 158 : 1 + ((z - 443) * 0.105) / 53;
  const thickness = 0.0025 + 0.00085 * ramp(z, 394, 259);
  return [(x - 132 + 13 * t) * thickness, (y + 107 + 54 * t) * thickness, length];
}

// Ignore cut-off fragments where the generated tyre intersects the side
// rails. Weld by position for connectivity only, leaving UVs untouched.
function connected(list) {
  const parent = new Map(),
    first = new Map();
  function root(i) {
    while (parent.get(i) !== i) {
      parent.set(i, parent.get(parent.get(i)));
      i = parent.get(i);
    }
    return i;
  }
  for (const i of list) {
    if (parent.has(i)) continue;
    const key = points[i].join();
    if (!first.has(key)) first.set(key, i);
    parent.set(i, first.get(key));
  }
  for (let j = 0; j < list.length; j += 3) {
    const k = root(list[j]);
    parent.set(root(list[j + 1]), k);
    parent.set(root(list[j + 2]), k);
  }
  const sizes = new Map();
  for (const i of list) {
    const id = root(i);
    sizes.set(id, (sizes.get(id) ?? 0) + 1);
  }
  const [[main]] = Array.from(sizes).sort((a, b) => b[1] - a[1]);
  return list.filter((i) => root(i) === main);
}

// Clip through the restored centreline after reduction. Interpolate the
// color or UV at each cut so the halves close even across atlas seams.
function restoreBody({ positions, paint, triangles }) {
  const stride = paint.length / (positions.length / 3);
  const xyz = [],
    color = [],
    indices = [],
    vertices = new Map();
  function vertex(a, b = a) {
    const key = a < b ? a + ':' + b : b + ':' + a;
    if (!vertices.has(key)) {
      const ax = positions[3 * a],
        bx = positions[3 * b];
      const t = a === b ? 0 : ax / (ax - bx);
      const mix = (src, size, j) => src[a * size + j] * (1 - t) + src[b * size + j] * t;
      vertices.set(key, xyz.length / 3);
      xyz.push(a === b ? ax : 0, mix(positions, 3, 1), mix(positions, 3, 2));
      for (let j = 0; j < stride; j++) color.push(mix(paint, stride, j));
    }
    return vertices.get(key);
  }
  for (let i = 0; i < triangles.length; i += 3) {
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const a = triangles[i + k],
        b = triangles[i + ((k + 1) % 3)];
      const x = positions[a * 3],
        next = positions[b * 3];
      if (x >= 0) poly.push(vertex(a));
      if (x * next < 0) poly.push(vertex(a, b));
    }
    for (let k = 2; k < poly.length; k++) indices.push(poly[0], poly[k - 1], poly[k]);
  }
  const count = xyz.length / 3;
  if (2 * count > 65535) throw Error('Carriage exceeds the index budget');
  return {
    positions: xyz.concat(xyz.map((v, i) => (i % 3 === 0 ? -v : v))),
    paint: color.concat(color),
    triangles: indices.concat(indices.toReversed().map((i) => count + i)),
  };
}
// The generated end curtain had a patch of wood grain. Project a clean
// bay of the draped linen onto it, retaining the hem and sewn arched edge.
async function restoreCanvas() {
  const { pixels, project } = await tackProjection(source, align);
  project(([x, y, z]) => [(z + 403) * 5, (310 - y) * 5, x], 0, 890);
  const { data, info } = await sharp(source.image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const mask = new Uint8Array(info.width * info.height);
  paintSurface(
    { uv: source.uv, faces, info, point: (i) => points[i] },
    (x, y, z) => z < -472 && y > 120 && x > 5,
    (index, x, y, z) => {
      const radius = Math.hypot((x - 15) * 0.945, y - 145);
      const blend = ramp(y, 139, 157) * ramp(radius, 164, 151) * ramp(z, -470, -478);
      if (!blend) return;
      mask[index / 3] = 1;
      const u = Math.round((95 + 0.55 * (x - 30)) * 5);
      const v = Math.round((310 - (y * 0.81 + 45)) * 5);
      const j = (v * width + u) * 3;
      for (let k = 0; k < 3; k++)
        data[index + k] = Math.round(data[index + k] * (1 - blend) + pixels[j + k] * 0.83 * blend);
    },
  );
  // Pad atlas seams before reducing the image, so the old grain cannot
  // bleed into the cloth along the borders of the separate UV islands.
  const offsets = [-1, 1, -info.width, info.width];
  for (let pass = 1; pass <= 3; pass++) {
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== pass) continue;
      for (const offset of offsets) {
        const to = i + offset;
        if (
          mask[to] !== 0 ||
          (Math.abs(offset) === 1 && Math.floor(i / info.width) !== Math.floor(to / info.width))
        )
          continue;
        data.copy(data, 3 * to, 3 * i, 3 * i + 3);
        mask[to] = pass + 1;
      }
    }
  }
  source.image = await sharp(data, { raw: info }).png().toBuffer();
}
await restoreCanvas();

await writeVehicle({
  source,
  points,
  role: 'four-wheeled-carriage',
  generator: 'Shieldwall four-wheeled carriage',
  material: 'Linen, oak and iron',
  build({ low, add, addShaft, simplify }) {
    add('CarriageBody', restoreBody(simplify(connected(body), frame, low ? 1650 : 14700)));
    const tyre = simplify(connected(wheel), wheelFit, low ? 810 : 5600);
    const shafts = simplify(shaft, pole, low ? 230 : 1450);
    for (const side of [1, -1]) {
      const suffix = side === 1 ? '.L' : '.R';
      add('Wheel.Front' + suffix, tyre, { translation: [side * 0.679, 0.62, 0.553] }, side);
      add('Wheel.Rear' + suffix, tyre, { translation: [side * 0.679, 0.62, -0.806] }, side);
      addShaft(shafts, [0.452, 0.641, 1.296], [-0.072, 0.079, 1.604], side);
    }
  },
});
