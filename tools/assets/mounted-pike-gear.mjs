// Source landmarks in aligned sculpt units. The shield faces +X on the
// source and -X on the rig. The spear passes through the right fist.
const shieldPlane = (y, z) => 124 - 0.155 * (y - 95) + 0.11 * (z + 38);
const shieldRadius = (y, z) => Math.hypot((y - 94) / 118, (z + 35) / 109);
const spearAxis = (y) => [-29 - 0.064 * (y - 230), 101 + 0.14 * (y - 230)];

export function gearAt([x, y, z]) {
  if (shieldRadius(y, z) < 1.07 && x > shieldPlane(y, z) - 25 && x < 160) return 'Shield';
  if (y > 214) {
    const [shaftX, shaftZ] = spearAxis(y);
    const radius = y > 360 ? 28 : y > 315 ? 15 : 10.5;
    if (Math.hypot(x - shaftX, z - shaftZ) < radius) return 'Spear';
  } else if (y > 80 && y < 175) {
    const shaftX = -25 - 0.055 * (y - 170);
    const shaftZ = 93 + 0.13 * (y - 170);
    if (Math.hypot(x - shaftX, z - shaftZ) < 9.5) return 'Spear';
  }
  return undefined;
}

const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const scale = (v, s) => v.map((x) => x * s);
const dot = (a, b) => a.reduce((r, v, i) => r + v * b[i], 0);
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const unit = (v) => scale(v, 1 / (Math.hypot(...v) || 1));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function createPart(part, joint) {
  const positions = [],
    uvs = [],
    indices = [],
    normals = [],
    joints = [],
    weights = [];
  function vertex(position, uv) {
    const index = positions.length / 3;
    positions.push(...position);
    uvs.push(...uv);
    joints.push(joint, 0, 0, 0);
    weights.push(1, 0, 0, 0);
    return index;
  }
  function triangle(a, b, c, faceNormal) {
    const p = (i) => positions.slice(3 * i, 3 * i + 3);
    const normal = cross(sub(p(b), p(a)), sub(p(c), p(a)));
    if (Math.hypot(...normal) < 1e-12) return;
    if (faceNormal && dot(normal, faceNormal) < 0) [b, c] = [c, b];
    indices.push(a, b, c);
  }
  function seal() {
    // Smooth normals across welded atlas seams without joining their UVs.
    const accumulated = new Map(),
      keys = [],
      tangentSums = [],
      bitangentSums = [],
      tangents = [];
    const p = (i) => positions.slice(3 * i, 3 * i + 3);
    for (let i = 0; i < positions.length / 3; i++) {
      const key = p(i)
        .map((v) => Math.round(v * 1e6))
        .join();
      keys.push(key);
      tangentSums.push([0, 0, 0]);
      bitangentSums.push([0, 0, 0]);
      if (!accumulated.has(key)) accumulated.set(key, [0, 0, 0]);
    }
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3);
      const e = sub(p(b), p(a)),
        f = sub(p(c), p(a));
      const n = cross(e, f);
      const s = [uvs[2 * b] - uvs[2 * a], uvs[2 * b + 1] - uvs[2 * a + 1]];
      const t = [uvs[2 * c] - uvs[2 * a], uvs[2 * c + 1] - uvs[2 * a + 1]];
      const det = s[0] * t[1] - s[1] * t[0];
      const tangent =
        Math.abs(det) > 1e-12 ? scale(sub(scale(e, t[1]), scale(f, s[1])), 1 / det) : [0, 0, 0];
      const bitangent =
        Math.abs(det) > 1e-12 ? scale(sub(scale(f, s[0]), scale(e, t[0])), 1 / det) : [0, 0, 0];
      for (const j of [a, b, c]) {
        const key = keys[j];
        accumulated.set(key, add(accumulated.get(key), n));
        tangentSums[j] = add(tangentSums[j], tangent);
        bitangentSums[j] = add(bitangentSums[j], bitangent);
      }
    }
    for (const [i, key] of keys.entries()) {
      const sum = accumulated.get(key);
      const n = Math.hypot(...sum) > 1e-14 ? unit(sum) : [0, 1, 0];
      let t = sub(tangentSums[i], scale(n, dot(n, tangentSums[i])));
      if (Math.hypot(...t) < 1e-12) t = cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
      const u = unit(t);
      normals.push(...n);
      tangents.push(...u, dot(cross(n, u), bitangentSums[i]) < 0 ? -1 : 1);
    }
    Object.assign(part, { positions, normals, tangents, uvs, indices, joints, weights });
  }
  return { vertex, triangle, seal };
}

