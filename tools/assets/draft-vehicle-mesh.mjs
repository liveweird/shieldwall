import { writeFile } from 'node:fs/promises';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { BinaryStore, encodeGlb } from './generate-warriors.mjs';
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

export async function writeVehicle({ source, points, role, generator, material, build }) {
  const { uv } = source;
  await MeshoptSimplifier.ready;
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

    // Pose the poles for standalone viewing. The runtime fits them to the tug loops.
    function addShaft(poleMesh, anchor, delta, side) {
      const suffix = side === 1 ? '.L' : '.R';
      const dx = delta[0] * side,
        dy = delta[1],
        dz = delta[2];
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
          translation: [anchor[0] * side, anchor[1], anchor[2]],
          rotation: [cy * sx, sy * cx, -sy * sx, cy * cx],
          scale: [1, 1, Math.hypot(dx, dy, dz)],
        },
        side,
      );
    }
    build({
      low,
      add,
      addShaft,
      simplify: (list, fit, budget) => simplify(list, fit, budget, low),
    });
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
        generator,
      },
      extras: {
        shieldwall: {
          role,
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
          name: material,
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
      'public/assets/' + role + (low ? '-low' : '') + '.glb',
      encodeGlb(gltf, binary),
    );
  }
}
