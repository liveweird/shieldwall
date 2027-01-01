// Measured in thousandths of the supplied red_bow.glb's source unit.
import { importSculpt, smooth, smoothCloth } from './import-sculpt.mjs';
import { archerGear, fitBow, fitBowClip, gripFrame, segmentBow } from './bow-rig.mjs';
import { paintSurface } from './paint-surface.mjs';

const c = Math.cos(0.164),
  s = Math.sin(0.164);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const scale = 1.94 / 956;
const world = ([x, y, z]) => [(-34 - x) * scale, (y + 441) * scale, (z + 110) * scale];
const pivots = {
  'UpperArm.R': [-165, 238, -107],
  'LowerArm.R': [-183, 78, -79],
  'Hand.R': [-183, -60, -34],
  'UpperArm.L': [94, 238, -104],
  'LowerArm.L': [138, 84, -76],
  'Hand.L': [174, -14, 38],
  Neck: [-37, 300, -97],
  Head: [-35, 398, -90],
  'UpperLeg.R': [-103, -45, -106],
  'LowerLeg.R': [-141, -236, -117],
  'Foot.R': [-163, -385, -122],
  'UpperLeg.L': [39, -45, -117],
  'LowerLeg.L': [69, -236, -136],
  'Foot.L': [91, -385, -143],
};
const frame = gripFrame(pivots['Hand.L'], [-0.4, 0.916, -0.033], [0.81, 0.34, 0.55]);
const swordGrip = [
  [-175, -72, -66],
  [-185, -85, -5],
].map(world);

// Grow across UV seams on the detached forearms. Restrict the search
// below the shoulders so the quiver strap and belt stay with the torso.
function segment(indices, point) {
  const vertices = segmentBow(indices, point, (mark) => {
    mark(
      'arrows',
      (x, y) => x < -204 && y > 360,
      ([, y]) => y > 300,
    );
    mark(
      'left',
      (x, y, z) => x > 185 && z > 27 && y < 10,
      ([, y]) => y < 112,
    );
    mark(
      'right',
      (x, y, z) => x < -195 && y > 5 && y < 20 && z > -70,
      ([, y]) => y < 112,
    );
    // The source cord runs into the tunic. Follow its free end down to
    // the fabric rather than cutting a hole through the front of the coat.
    mark(
      'cord',
      (x, y, z) => Math.abs(x - 108) < 6 && Math.abs(y - 120) < 6 && Math.abs(z + 9) < 5,
      ([x, y, z]) =>
        y > 1 &&
        z > -36 &&
        y < 235 &&
        Math.abs(x - 42 - 0.51 * y - 0.00036 * y * y) < 9 &&
        Math.abs(z + 33 - 0.13 * y - 0.0009 * y * y) < 9,
    );
  });
  const cloth = [];
  for (const node of new Set(vertices.values())) {
    node.weights = skinWeights(node.xyz, node.region);
    const [x, y, z] = node.xyz;
    // Keep the back of the shoulder against the rigid quiver. Blend the
    // neighbouring folds into the sleeve as the drawing elbow rises.
    if (
      (x < -94 && y > 104 && y < 285 && z < -160) ||
      (Math.abs(x + 24) < 70 && z < -179 && y > -22 && y < 85)
    )
      node.weights = { Chest: 1 };
    else if ((y > 18 && y < 335) || (y > -88 && Math.abs(x + 28) < 85 && z < -142))
      cloth.push(node);
  }
  smoothCloth(cloth, 82);
  return vertices;
}
function partAt(xyz, { region }) {
  const [x, y, z] = xyz;
  if (region === 'arrows') return 'Quiver';
  if (region === 'cord') return null;
  if (region === 'left' || (y > 90 && x > 146 && z > 0)) {
    const [u, v, w] = frame.atGrip(xyz);
    if ((v < -310 && y > -310 && z > 89 && x < -32) || (v > 188 && v < 252 && w < -24 && u > 76))
      return null;
    if (y < -55 || (z > 20 && v > 46) || (w > -46 && v < -50)) return 'Bow';
  }
  if (
    region !== 'right' &&
    y > -15 &&
    y < 302 &&
    ((z < -177 && Math.abs(x + 0.63 * y - 26) < 90) || (y > 250 && x < -116 && z < -84))
  )
    return 'Quiver';
  return 'Body';
}
function skinWeights([x, y, z], region) {
  if (y < -174 && !region) {
    const calf = smooth((-y - 196) / 74),
      foot = smooth((-y - 353) / 48);
    const side = x < -33 ? '.R' : '.L';
    const leg =
      smooth((-y - 174) / 92) *
      Math.max(smooth((-y - 229) / 38), smooth((Math.abs(x + 33) - 31) / 32));
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - calf),
      ['LowerLeg' + side]: leg * calf * (1 - foot),
      ['Foot' + side]: leg * foot,
    };
  }
  if (y >= 295) {
    const head = smooth((y - 303) / 44);
    return { Head: head, Chest: 1 - head };
  }
  if (region === 'cord') region = undefined;
  const right = region === 'right' || (!region && x < -34);
  const side = right ? '.R' : '.L';
  const sleeve =
    smooth((Math.abs(x + 34) - 73) / 45) * smooth((z + 164) / 41) * smooth((287 - y) / 78);
  const blend = smooth((y - 90) / 22);
  const arm = (region ? 1 - blend : 0) + blend * sleeve;
  const wrist = right ? smooth((-y + 19) / 54) : smooth((z + 44) / 56);
  const elbow = smooth((134 - y) / 95),
    chest = smooth((y + 15) / 154);
  const hip = smooth((-y - 2) / 105);
  return {
    Hips: (1 - arm) * hip,
    Spine: (1 - arm) * (1 - chest) * (1 - hip),
    Chest: (1 - arm) * chest,
    ['UpperArm' + side]: arm * (1 - elbow),
    ['LowerArm' + side]: arm * elbow * (1 - wrist),
    ['Hand' + side]: arm * wrist,
  };
}