function copyUv(part, i) {
  return part.uvs.slice(2 * i, 2 * i + 2);
}

function sourceSwatch(part, target, qualify) {
  let nearest,
    distance = Infinity;
  for (let i = 0; i < part.indices.length; i += 3) {
    const face = part.indices.slice(i, i + 3);
    const [a, b, c] = face.map((j) => part.points[j]);
    const point = scale(add(add(a, b), c), 1 / 3);
    if (!qualify(point)) continue;
    const d = Math.hypot(...sub(point, target));
    if (d >= distance) continue;
    const [u, v, w] = face.map((j) => copyUv(part, j));
    const dv = sub(v, u);
    const dw = sub(w, u);
    if (Math.abs(dv[0] * dw[1] - dv[1] * dw[0]) < 1e-9) continue;
    nearest = [u, dv, dw];
    distance = d;
  }
  if (!nearest) throw Error('Mounted gear is missing its source surface');
  const [u, dv, dw] = nearest;
  return (s, t) => add(u, add(scale(dv, 0.05 + 0.42 * s), scale(dw, 0.05 + 0.42 * t)));
}

const corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

function copySurface(part, builder, place, include, clip) {
  const seen = new Map();
  function original(i) {
    if (!seen.has(i)) seen.set(i, builder.vertex(place(part.points[i]), copyUv(part, i)));
    return seen.get(i);
  }
  const crossings = new Map();
  function intersection(a, b, va, vb) {
    const key = Math.min(a, b) + ':' + Math.max(a, b);
    if (!crossings.has(key)) {
      const f = va / (va - vb);
      const point = mix(part.points[a], part.points[b], f);
      crossings.set(key, builder.vertex(place(point), mix(copyUv(part, a), copyUv(part, b), f)));
    }
    return crossings.get(key);
  }
  for (let i = 0; i < part.indices.length; i += 3) {
    const face = part.indices.slice(i, i + 3);
    const points = face.map((j) => part.points[j]);
    if (!include(points)) continue;
    if (!clip) {
      builder.triangle(...face.map(original));
      continue;
    }
    const contour = [];
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3,
        a = face[j],
        b = face[k],
        va = clip(points[j]),
        vb = clip(points[k]);
      if (va >= 0) contour.push(original(a));
      if ((va > 0 && vb < 0) || (va < 0 && vb > 0)) contour.push(intersection(a, b, va, vb));
    }
    for (let j = 2; j < contour.length; j++)
      builder.triangle(contour[0], contour[j - 1], contour[j]);
  }
}

