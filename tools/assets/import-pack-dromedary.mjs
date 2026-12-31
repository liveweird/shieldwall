import sharp from 'sharp';
import { createTack, readTack } from './tack-mesh.mjs';
import { width, height, tackProjection } from './tack-projection.mjs';
import { pivots } from './dromedary-fit.mjs';
import { fitHarness } from './dromedary-harness.mjs';
import { fitWater } from './dromedary-water.mjs';

const source = await readTack(
  process.argv[2],
  'b0278fc2e341f94bc875ca48f2d0b5d03c6507838dc0480799400c2a2461bb6b',
);
// In this bake the other flank has a second tail, a blue sack and a vessel
// on the shoulder. Project only the intact equipment, before correcting yaw.
const {
  pixels: original,
  depth,
  project,
} = await tackProjection(source, (x, y, z) => [x * 2600 + 305, 980 - y * 2600, z * 1000 + 330]);
project((p) => p, 0, 1100);
const sample = (u, v) => 3 * (Math.round(u) + width * Math.round(v));
const clamp = (x) => Math.min(255, Math.max(0, x));
const pixels = Buffer.alloc(width * height * 3);
for (let v = 0; v < height; v++)
  for (let u = 0; u < width; u++) {
    const index = sample(u, v);
    const grain = original[sample(504 + (u % 83), 798 + (v % 137))] - 110;
    const edge = Math.abs(u - 155) / 115;
    let rgb;
    if (v < 485) {
      // Flatten the perspective in the surviving border. Repeat its stepped
      // diamonds on both ends and continue the weave under the removable load.
      const x = Math.min(u - 40, 1160 - u),
        y = (v + 9) % 68;
      const wool = original[sample(322 + (u % 39), 550 + (v % 93)) + 2] - 66;
      const thread = 0.16 * wool + 4 * Math.sin(1.7 * v) + 3 * Math.cos(2.2 * u + v * 0.45);
      const diamond = Math.abs(Math.floor((x - 129) / 5)) + Math.abs(Math.floor((y - 32) / 5));
      const rust = (x > 45 && x < 81) || (x > 181 && x < 215);
      rgb = rust ? [162, 62, 38] : [44, 52, 82];
      if ((diamond >= 5 && diamond <= 7) || (Math.abs(x - 130) < 6 && Math.abs(y - 34) > 27))
        rgb = [234, 191, 126];
      if (x < 8 || Math.abs(v - 452) < 4) rgb = [26, 30, 46];
      if (v > 440 && v < 450) rgb = u % 9 < 5 ? [242, 201, 146] : [185, 101, 49];
      if (v >= 456) rgb = [94, 49, 32];
      const fold =
        0.89 +
        0.07 * Math.cos(u * 0.067 + Math.sin(v * 0.016)) +
        0.05 * Math.sin(u * 0.146 + v * 0.009);
      rgb = rgb.map((c) => c * fold + thread);
    } else if (u < 300) {
      // Rolled edges and contrasting saddle stitching along the hide.
      rgb = [121, 58, 33];
      if (edge > 0.94) rgb = [52, 25, 17];
      else if (edge > 0.86) rgb = [179, 102, 61];
      else if (edge > 0.75 && edge < 0.81 && v % 37 < 24) rgb = [231, 174, 108];
      rgb = rgb.map((c) => c + grain * 0.42 + 5 * Math.sin(0.124 * u + 0.03 * v));
    } else if (u >= 880) {
      const wood = original[sample(480 + (v % 197), 445 + (u % 41))] - 143;
      rgb = [174, 108, 61].map(
        (c) => c + wood * 0.66 + 7 * Math.cos(u * 0.68 + 1.6 * Math.sin(0.038 * v)),
      );
    } else if (v < 1090) {
      // Undo the yellow cast on the leather, leaving the iron highlights cool.
      const [r, g, b] = original.subarray(index, index + 3);
      rgb = r - b < 19 ? [r + 14, g + 9, b + 8] : [r * 1.22 + 6, g * 0.94, b * 1.09 + 3];
    } else {
      const iron = 85 + 72 * Math.cos((u - 458) * 0.021) + 51 * Math.exp(-(((u - 473) / 11) ** 2));
      rgb =
        u < 565
          ? [iron + 16, iron + 9, iron]
          : u < 640
            ? [60, 30, 18]
            : u < 730
              ? [229, 183, 120]
              : u < 805
                ? [35, 39, 66]
                : [172, 110, 61];
    }
    for (let k = 0; k < 3; k++) pixels[index + k] = clamp(rgb[k]);
  }

for (const [role, mesh, fit] of [
  ['dromedary-harness', 'DromedaryHarness', fitHarness],
  ['dromedary-water', 'DromedaryWater', fitWater],
]) {
  const sheet = Buffer.from(pixels);
  // Discard the unused part of each atlas before compression.
  if (fit === fitWater) sheet.fill(0, 0, sample(0, 480));
  else for (let v = 490; v < 1085; v++) sheet.fill(0, sample(300, v), sample(879, v));
  const atlas = await sharp(sheet, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 93, chromaSubsampling: '4:4:4' })
    .toBuffer();
  const options = {
    role,
    mesh,
    sha: source.sha,
    rig: 'DromedaryRig',
    pivots,
    secondaryJoint: 'Head',
    atlas,
    width,
    height,
  };
  const high = createTack(options);
  fit(high, depth);
  const fittedSourceSha256 = await high.save();
  const low = createTack({ ...options, formation: { pixels: sheet, fittedSourceSha256 } });
  fit(low, depth);
  await low.save();
}
