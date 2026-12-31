import { importSculpt, smooth } from './import-sculpt.mjs';
import { handlerRig } from './axe-handler-rig.mjs';
import { paintSurface } from './paint-surface.mjs';

// Measured after levelling the supplied red_axe_handler.glb on the boot soles.
const scale = 1.94 / 835;
const ramp = (x, a, b) => smooth((x - a) / (b - a));
const pivots = {
  'Shoulder.R': [-102, 212, 7],
  'UpperArm.R': [-149, 181, 31],
  'LowerArm.R': [-163, 47, 51],
  'Hand.R': [-164, -94, 77],
  'Shoulder.L': [106, 217, 0],
  'UpperArm.L': [147, 186, -3],
  'LowerArm.L': [162, 47, -9],
  'Hand.L': [171, -91, 17],
  Neck: [-21, 269, 29],
  Head: [-24, 333, 51],
  'UpperLeg.R': [-71, -30, 3],
  'LowerLeg.R': [-94, -222, 1],
  'Foot.R': [-119, -372, -20],
  'UpperLeg.L': [69, -29, -8],
  'LowerLeg.L': [103, -222, -12],
  'Foot.L': [127, -369, -22],
};
const axis = [163, -118, 128].map((v) => v / Math.hypot(163, 118, 128));
const measure = (xyz) => xyz.reduce((d, v, k) => d + (v - pivots['Hand.R'][k]) * axis[k], 0);

function world([x, y, z]) {
  const boot = ramp(y, -286, -366);
  const lateral = x > 0 ? 127 : -119;
  const yaw = (x > 0 ? -0.42 : -0.07) * boot;
  const a = x - lateral,
    b = z + 22;
  // Pull the pointed outer brow back onto the forehead.
  const ridge = ramp(x, 30, 49) * ramp(z, 47, 66) * ramp(y, 342, 350) * ramp(y, 367, 358);
  const X = lateral + Math.cos(yaw) * a + Math.sin(yaw) * b - 7 * ridge;
  const Z = -22 + Math.cos(yaw) * b - Math.sin(yaw) * a - 5 * ridge;
  const bottom = x > 0 ? -418 : -417 + 0.017 * z;
  const Y = Math.max(0, y + 417 - (bottom + 417) * ramp(y, -365, -406));
  return [(X - (x > 0 ? 11 : -4) * boot) * scale, Y * scale, Z * scale];
}

