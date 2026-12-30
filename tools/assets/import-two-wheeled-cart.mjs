import { writeFile } from 'node:fs/promises';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { BinaryStore, encodeGlb } from './generate-warriors.mjs';
import { readTack } from './tack-mesh.mjs';

const source = await readTack(
  process.argv[2],
  '070f1554bd9aa640d020b44be8711c6657e6deab94273c93f55481564df8cae2',
);
const { positions, faces, uv } = source;
await MeshoptSimplifier.ready;

// Measure in the frame of the planks, in thousandths of the source unit.
// The axle, bed and shafts were fused into a single connected surface.
const points = [];
for (let i = 0; i < positions.length; i += 3) {
  const [x, y, z] = positions.subarray(i, i + 3);
  points.push([728 * x - 207 * y + 654 * z, 954 * y + 301 * z, -686 * x - 219 * y + 694 * z]);
}
const body = [],
  wheel = [],
  shaft = [];
for (let i = 0; i < faces.length; i += 3) {
  const a = faces[i],
    b = faces[i + 1],
    c = faces[i + 2];
  const [x, y, z] = points[a].map((v, j) => (v + points[b][j] + points[c][j]) / 3);
  // The far end of the cross-board projects 12 units further forward.
  // Leave the entire iron binding on the frame when cutting the poles.
  if (z > (x < 0 ? 173 : 160)) {
    if (x > 0) shaft.push(a, b, c);
  } else if (z > -424 && z < -2 && x > 207 + z * 0.02) wheel.push(a, b, c);
  else if (!(z > -436 && z < 25 && (x < -193 || (y < -80 && x < 0)))) body.push(a, b, c);
}

function ramp(x, a, b) {
  return Math.max(0, Math.min(1, (x - a) / (b - a)));
}
function frame([x, y, z]) {
  // Remove the taper between the rear and front stakes, level the load
  // platform and raise the recessed bench clear of it for the seated driver.
  const t = ramp(z, -492, 60);
  const lateral = ((x - 6 - 4 * t) * 0.46) / (171 + 16 * t);
  const seat = ramp(z, -24, 0) * ramp(Math.abs(lateral), 0.407, 0.374);
  const foot = ramp(z, 38, 100) * ramp(y, 75, 15);
  const h =
    y < 75 ? 0.59 + (y - 75) * 0.00148 : 0.59 + (y - 75) * 0.00467 - 0.073 * ramp(y, 104, 171);
  const height =
    h +
    seat *
      ramp(y, 4, 79) *
      ramp(y, 170, 104) *
      (0.18 + 0.024 * ramp(z, 40, 118) - 0.018 * lateral) +
    foot * (0.49 + y * 0.0026 - 0.004 * lateral - h);
  const forward =
    z < -205 ? -0.23 + (z + 205) * 0.00268 : 0.43 + z * (z < 0 ? 0.66 / 205 : 0.00286);
  // The two front boards slope in plan, independently of the side rails.
  const bench = ramp(z, 25, 95) * ramp(y, 25, 74) * ramp(y, 132, 103);
  const step = 0.402 + 0.00424 * z + 0.124 * lateral - 0.018 * ramp(lateral, 0.31, 0.41);
  return [lateral, height, forward + bench * 0.076 * lateral + foot * (step - forward)];
}

// The visible wheel has an intact set of spokes. Re-centre its iron tyre
// on the hub, measuring the oval against the outer edge in each direction.
const bins = 72;
const angle = ([, y, z]) => (Math.atan2(y + 16, z + 205) / (2 * Math.PI) + 0.5) * bins;
const radius = ([, y, z]) => Math.hypot(y + 16, z + 205);
const edge = new Float64Array(bins);
for (const i of wheel) {
  const j = Math.round(angle(points[i])) % bins;
  edge[j] = Math.max(edge[j], radius(points[i]));
}
if (edge.some((r) => r < 176 || r > 209))
  throw Error('Wheel cut includes a bracket or misses part of the tyre');
