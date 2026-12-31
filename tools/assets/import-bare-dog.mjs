import { importAnimal } from './import-animal.mjs';
import { aligned, fit, pivots, weights } from './dog-fit.mjs';
import { paintSurface } from './paint-surface.mjs';

await importAnimal({
  role: 'dog',
  sha256: 'b45c4565134b11b385c650e8fb6857809802b5543810912106bb1a70b0563400',
  rig: 'DogRig',
  preserveJoints: true,
  mesh: 'DogBody',
  coat: 'SableCoat',
  aligned,
  fit,
  pivots,
  weights,
  paint(data, surface) {
    // Lift the occluded side of the sable coat and soften the yellow bake.
    for (let i = 0; i < data.length; i += 3) {
      data[i] = Math.min(255, 1.08 * data[i] + 6);
      data[i + 1] = Math.min(255, 1.05 * data[i + 1] + 6);
      data[i + 2] = Math.min(255, 1.1 * data[i + 2] + 7);
    }
    // Recover the almond-shaped amber eyes across the original UV seams.
    paintSurface(
      surface,
      (x, y, z) => y > 198 && y < 243 && z > 333 && z < 430 && x > -36 && x < 70,
      (i, x, y, z) => {
        const side = x > 19 ? 1 : -1;
        const dx = x - (side > 0 ? 40.3 : -4.5),
          dz = z - (side > 0 ? 362.7 : 405.1);
        const u = (side * (0.705 * dx - 0.709 * dz)) / 11.1;
        const v = (y - 222 - 2.8 * u) / 4.85;
        const d = u * u + v * v + 0.58 * Math.abs(u * v);
        if (d > 1.3 || Math.abs(dx + dz) > 18) return;
        const r = (u + 0.06) ** 2 * 3.2 + v * v * 0.69;
        const glow = Math.max(0, 0.61 - v);
        let color = [34, 21, 14];
        if (d < 0.76)
          color = r < 0.94 ? [128 + 53 * glow, 69 + 40 * glow, 25 + 21 * glow] : [72, 41, 21];
        if (r < 0.26) color = [14, 11, 10];
        if ((u + 0.17 * side) ** 2 + ((v - 0.26) * 0.46) ** 2 < 0.013) color = [255, 243, 216];
        const alpha = Math.min(1, (1.3 - d) * 2.8);
        for (let k = 0; k < 3; k++) data[i + k] += alpha * (color[k] - data[i + k]);
      },
    );
  },
});
