import { writeVehicle } from './draft-vehicle-mesh.mjs';
import { readTack } from './tack-mesh.mjs';

const source = await readTack(
  process.argv[2],
  '070f1554bd9aa640d020b44be8711c6657e6deab94273c93f55481564df8cae2',
);
const { positions, faces } = source;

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

await writeVehicle({
  source,
  points,
  role: 'two-wheeled-cart',
  generator: 'Shieldwall two-wheeled cart',
  material: 'Oak and iron',
  build({ low, add, addShaft, simplify }) {
    add('CartBody', simplify(body, frame, low ? 2100 : 17500));
    const rolling = simplify(wheel, wheelFit, low ? 950 : 7500);
    const poleMesh = simplify(shaft, pole, low ? 250 : 1800);
    for (const side of [1, -1]) {
      const suffix = side === 1 ? '.L' : '.R';
      add('Wheel' + suffix, rolling, { translation: [side * 0.565, 0.48, -0.23] }, side);
      addShaft(poleMesh, [0.4, 0.48, 1.02], [-0.04, 0.02, 1.53], side);
    }
  },
});