function wheelFit(p) {
  const [x, y, z] = p;
  const a = angle(p),
    j = Math.floor(a),
    f = a - j;
  const scale = 0.48 / ((1 - f) * edge[j % bins] + f * edge[(j + 1) % bins]);
  const depth = x + 0.065 * y + 0.014 * (z + 205) - 237;
  return [depth * 0.00182 - Math.max(0, depth - 22) * 0.00124, (y + 16) * scale, (z + 205) * scale];
}
function pole([x, y, z]) {
  // Remove the splay but keep a shallow bow, the binding and the end ring.
  // The tug loop sits at local Z=1, just behind the end of the shaft.
  // Stretch the timber to clear the horse, keeping the iron's cross
  // section round at the 1.53 m parked span.
  const t = (z - 160) / 323;
  const length = z < 407 ? -0.034 + (z - 160) * (0.92 / 247) : 1 + (z - 483) * 0.0015;
  const thickness = 0.00225 + 0.00045 * ramp(z, 400, 165);
  const xCentre = 162 - 18 * t + 4 * ramp(z, 445, 480);
  return [(x - xCentre) * thickness, (y + 19 + 26 * t) * thickness, length];
}

// Bake the formation colours before welding the sculpt's many UV seams.
// Filtering the atlas first preserves the average grain on the broad panels.
const atlas = sharp(source.image).removeAlpha().resize(2048).linear(1.09, 4);
const pixels = await atlas.clone().raw().toBuffer();
const jpg = await atlas.jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer();
function sample(i) {
  const texel = (v) => Math.max(0, Math.min(2047, Math.floor(v * 2048)));
  const j = 3 * (texel(uv[i * 2]) + 2048 * texel(uv[i * 2 + 1]));
  return [0, 1, 2].map((k) => {
    const c = pixels[j + k] / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}
function simplify(list, fit, target, low) {
  const vertices = new Map(),
    xyz = [],
    surface = [];
  const stride = low ? 3 : 2;
  const keys = new Map();
  const indices = Uint32Array.from(list, (i) => {
    if (!keys.has(i)) {
      const key = low ? points[i].join() : i;
      if (!vertices.has(key)) {
        vertices.set(key, vertices.size);
        xyz.push(...fit(points[i]));
        if (low) surface.push(...sample(i));
        else surface.push(uv[i * 2], uv[i * 2 + 1]);
      }
      keys.set(i, vertices.get(key));
    }
    return keys.get(i);
  });
  const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
    indices,
    new Float32Array(xyz),
    3,
    new Float32Array(surface),
    stride,
    low ? [0.09, 0.09, 0.09] : [0.045, 0.045],
    null,
    target * 3,
    low ? 0.06 : 0.015,
    ['Prune'],
  );
  const compact = new Map(),
    positions = [],
    paint = [];
  const triangles = Array.from(reduced, (i) => {
    if (!compact.has(i)) {
      compact.set(i, compact.size);
      positions.push(...xyz.slice(i * 3, i * 3 + 3));
      paint.push(...surface.slice(i * stride, (i + 1) * stride));
    }
    return compact.get(i);
  });
  if (compact.size > 65535) throw Error('Cart part exceeds the index budget');
  return { positions, paint, triangles };
}

// Accumulate area-weighted normals across coincident UV island boundaries.
function normals(pos, indices) {
  const shared = new Map(),
    sums = [];
  for (let i = 0; i < pos.length; i += 3) {
    const key = pos.slice(i, i + 3).join();
    if (!shared.has(key)) shared.set(key, [0, 0, 0]);
    sums.push(shared.get(key));
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2];
    const delta = (v) => [0, 1, 2].map((j) => pos[3 * v + j] - pos[3 * a + j]);
    const [x, y, z] = delta(b),
      [r, s, t] = delta(c);
    for (const k of [a, b, c]) {
      sums[k][0] += y * t - z * s;
      sums[k][1] += z * r - x * t;
      sums[k][2] += x * s - y * r;
    }
  }
  return sums.flatMap((v) => {
    const length = Math.hypot(...v);
    return length ? v.map((n) => n / length) : [0, 1, 0];
  });
}

