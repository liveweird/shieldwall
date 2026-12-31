import { importAnimal } from './import-animal.mjs';
import { aligned, fit, pivots, weights } from './horse-fit.mjs';
import { paintSurface } from './paint-surface.mjs';

await importAnimal({
  role: 'horse',
  sha256: '3de7c0dff0c1284ef453a516d9965cd58d655832db3881e792c237b30baeba8f',
  rig: 'HorseRig',
  mesh: 'HorseBody',
  coat: 'BayCoat',
  aligned,
  fit,
  pivots,
  weights,
  paint(data, surface) {
    // Retain the bay coat, dark points, mane and forehead star. Lift the darkest
    // values and neutralise the spurious yellow cast on the inner thighs.
    for (let i = 0; i < data.length; i += 3) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const yellow = Math.max(0, g - 0.55 * r) * Math.min(1, Math.max(0, (r - b - 28) / 50));
      data[i] = Math.min(255, r * 1.03 + 6);
      data[i + 1] = Math.min(255, g * 1.04 + 7 - 0.95 * yellow);
      data[i + 2] = Math.min(255, b * 1.04 + 7);
    }
    // The single-view bake closed both eyelids. Project iris, pupil and a small
    // catchlight across the UV islands on each measured eye socket.
    paintSurface(
      { ...surface, point: (i) => fit(surface.point(i)) },
      (x, y, z) => y > 1.47 && y < 1.63 && z > 0.78 && z < 1.02 && Math.abs(x) > 0.035,
      (i, x, y, z) => {
        const left = x > 0;
        const d = Math.abs(x) - (left ? 0.112 : 0.084);
        const f = z - 0.904;
        const u = (f * 0.86 - d * 0.51) / 0.037;
        const v = (y - 1.544 + 0.01 * u) / 0.021;
        const r = u * u + v * v + 0.32 * Math.abs(u * v);
        if (r > 1.2 || Math.abs(d) > 0.046) return;
        const light = Math.max(0, 0.62 - v);
        let color = [27, 17, 14];
        if (r < 0.71) color = [53 + 32 * light, 27 + 19 * light, 14 + 10 * light];
        if (((u - 0.09) / 0.51) ** 2 + ((v - 0.02) / 0.49) ** 2 < 1) color = [15, 11, 10];
        if ((u - 0.24) ** 2 + ((v - 0.3) * 0.62) ** 2 < 0.018) color = [249, 231, 199];
        const opacity = Math.min(1, (1.2 - r) * 3.2);
        for (let k = 0; k < 3; k++) data[i + k] += opacity * (color[k] - data[i + k]);
      },
    );
  },
});