// Both sides of the sculpted handle run through the fist. The long
// return strand also touches the coat below the belt.
function cutLead([x, y, z]) {
  const hem = 156 + 18 * ramp(y, -129, -173) - 0.004 * (z + 10) ** 2;
  return (
    x > 215 ||
    (y < -60 &&
      x > 131 &&
      ((z > 45 && x > 135 && y > -142) ||
        (z < -22 && z > -80 && x > 158 && y > -124) ||
        (y < -117 && y > -270 && z > -61 && z < 90 && x > (y < -181 ? 166 : Math.max(145, hem))) ||
        (x > 134 && x < 142 && y > -121 && z > -21 && z < 48)))
  );
}
// Sample clean cloth on the same panel rather than the leather baked
// into the outside edge of the hem.
function tunicSample(height) {
  const y = height - 417;
  return y < -191 ? [100, -220, 48] : y < -164 ? [117, -183, 78] : [100, -133, 75];
}
// The return strand cuts through the side of the cream border. Rebuild
// the rolled edging between the intact front panel and the cape.
function hem(body, nodeByJoint) {
  const { positions, normals, uvs, indices, joints, weights, tangents } = body;
  const start = positions.length / 3;
  const nearest = (a, b, c) => {
    let best = Infinity,
      index = 0;
    body.points.forEach(([x, y, z], i) => {
      const distance = (x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2;
      if (distance < best) {
        best = distance;
        index = i;
      }
    });
    return index;
  };
  const thread = nearest(117, -183, 78),
    wool = nearest(100, -133, 75);
  // Duplicate the seam so the two fabrics use separate atlas samples.
  const profile = [
    [-26, 37],
    [-10, 22],
    [-4, 6],
    [0, 0],
    [0, 0],
    [1, -2],
    [0.4, -5],
    [1, -15],
    [0, -19],
    [-6, -20],
    [-24, -17],
  ];
  for (let row = 0; row <= 28; row++) {
    const z = 70 - 5 * row;
    const bottom = -182 - 0.13 * z;
    const x = 173 - 0.0086 * (z + 8) ** 2;
    const slope = 0.0172 * (z + 8);
    for (const [j, [out, drop]] of profile.entries()) {
      const y = bottom + 19 + drop;
      const next = positions.length / 3;
      positions.push(...world([x + out, y, z]));
      const tilt = [0.5, 0.4, 0.3, 0.2, 0.7, 0, 0, 0, -0.7, -2, -1][j];
      const norm = Math.hypot(1, tilt, slope);
      normals.push(1 / norm, tilt / norm, slope / norm);
      const t = Math.hypot(1, slope);
      tangents.push(-slope / t, 0, 1 / t, 1);
      const sample = j < 4 ? wool : thread;
      uvs.push(uvs[2 * sample], uvs[2 * sample + 1]);
      const leg = ramp(y, -131, -210) * ramp(z, -84, -50);
      joints.push(nodeByJoint.get('Hips'), leg ? nodeByJoint.get('UpperLeg.L') : 0, 0, 0);
      weights.push(1 - leg, leg, 0, 0);
      if (row && j && j !== 4) {
        const prev = next - profile.length;
        indices.push(prev - 1, prev, next, next, next - 1, prev - 1);
      }
    }
  }
  for (let i = 0; i < start; i++) {
    const x = positions[i * 3] / scale,
      y = positions[i * 3 + 1] / scale - 417,
      z = positions[i * 3 + 2] / scale;
    if (x < 120 || y > -70 || y < -195 || Math.abs(z) > 73) continue;
    // Fold the thin remnants of the strap into the cloth under the fist.
    if (y > -144 && joints[i * 4] === nodeByJoint.get('Hips')) {
      const envelope = 130 + 26 * ramp(y, -82, -144) - 0.003 * z * z;
      positions[i * 3] -= scale * Math.max(0, x - envelope);
    }
    if (y > -133) continue;
    const inset = ramp(y, -133, -157) * ramp(y, -195, -179) * ramp(Math.abs(z), 73, 52);
    const bound = 170 - 0.0086 * (z + 8) ** 2;
    positions[i * 3] -= scale * inset * Math.max(0, x - bound);
    positions[i * 3 + 1] += scale * inset * ramp(x, 120, 143) * ramp(y, -157, -182) * 6;
  }
}

// Restore the pad and curled tip where the baked handle crossed the thumb.
function thumb(body, nodeByJoint) {
  const { positions, normals, uvs, indices, joints, weights, tangents } = body;
  const rings = [
    [170, -78, 29, 4],
    [166, -81, 35, 10],
    [160, -86, 36, 11],
    [155, -93, 34, 10],
    [154, -98, 30, 9],
    [155, -103, 26, 8],
    [157, -106, 23, 5],
    [159, -106, 21, 1],
  ];
  const skin = body.points.findIndex(([x, y, z]) => Math.hypot(x - 193, y + 81, z - 35) < 6);
  if (skin < 0) throw Error('Missing knuckle skin sample');
  const sides = 12;
  for (const [row, [x, y, z, radius]] of rings.entries()) {
    const before = rings[Math.max(0, row - 1)],
      after = rings[Math.min(row + 1, rings.length - 1)];
    const dx = after[0] - before[0],
      dy = after[1] - before[1],
      dz = after[2] - before[2];
    const len = Math.hypot(dx, dy, dz),
      yz = Math.hypot(dy, dz);
    const u = [yz / len, (-dy * dx) / (len * yz), (-dz * dx) / (len * yz)],
      v = [0, dz / yz, -dy / yz];
    const first = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides;
      const normal = u.map((q, k) => q * Math.cos(a) + v[k] * Math.sin(a));
      positions.push(...world([x, y, z].map((p, k) => p + radius * normal[k])));
      normals.push(...normal);
      tangents.push(dx / len, dy / len, dz / len, 1);
      uvs.push(uvs[2 * skin], uvs[2 * skin + 1]);
      joints.push(nodeByJoint.get('Hand.L'), 0, 0, 0);
      weights.push(1, 0, 0, 0);
      if (row) {
        const m = first + i,
          n = first + ((i + 1) % sides);
        indices.push(m - sides, n - sides, n, n, m, m - sides);
      }
    }
  }
}