function finish(rig) {
  fitBow(rig, {
    scale,
    ...frame,
    tips: [
      [91, -11],
      [89, -7],
    ],
    fletching: ([x, y, z]) => y > 355 && x < -196 && z > -118,
  });
}

// Across and forward axes of the turned face, centred between the eyes.
const across = (x, z) => 0.731 * (x + 2) - 0.682 * (z + 44);
const forward = (x, z) => 0.682 * (x + 2) + 0.731 * (z + 44);
function isHair(x, y, z, r, g, b) {
  return (
    y > 335 &&
    y < 422 &&
    x > -118 &&
    x < 46 &&
    forward(x, z) < -44 &&
    r < 110 &&
    r > g * 1.14 &&
    g > 15 &&
    b < g * 0.94
  );
}
function hairMask(body, albedo, info) {
  const strands = [];
  for (const [i, p] of body.points.entries()) {
    const u = Math.floor(body.uvs[i * 2] * info.width),
      v = Math.floor(body.uvs[i * 2 + 1] * info.height);
    const k = (v * info.width + u) * 3;
    if (isHair(...p, albedo[k], albedo[k + 1], albedo[k + 2])) strands.push(i);
  }
  return strands;
}
function paint(source) {
  const { albedo } = source;
  paintSurface(
    source,
    (x, y, z) =>
      (y > 320 && y < 447 && x > -124 && x < 60 && z > -162) ||
      (Math.abs(y + 10) < 29 && Math.abs(x - 37) < 23 && z > -53),
    (i, x, y, z) => {
      const r = albedo[i],
        g = albedo[i + 1],
        b = albedo[i + 2];
      // Restore wool where the missing half of the string was baked into the coat.
      if (y < 100) {
        if (y > -31 && y < 10 && Math.abs(x - 47 - 0.57 * y) < 10 && z > -43 && r > 1.11 * g) {
          const value = 52 + 5 * Math.sin(6 * x + y * 1.72) + 4 * Math.cos(x * 3 - y * 5);
          albedo.set([value, value * 0.97, value * 0.53], i);
        }
        return;
      }
      if (isHair(x, y, z, r, g, b)) {
        const light = Math.max(0.29, Math.min(1.3, (r + g) / 111));
        albedo.set([100 * light, 65 * light, 43 * light], i);
      }
      // Keep the baked orbital shadows. Replace only the white slits with
      // warm sclera, chestnut irises and a low, sloped upper lash line.
      if (Math.abs(forward(x, z)) > 10 || Math.abs(y - 418) > 12) return;
      const u = across(x, z),
        left = u < 0,
        dx = u - (left ? -24 : 24.6),
        dy = y - (left ? 414.6 : 421.4) - 0.136 * dx;
      if (Math.abs(dx) > 12 || Math.abs(dy) > 6) return;
      const arch = 1 - (dx / 11) ** 2,
        top = 2.6 * arch + (left ? -0.09 : 0.09) * dx,
        bottom = -2.9 * arch;
      if (dy < bottom - 0.6 || dy > top + 1.4) {
        if (b > r * 0.74 && r > 85) albedo.set([106, 63, 46], i);
        return;
      }
      const d = Math.hypot(dx, dy - 0.38);
      const shade =
        dy > top
          ? [39, 22, 18]
          : dy < bottom
            ? [117, 66, 46]
            : Math.hypot(dx + 1.2, dy - 1.42) < 0.76
              ? [248, 220, 192]
              : d < 1.94
                ? [21, 12, 10]
                : d < 3.36
                  ? [102, 60, 31]
                  : d < 4
                    ? [43, 26, 17]
                    : [161, 132, 107];
      albedo.set(shade, i);
    },
  );
}
await importSculpt({
  sha256: '3ca4c90b3591bcae7a9f30057619878bfb92f08b0ed6f2fa30196f80547650b8',
  name: 'Red Bow',
  role: 'bow',
  faction: 'hill',
  output: 'red-bow.glb',
  world,
  leveled,
  pivots,
  segment,
  skinWeights: (_, node) => node.weights,
  partAt,
  equipment: { Bow: 'Hand.L', Quiver: 'Chest' },
  fitClip: (clip, origins) => fitBowClip(clip, origins, 0.75),
  claspPoint: [-32, 228, -15],
  finish,
  extraGear: (joints, origins) => archerGear(joints, origins, 'hill', swordGrip),
  paint,
  hairMask,
});
