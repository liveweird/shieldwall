import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { createTack, readTack } from './tack-mesh.mjs';
import { tackProjection, width as projectionWidth } from './tack-projection.mjs';
import { pivots, weights } from './dog-fit.mjs';
import { fitCollar, ringCentre, buckleAngle } from './dog-collar.mjs';

const source = await readTack(
  process.argv[2],
  'e7d637c0770e312cc63a33c5d4a1adfffbaf2cf8b38ada1b2eee338b73ef8b02',
);
const {
  points,
  project,
  pixels: hide,
} = await tackProjection(source, (x, y, z) => [x * 1000, y * 1000, z * 1000]);
project(([x, y, z]) => [6 * (x + 360), 6 * (170 - y), z], 0, 1020);

// Unroll the sound chestnut leather between the ring plate and buckle.
// Keep the original grain, but replace the pale, filled-in punch marks.
const width = 2048,
  height = 160;
const pixels = Buffer.alloc(width * height * 3);
const holes = [0.39, 0.58, 0.77, buckleAngle - 0.09, buckleAngle + 0.1, 1.66, 1.84, 2.02];
for (let u = 0; u < width; u++) {
  const angle = Math.PI * ((2 * u) / (width - 1) - 1);
  const x = -290 + 32 * Math.abs(1 - (u % 216) / 108);
  const dx = Math.min(...holes.map((a) => Math.abs(a - angle))) * 119;
  for (let v = 0; v < height; v++) {
    const t = (v - 64) / 48;
    const y = 81 + 0.31 * (x + 274) - 10.1 * t;
    const index = 3 * (Math.round(6 * (x + 360)) + projectionWidth * Math.round(6 * (170 - y)));
    const grain = Math.max(-18, Math.min(20, hide[index] - 76));
    const wear = 4 * Math.sin(u * 0.12 + v * 0.23) + 2 * Math.cos(v * 1.6 - u * 0.6);
    let color = [118, 63, 37];
    const edge = Math.abs(t);
    if (edge > 0.97) color = [53, 26, 17];
    else if (edge > 0.91) color = [167, 101, 58];
    else if (edge > 0.85) color = [82, 40, 22];
    else if (edge > 0.76 && u % 14 < 10) color = [181, 121, 75];
    const r = Math.hypot(dx, t * 20);
    if (r < 3.9) color = r < 2.8 ? [30, 15, 10] : t < 0 ? [67, 32, 14] : [193, 122, 75];
    // Contact shadows under the keeper, frame and throat plate.
    const side = Math.abs(angle - buckleAngle) * 120;
    if (
      (side < 30 && (side > 19 || edge > 0.88)) ||
      Math.abs(angle - buckleAngle - 0.31) < 0.085 ||
      Math.abs(angle) < 0.19
    )
      color = color.map((c) => c * 0.68);
    if (v > 124) {
      // The forge-dark recesses and narrow polished edges follow the curved
      // cross section of each fitting, even under diffuse battlefield light.
      const t = (u - 1536) / 460;
      const iron =
        59 +
        50 * Math.max(0, t) +
        99 * Math.exp(-(((t - 0.8) / 0.115) ** 2)) +
        38 * Math.exp(-(((t + 0.4) / 0.18) ** 2));
      color = u < 512 ? [66, 32, 21] : u < 1024 ? [123, 66, 34] : [iron + 6, iron + 3, iron];
    }
    for (let k = 0; k < 3; k++)
      pixels[3 * (u + v * width) + k] = Math.max(0, color[k] + grain * 0.79 + wear);
  }
}
const options = {
  sha: source.sha,
  role: 'dog-collar',
  mesh: 'DogCollar',
  rig: 'DogRig',
  pivots,
  secondaryJoint: 'Head',
  width,
  height,
  atlas: await sharp(pixels, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer(),
};
const mesh = createTack(options);
fitCollar(mesh);

// Isolate the open iron casting in its own tilted plane. The generated
// rivets and top of the eye run into the fur. Terminate it inside the link.
const iron = points.map(([x, y, z]) => {
  const dx = x + 307,
    dy = y - 35,
    dz = z - 125;
  return [0.89 * dx + 0.456 * dz, dy, 0.89 * dz - 0.456 * dx - 0.26 * dy];
});
const keep = iron.map(([x, y, z]) => Math.abs(z) < 7.8 && y < 19 && Math.hypot(x, y) < 22);
const faces = [];
for (let i = 0; i < source.faces.length; i += 3) {
  const a = source.faces[i],
    b = source.faces[i + 1],
    c = source.faces[i + 2];
  if (keep[a] && keep[b] && keep[c]) faces.push(a, b, c);
}
await MeshoptSimplifier.ready;
const [rim] = MeshoptSimplifier.simplify(
  new Uint32Array(faces),
  new Float32Array(iron.flat()),
  3,
  3 * 560,
  0.01,
  ['Prune'],
);
if (rim.length < 450) throw Error('Missing iron throat ring.');
const bind = weights(ringCentre);
const ids = new Map();
function cast(i) {
  if (!ids.has(i)) {
    const [x, y, z] = iron[i];
    const point = [
      ringCentre[0] + x * 0.00116,
      ringCentre[1] + y * 0.00126,
      ringCentre[2] + z * 0.00112 + y * 0.00013,
    ];
    ids.set(
      i,
      mesh.vertex(
        point,
        [1536 + Math.min(460, Math.max(-460, 90 * z + 4 * y)), 142],
        'Neck',
        bind.Neck,
        bind.Head,
      ),
    );
  }
  return ids.get(i);
}
for (let i = 0; i < rim.length; i += 3)
  mesh.triangle(cast(rim[i]), cast(rim[i + 1]), cast(rim[i + 2]));
const fittedSourceSha256 = await mesh.save();
const low = createTack({ ...options, formation: { pixels, fittedSourceSha256 } });
fitCollar(low);
await low.save();
