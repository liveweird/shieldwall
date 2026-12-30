import { MeshoptSimplifier } from 'meshoptimizer';
import { createTack, readTack } from './tack-mesh.mjs';
import { width, height, tackProjection, finishAtlas } from './tack-projection.mjs';
import { fitHarness } from './draft-harness.mjs';

const source = await readTack(
  process.argv[2],
  '0c8bd575dcf3e710619517781fe465aa28c86748619b09ce56969b4ffa0145ab',
);
// Reproject the near cheek of the collar. The far trace and some of
// the girth have collapsed into the barrel on this particular sculpt.
const { points, depth, pixels, project } = await tackProjection(source, (x, y, z) => [
  835 + x * 2080,
  720 - y * 2080,
  z * 1000 + 330,
]);
project((p) => p, 0, 1050);
const sample = (u, v) => Math.round(v) * width + Math.round(u);
// Reuse the grain between the two strap keepers, with stitched edges
// and separate swatches for the rolled fleece, brass and iron.
const atlasPixels = Buffer.alloc(pixels.length, 54);
for (let y = 1060; y < height; y++)
  for (let x = 0; x < width; x++) {
    const k = (y * width + x) * 3;
    const grain = pixels[3 * sample(533 + (y % 170), 710 + (x % 21))] - 70;
    const edge = Math.abs(x - 500) / 150;
    const seam = Math.abs(edge - 0.76) < 0.038 && y % 24 < 14;
    let color = [87, 49, 32];
    if (x < 310) {
      const wool = pixels[3 * sample(217 + (x % 58), 582 + (y % 10))] - 198;
      color = [215 + wool, 179 + wool, 135 + wool];
    } else if (x >= 710) color = x < 900 ? [218, 151, 72] : [182, 176, 168];
    else if (seam) color = [195, 147, 94];
    else if (edge > 0.9) color = [44, 24, 16];
    else if (edge > 0.83) color = [126, 75, 47];
    for (let j = 0; j < 3; j++)
      atlasPixels[k + j] = Math.min(255, Math.max(0, color[j] + grain * 0.65));
  }
// Retain just the leather and ash wood used in the fitted collar.
for (let y = 490; y < 750; y++)
  for (let x = 200; x < 550; x++) {
    const k = 3 * sample(x, y);
    for (let j = 0; j < 3; j++) atlasPixels[k + j] = Math.min(255, 1.17 * pixels[k + j] + 4);
  }
const options = {
  sha: source.sha,
  atlas: await finishAtlas(atlasPixels),
  role: 'draft-harness',
  mesh: 'DraftHarness',
  width,
  height,
};
const mesh = createTack(options);
// Recover the near trace ring and its bent hanger. Keep the casting's
// uneven rim, remove the fused shoulder behind it and pair the hardware.
const lateral = ([u, , d]) => (0.295 * (u - 835)) / 2.08 + 0.955 * (d - 330);
const keep = points.map((p) => {
  const [u, v] = p;
  return (
    lateral(p) > 72 &&
    (Math.hypot(u - 428, v - 720) < 47 || (u > 408 && u < 465 && v >= 637 && v < 715))
  );
});
const faces = [];
for (let i = 0; i < source.faces.length; i += 3) {
  const a = source.faces[i],
    b = source.faces[i + 1],
    c = source.faces[i + 2];
  if (keep[a] && keep[b] && keep[c]) faces.push(a, b, c);
}
await MeshoptSimplifier.ready;
const [iron] = MeshoptSimplifier.simplify(
  new Uint32Array(faces),
  new Float32Array(points.flat()),
  3,
  3 * 800,
  0.004,
  ['Prune'],
);
for (const side of [1, -1]) {
  const remap = new Map();
  function cast(id) {
    if (!remap.has(id)) {
      const p = points[id],
        [u, v] = p;
      const position = [
        side * (0.29 + 0.0016 * (lateral(p) - 82)),
        0.977 + (720 - v) * 0.00099,
        0.498 + (428 - u) * 0.00103,
      ];
      remap.set(id, mesh.vertex(position, [1010, 1180]));
    }
    return remap.get(id);
  }
  for (let i = 0; i < iron.length; i += 3)
    mesh.triangle(cast(iron[i]), cast(iron[i + 1]), cast(iron[i + 2]), side < 0);
}
console.log({ castTriangles: iron.length / 3 });
const depthAt = (u, v) => depth[sample(u, v)];
fitHarness(mesh, depthAt);
const fittedSourceSha256 = await mesh.save();
// A general triangle reducer breaks the fine lines into floating scraps.
// Re-sweep the same paths with simpler sections and bake their vertex colours.
const low = createTack({ ...options, formation: { fittedSourceSha256, pixels: atlasPixels } });
fitHarness(low, depthAt);
await low.save();
