import { importAnimal } from './import-animal.mjs';
import { aligned, fit, pivots, weights } from './dromedary-fit.mjs';
import { paintSurface } from './paint-surface.mjs';

await importAnimal({
  role: 'dromedary',
  sha256: 'fa3a2d1de214573686a5118f3e9e5cd17cd660709b3d62bd976f155c312083bd',
  rig: 'DromedaryRig',
  mesh: 'DromedaryBody',
  coat: 'OchreCoat',
  preserveJoints: true,
  aligned,
  fit,
  pivots,
  weights,
  paint(data, surface) {
    // Warm the yellow bake toward the study's cinnamon shadows and honey highlights.
    for (let i = 0; i < data.length; i += 3) {
      data[i] = Math.min(255, 1.16 * data[i] + 11);
      data[i + 1] = Math.min(255, 1.07 * data[i + 1] + 9);
      data[i + 2] = Math.min(255, 1.16 * data[i + 2] + 11);
    }
    // The generated atlas has solid brown smears for both lids. Repaint in
    // surface space so each pupil remains continuous across texture islands.
    paintSurface(
      surface,
      (x, y, z) => y > 282 && y < 351 && z > 289 && z < 399,
      (i, x, y, z) => {
        const left = x > -30;
        // Two dark flecks above the inner corners are baked into the brow ridge.
        if (y > 326 && z > 351 && data[i] < 141 && data[i + 1] < 101) {
          const distance = left
            ? Math.hypot(x - 4, y - 337, z - 365)
            : Math.hypot(x + 48, y - 332, z - 385);
          if (distance < 10) data.set([188, 122, 67], i);
        }
        const dx = x - (left ? 12 : -71),
          dz = z - (left ? 336 : 365);
        const u = (left ? 0.972 * dz - 0.238 * dx : 0.573 * dz + 0.82 * dx) / 21;
        const v = (y - (left ? 318 : 310) + u * 2.7) / 9.3;
        const depth = left ? 0.972 * dx + 0.238 * dz : -0.573 * dx + 0.82 * dz;
        if (Math.abs(depth) > 17) return;
        const d = u * u + v * v + 0.57 * Math.abs(u * v);
        if (d > 1.45) return;
        const iris = 3.24 * (u - 0.075) ** 2 + 0.81 * v * v;
        let color = [38, 18, 11];
        if (d < 0.76) color = iris < 1.01 ? [105 - 52 * v, 56 - 32 * v, 24 - 12 * v] : [68, 35, 20];
        if (iris < 0.37) color = [19, 10, 6];
        if ((u - 0.24) ** 2 + ((v - 0.245) * 0.5) ** 2 < 0.009) color = [255, 240, 213];
        const a = Math.min(1, (1.45 - d) * 2.1);
        for (let k = 0; k < 3; k++) data[i + k] += a * (color[k] - data[i + k]);
      },
    );
  },
});