function fitShield(part, joint, grip) {
  const normal = unit([-0.982, 0.035, 0.19]);
  const forward = unit([0.19, 0, 0.982]);
  const up = unit(cross(normal, forward));
  const centre = [-0.505, 1.137, 0.005];
  const radius = 0.45;
  const place = (u, v, d) =>
    add(centre, add(scale(forward, u), add(scale(up, v), scale(normal, d))));
  const fromSource = ([x, y, z]) => {
    const dy = (y - 94) / 118;
    const dz = (z + 35) / 109;
    const r = Math.hypot(dy, dz);
    const shrink = Math.min(1, 0.997 / r);
    // Flatten the boards while keeping the raised boss and original rim relief.
    const relief = x - shieldPlane(y, z);
    const depth =
      r < 0.29 ? clamp(relief * 0.00245, -0.003, 0.063) : clamp(relief * 0.00055, -0.004, 0.01);
    return place(dz * radius * shrink, dy * radius * shrink, depth);
  };
  const out = createPart(part, joint);
  copySurface(part, out, fromSource, ([a, b, c]) => {
    // Only the outward faces belong to the painted shield. The inward
    // surface is fused to the glove, cloak and sleeve.
    const centre = scale(add(add(a, b), c), 1 / 3);
    const [x, y, z] = centre;
    const delta = cross(sub(b, a), sub(c, a));
    return (
      delta[0] < Math.hypot(...delta) * 0.3 &&
      x > shieldPlane(y, z) - 25 &&
      shieldRadius(y, z) < 1.015
    );
  });

  const rimUv = sourceSwatch(
    part,
    [111, 94, -139],
    ([x, y, z]) =>
      shieldRadius(y, z) > 0.92 && shieldRadius(y, z) < 1.025 && x > shieldPlane(y, z) - 6,
  );
  const rearUvs = [
    sourceSwatch(
      part,
      [92, 161, -89],
      ([x, y, z]) => x < shieldPlane(y, z) - 15 && y > 141 && z < -68,
    ),
    sourceSwatch(
      part,
      [108, 61, -88],
      ([x, y, z]) => x < shieldPlane(y, z) - 15 && y < 82 && z < -64,
    ),
    sourceSwatch(
      part,
      [111, 58, 2],
      ([x, y, z]) => x < shieldPlane(y, z) - 14 && y < 81 && z > -12,
    ),
  ];
  const strapUv = sourceSwatch(
    part,
    [111, 67, -29],
    ([x, y, z]) => x < shieldPlane(y, z) - 16 && z > -49 && z < -17 && y < 88,
  );
  const rear = scale(normal, -1);
  function bandQuad(points, uv, dir) {
    const ids = points.map((p, i) => out.vertex(p, uv(...corners[i])));
    out.triangle(ids[0], ids[1], ids[2], dir);
    out.triangle(ids[0], ids[2], ids[3], dir);
  }

  // Rounded lip closes both the original edge and the replacement back.
  // Three radial bands catch the light separately at the rim.
  const sides = 80;
  const edgeProfile = [
    [0.432, -0.006],
    [0.445, 0.003],
    [0.45, -0.004],
    [0.45, -0.019],
    [0.441, -0.026],
  ];
  for (let i = 0; i < sides; i++) {
    const a = (i * (2 * Math.PI)) / sides,
      b = ((i + 1) * (2 * Math.PI)) / sides;
    const edge = (angle, [r, d]) => place(r * Math.cos(angle), r * Math.sin(angle), d);
    const outward = add(scale(forward, Math.cos(a)), scale(up, Math.sin(a)));
    for (let k = 1; k < edgeProfile.length; k++)
      bandQuad(
        [
          edge(a, edgeProfile[k - 1]),
          edge(b, edgeProfile[k - 1]),
          edge(b, edgeProfile[k]),
          edge(a, edgeProfile[k]),
        ],
        rimUv,
        k < 2 ? add(outward, normal) : k > 3 ? sub(outward, normal) : outward,
      );
  }

  // Enclose the rear with horizontal planks and two dark transverse straps.
  // Their muted colours are sampled from clean areas of the supplied atlas.
  const boardRadius = 0.443;
  const boards = 6;
  for (let i = 0; i < boards; i++) {
    const low = boardRadius * ((2 * i) / boards - 1);
    const high = boardRadius * ((2 * (i + 1)) / boards - 1);
    let previous;
    const boardDepth = -0.022 - 0.002 * (i % 2);
    for (let j = 0; j <= 10; j++) {
      const v = low + ((high - low) * j) / 10;
      const u = Math.sqrt(Math.max(0, boardRadius ** 2 - v ** 2));
      const current = [place(-u, v, boardDepth), place(u, v, boardDepth)];
      if (previous)
        bandQuad(
          [previous[0], previous[1], current[1], current[0]],
          rearUvs[i % rearUvs.length],
          rear,
        );
      previous = current;
    }
  }
  for (const u of [-0.17, 0.14]) {
    const bar = (du, v) => place(u + du, v, -0.033);
    bandQuad(
      [bar(-0.027, -0.387), bar(0.027, -0.387), bar(0.027, 0.387), bar(-0.027, 0.387)],
      strapUv,
      rear,
    );
  }
  // Wrist strap follows the forearm behind the shield. Keep it clear of the rein grip.
  const buckle = (v, t, d) =>
    mix(place(0.18, v, -0.025), add(grip, [-0.105, v * 0.3, -0.16]), t).map(
      (p, i) => p + d * normal[i],
    );
  bandQuad(
    [buckle(-0.13, 0, 0), buckle(-0.085, 0, 0), buckle(-0.085, 1, 0), buckle(-0.13, 1, 0)],
    strapUv,
    rear,
  );
  bandQuad(
    [
      buckle(-0.13, 1, 0),
      buckle(-0.085, 1, 0),
      buckle(-0.085, 0.2, -0.009),
      buckle(-0.13, 0.2, -0.009),
    ],
    strapUv,
    rear,
  );
  out.seal();
}