for (const low of [false, true]) {
  const store = new BinaryStore(),
    nodes = [],
    meshes = [];
  function add(name, { positions, triangles, paint }, transform = {}, side = 1) {
    const xyz = positions.map((v, i) => (i % 3 === 0 ? side * v : v));
    const indices = side === 1 ? triangles : triangles.toReversed();
    const primitive = {
      attributes: {
        POSITION: store.accessor(new Float32Array(xyz), 5126, 'VEC3', 34962, true),
        NORMAL: store.accessor(new Float32Array(normals(xyz, indices)), 5126, 'VEC3', 34962),
        [low ? 'COLOR_0' : 'TEXCOORD_0']: store.accessor(
          new Float32Array(paint),
          5126,
          low ? 'VEC3' : 'VEC2',
          34962,
        ),
      },
      indices: store.accessor(new Uint16Array(indices), 5123, 'SCALAR', 34963),
      material: 0,
    };
    nodes.push({ name, mesh: meshes.length, ...transform });
    meshes.push({ name, primitives: [primitive] });
    console.log(
      name,
      xyz.length / 3,
      indices.length / 3,
      store.accessors[primitive.attributes.POSITION].min,
      store.accessors[primitive.attributes.POSITION].max,
    );
  }
  add('CartBody', simplify(body, frame, low ? 2100 : 17500, low));
  const rolling = simplify(wheel, wheelFit, low ? 950 : 7500, low);
  const poleMesh = simplify(shaft, pole, low ? 250 : 1800, low);
  for (const side of [1, -1]) {
    const suffix = side === 1 ? '.L' : '.R';
    add('Wheel' + suffix, rolling, { translation: [side * 0.565, 0.48, -0.23] }, side);
    // Give standalone viewers the parked pose. In play the shaft is
    // rotated and scaled about this anchor to follow the horse's tug.
    const dx = -0.04 * side,
      dy = 0.02,
      dz = 1.53;
    const yaw = Math.atan2(dx, dz) / 2,
      pitch = -Math.atan2(dy, Math.hypot(dx, dz)) / 2;
    const sy = Math.sin(yaw),
      cy = Math.cos(yaw),
      sx = Math.sin(pitch),
      cx = Math.cos(pitch);
    add(
      'Shaft' + suffix,
      poleMesh,
      {
        translation: [0.4 * side, 0.48, 1.02],
        rotation: [cy * sx, sy * cx, -sy * sx, cy * cx],
        scale: [1, 1, Math.hypot(dx, dy, dz)],
      },
      side,
    );
  }
  const texture = low
    ? {}
    : {
        images: [{ bufferView: store.add(jpg), mimeType: 'image/jpeg' }],
        textures: [{ source: 0 }],
      };
  const binary = store.finish();
  const gltf = {
    asset: {
      version: '2.0',
      generator: 'Shieldwall two-wheeled cart',
    },
    extras: {
      shieldwall: {
        role: 'two-wheeled-cart',
        quality: low ? 'low' : 'high',
        sourceSha256: source.sha,
      },
    },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    ...texture,
    materials: [
      {
        name: 'Oak and iron',
        pbrMetallicRoughness: {
          ...(!low && { baseColorTexture: { index: 0 } }),
          metallicFactor: 0.06,
          roughnessFactor: 0.78,
        },
      },
    ],
    buffers: [{ byteLength: binary.length }],
    bufferViews: store.bufferViews,
    accessors: store.accessors,
  };
  await writeFile(
    'public/assets/two-wheeled-cart' + (low ? '-low' : '') + '.glb',
    encodeGlb(gltf, binary),
  );
}