// The entire axe clears the tunic. Follow its connected component from
// the right sleeve down to the edge of the blade, including behind the knee.
function armRegion(side, x, y, z) {
  return side === '.R' ? y > -290 : y >= -78 || (x > 146 && y > -123 && z > -22 && z < 46);
}
// The axe-side cloak comes forward behind the bracer. Keep it on the torso.
function sleeveDepth(x, y, z) {
  if (x > 0) return ramp(z, -68, -28);
  const back = ramp(y, 49, 148) * 32;
  return ramp(z, -10 - back, 14 - back);
}
function partAt(xyz, region) {
  if (region.arm !== '.R') return 'Body';
  const [x, y] = xyz,
    d = measure(xyz);
  const radius = Math.hypot(...xyz.map((v, k) => v - pivots['Hand.R'][k] - d * axis[k]));
  return (d < -52 && x < -194 && radius < 28 && y < -24) || (d > 49 && y < -103) || y < -143
    ? 'Axe'
    : 'Body';
}
function paint(source) {
  const data = source.albedo;
  // Bring out the warm wool, braid and leather under the battlefield light.
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = data.subarray(i, i + 3);
    const mantle = ramp(r - 1.6 * g, 0, 20) * ramp(b - 0.8 * g, -6, 4);
    const fabric = ramp(g - 0.73 * r, -2, 9) * ramp(0.88 * g - b, -3, 6);
    const lift = 6 + 3 * mantle + 7 * fabric;
    data[i] = Math.min(255, r * (1.15 + 0.04 * mantle + 0.13 * fabric) + lift);
    data[i + 1] = Math.min(255, g * (1.08 + 0.06 * mantle + 0.16 * fabric) + lift);
    data[i + 2] = Math.min(255, b * (1.08 + 0.08 * mantle + 0.15 * fabric) + lift);
  }
  // Remove the trace of the lead from the woven edging and the knuckles.
  paintSurface(
    source,
    (x, y, z) => x > 115 && x < 220 && y < -65 && y > -198 && z > -58,
    (i, x, y, z) => {
      if (x > 151 && y > -119 && z > -21 && z < 48) {
        const [r, g, b] = data.subarray(i, i + 3);
        if (r < 144 || b > r * 0.57 || g > r * 0.77) data.set([181, 114, 75], i);
      }
      if (x < 129 || y > -128 || y < -186 || z < -47) return;
      const trim = ramp(y, -161 - 0.12 * z, -164 - 0.12 * z);
      const shade = Math.sin(y * 1.6 + z * 0.37) * 2 + Math.sin(z * 0.28) * 2;
      const strength = ramp(x, 129, 148);
      for (let k = 0; k < 3; k++) {
        const cloth = [90, 76, 45][k],
          edge = [207, 167, 113][k];
        data[i + k] += strength * (cloth + (edge - cloth) * trim + shade - data[i + k]);
      }
    },
  );
  paintSurface(
    source,
    (x, y, z) => x > 44 && y < -226 && y > -277 && z > 10,
    (i, x, y) => {
      if (data[i] < 36) data.set(y < -250 ? [96, 65, 41] : [84, 28, 26], i);
    },
  );
  paintSurface(
    source,
    (x, y, z) => y > 308 && y < 366 && x > -30 && x < 62 && z > 56,
    (i, x, y, z) => {
      const [r, g, b] = data.subarray(i, i + 3);
      const right = x < 23;
      const [cx, cy, cz] = right ? [0, 330, 114.6] : [41.8, 339.7, 76];
      const u = ((x - cx) * 0.795 - (z - cz) * 0.606) / 9.45;
      const v = (y - cy - u * 2.1) / 3.1;
      // The generator painted both raised brows grey and the lids black.
      if (v > 1.1 && Math.abs(u) < 2.8 && r < 153 && b > r * 0.51 && g > r * 0.71) {
        data.set([r * 0.58 + 13, g * 0.38 + 6, b * 0.27 + 3], i);
      }
      const distance = u * u + v * v + 0.51 * Math.abs(u * v);
      if (Math.abs(z - cz) > 12) return;
      if (distance > 1.64) {
        if (distance < 3.6 && v < 0.4 && g > r * 0.64 && r < 115) data.set([152, 92, 57], i);
        return;
      }
      const iris = 9.6 * (u - 0.09) ** 2 + v * v * 0.93;
      let color = distance > 0.79 ? [62, 31, 20] : [178, 137, 106];
      if (iris < 1.17)
        color =
          iris > 0.86 ? [51, 29, 18] : iris < 0.26 ? [22, 14, 9] : [111 - 26 * v, 64 - 17 * v, 32];
      if ((u + 0.014) ** 2 + 0.12 * (v - 0.25) ** 2 < 0.006) color = [249, 232, 205];
      const alpha = ramp(distance, 1.64, 0.74);
      for (let k = 0; k < 3; k++) data[i + k] += alpha * (color[k] - data[i + k]);
    },
  );
}
const rig = handlerRig({
  faction: 'hill',
  pitch: 0.225,
  shift: 0.165,
  scale,
  cutLead,
  armRegion,
  neck: [[-0.29, -0.29, -0.18], 0.448],
  measure,
  axis,
  elbowHeight: 40,
  sleeveDepth,
  tunicSample,
});
await importSculpt({
  ...rig,
  finish(context) {
    rig.finish(context);
    hem(context.parts.get('Body'), context.nodeByJoint);
    thumb(context.parts.get('Body'), context.nodeByJoint);
  },
  sha256: 'a0a467ab3233d1c9a8a3be282dd9577d15f14e097500d3a8e5a0c672da2fffe0',
  name: 'Red Axe Handler',
  output: 'red-axe-handler.glb',
  world,
  pivots,
  partAt,
  claspPoint: [-49, 188, 115],
  paint,
});
