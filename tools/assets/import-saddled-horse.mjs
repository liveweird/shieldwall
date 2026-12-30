import { MeshoptSimplifier } from 'meshoptimizer';
import { createTack, readTack } from './tack-mesh.mjs';
import { surface, width, height } from './riding-surface.mjs';
import { fitTack } from './riding-tack.mjs';

const source = await readTack(
  process.argv[2],
  'd9d38d2bf894359e0dbf2386a5f8be35f7be2b3372ffcb850907b70111dc1bd3',
);
const { faces, sha } = source;
const { atlas, points, depthAt } = await surface(source);
const { vertex, triangle, save } = createTack({
  sha,
  atlas,
  role: 'riding-tack',
  mesh: 'RidingTack',
  width,
  height,
  extraJoints: {
    'Iron.L': ['Root', 0.303, 0.665, -0.05],
    'Iron.R': ['Root', -0.303, 0.665, -0.05],
    Rein: ['Root', 0, 1.355, 0.124],
    Crest: ['Root', 0, 1.4, 0.21],
  },
});
// The generator omitted the offside stirrup. Isolate the entire near iron
// below its leather loop, flatten its skewed tread and reflect the casting.
const ironFaces = [];
const inside = ([x, y, z]) => x > 39 && y < -48 && z > -68 && z < 19;
for (let i = 0; i < faces.length; i += 3) {
  if (inside(points[faces[i]]) && inside(points[faces[i + 1]]) && inside(points[faces[i + 2]]))
    ironFaces.push(faces[i], faces[i + 1], faces[i + 2]);
}
await MeshoptSimplifier.ready;
const [iron] = MeshoptSimplifier.simplify(
  new Uint32Array(ironFaces),
  new Float32Array(points.flat()),
  3,
  3 * 950,
  0.01,
  ['Prune'],
);
for (const side of [1, -1]) {
  const remap = new Map();
  const ironJoint = side === 1 ? 'Iron.L' : 'Iron.R';
  for (let i = 0; i < iron.length; i += 3) {
    const tri = iron.subarray(i, i + 3);
    for (const id of tri)
      if (!remap.has(id)) {
        const [x, y, z] = points[id];
        const p = [
          side * (0.303 + 0.002 * (x - 57.5)),
          0.665 + 0.00235 * (y + 114),
          -0.05 + 0.00325 * (z + 22.5),
        ];
        remap.set(id, vertex(p, [70 - 3 * z, 955 - 3 * y], ironJoint, 1));
      }
    triangle(remap.get(tri[0]), remap.get(tri[1]), remap.get(tri[2]), side < 0);
  }
}
fitTack({ depthAt, triangle, vertex });
await save();