function fitSpear(part, joint, grip) {
  const axis = unit([-0.034, 1, 0.136]);
  const right = unit(cross(axis, [0, 0, 1]));
  const forward = unit(cross(right, axis));
  const length = 2.2,
    head = 0.335,
    tip = 1;
  const shoulder = tip - head,
    butt = tip - length;
  const place = (distance, x, z) =>
    add(grip, add(scale(axis, distance), add(scale(right, x), scale(forward, z))));
  const out = createPart(part, joint);
  const firstCollar = 321;
  const tipSourceHeight = part.points.reduce((max, [, y]) => Math.max(max, y), firstCollar);
  copySurface(
    part,
    out,
    ([x, y, z]) => {
      const [cx, cz] = spearAxis(y);
      return place(
        shoulder + head * ((y - firstCollar) / (tipSourceHeight - firstCollar)),
        (cx - x) * 0.00236,
        (z - cz) * 0.00236,
      );
    },
    () => true,
    ([, y]) => y - firstCollar,
  );

  // The original shaft disappears into the saddle. Use its visible grain
  // on a continuous, tapered shaft which passes through the sculpted grip.
  const sides = 24;
  const stations = [
    [butt, 0.012],
    [butt + 0.018, 0.015],
    [0, 0.018],
    [shoulder - 0.02, 0.016],
    [shoulder + 0.008, 0.016],
  ];
  for (let i = 0; i < sides; i++) {
    const a = (i * (2 * Math.PI)) / sides,
      b = ((i + 1) * (2 * Math.PI)) / sides;
    const m = (a + b) / 2;
    const edge = (angle, [d, r]) => place(d, r * Math.cos(angle), r * Math.sin(angle));
    const n = add(scale(right, Math.cos(m)), scale(forward, Math.sin(m)));
    for (let j = 1; j < stations.length; j++) {
      const sourceY = 250 + (j % 4) * 12;
      const [cx, cz] = spearAxis(sourceY);
      const uv = sourceSwatch(
        part,
        [cx - Math.cos(m) * 7.6, sourceY, cz + Math.sin(m) * 7.6],
        ([, y]) => y > 233 && y < 313,
      );
      const ids = [
        edge(a, stations[j - 1]),
        edge(b, stations[j - 1]),
        edge(b, stations[j]),
        edge(a, stations[j]),
      ].map((p, i) => out.vertex(p, uv(...corners[i])));
      out.triangle(ids[0], ids[1], ids[2], n);
      out.triangle(ids[0], ids[2], ids[3], n);
      if (j === 1)
        out.triangle(out.vertex(place(butt, 0, 0), uv(0.5, 1)), ids[1], ids[0], scale(axis, -1));
    }
  }
  out.seal();
}

export function mountGear({ parts, origins, nodeByJoint }) {
  fitShield(parts.get('Shield'), nodeByJoint.get('Hand.L'), origins.get('Hand.L'));
  fitSpear(parts.get('Spear'), nodeByJoint.get('Hand.R'), origins.get('Hand.R'));
}
