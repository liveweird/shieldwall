// Source landmarks in aligned sculpt units. The shield faces +X on the
// source and -X on the rig. The spear passes through the right fist.
const shieldPlane = (y, z) => 124 - 0.155 * (y - 95) + 0.11 * (z + 38);
const shieldRadius = (y, z) => Math.hypot((y - 94) / 118, (z + 35) / 109);
const spearAxis = (y) => [-29 - 0.064 * (y - 230), 101 + 0.14 * (y - 230)];
const redShieldPlane = (y, z) => {
  const dy = y - 103;
  const dz = z + 39;
  return 128 - 0.224 * dy + 0.035 * dz - 0.00155 * dz ** 2 - 0.00045 * dy ** 2;
};
const redShieldRadius = (y, z) => Math.hypot((y - 100) / 117, (z + 38) / 113);
const redSpearAxis = (y) => [-45 - 0.052 * (y - 225), 110 + 0.181 * (y - 225)];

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

export function redGearAt([x, y, z]) {
  const r = redShieldRadius(y, z);
  const depth = x - redShieldPlane(y, z);
  // Allow the boss and rivet heads to protrude from the boards.
  const relief = r < 0.29 ? 29 : r > 0.83 ? 13 : 9;
  if (r < 1.035 && depth > -16 && depth < relief) return 'Shield';
  if (y > 216 || (y > 48 && y < 164)) {
    const [shaftX, shaftZ] = redSpearAxis(y);
    const radius = y > 364 ? 26 : y > 322 ? 13 : 10.5;
    if (Math.hypot(x - shaftX, z - shaftZ) < radius) return 'Spear';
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

const greenShield = {
  centre: [94, -35],
  radii: [118, 109],
  plane: shieldPlane,
  radius: shieldRadius,
  faceLimit: 1.015,
  faceDepth: -25,
  rim: [111, 94, -139],
  rear: [
    { target: [92, 161, -89], qualify: ([, y, z], depth) => depth < -15 && y > 141 && z < -68 },
    { target: [108, 61, -88], qualify: ([, y, z], depth) => depth < -15 && y < 82 && z < -64 },
    { target: [111, 58, 2], qualify: ([, y, z], depth) => depth < -14 && y < 81 && z > -12 },
  ],
  strap: {
    target: [111, 67, -29],
    qualify: ([, y, z], depth) => depth < -16 && z > -49 && z < -17 && y < 88,
  },
};

const redShield = {
  centre: [100, -38],
  radii: [117, 113],
  plane: redShieldPlane,
  radius: redShieldRadius,
  faceLimit: 1.035,
  faceDepth: -8,
  rim: [110, 93, -146],
  rear: [
    { target: [109, 90, -104], qualify: redShieldBoard },
    { target: [113, 45, -114], qualify: redShieldBoard },
    { target: [95, 140, -114], qualify: redShieldBoard },
  ],
  strap: {
    target: [109, 45, -133],
    qualify: ([, y, z], depth) => depth < -10 && z < -126 && y < 54,
  },
};

function redShieldBoard([, , z], depth) {
  return depth < -11 && z > -125 && z < -94;
}

const shieldNormal = unit([-0.982, 0.035, 0.19]);
const shieldForward = unit([0.19, 0, 0.982]);
const shieldUp = unit(cross(shieldNormal, shieldForward));
const shieldCentre = [-0.505, 1.137, 0.005];
const placeShield = (u, v, d) =>
  add(shieldCentre, add(scale(shieldForward, u), add(scale(shieldUp, v), scale(shieldNormal, d))));

function fitShield(part, joint, grip, source) {
  const normal = shieldNormal;
  const forward = shieldForward;
  const up = shieldUp;
  const radius = 0.45;
  const place = placeShield;
  const fromSource = ([x, y, z]) => {
    const dy = (y - source.centre[0]) / source.radii[0];
    const dz = (z - source.centre[1]) / source.radii[1];
    const r = Math.hypot(dy, dz);
    const shrink = Math.min(1, 0.997 / r);
    // Flatten the boards while keeping the raised boss and original rim relief.
    const relief = x - source.plane(y, z);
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
      x > source.plane(y, z) + source.faceDepth &&
      source.radius(y, z) < source.faceLimit
    );
  });

  const rimUv = sourceSwatch(
    part,
    source.rim,
    ([x, y, z]) =>
      source.radius(y, z) > 0.92 && source.radius(y, z) < 1.025 && x > source.plane(y, z) - 6,
  );
  const swatch = ({ target, qualify }) =>
    sourceSwatch(part, target, (p) => qualify(p, p[0] - source.plane(p[1], p[2])));
  const rearUvs = source.rear.map(swatch);
  const strapUv = swatch(source.strap);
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

function fitSpear(part, joint, grip, sourceAxis) {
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
      const [cx, cz] = sourceAxis(y);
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
      const [cx, cz] = sourceAxis(sourceY);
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

function mount({ parts, origins, nodeByJoint }, shield, spear) {
  fitShield(parts.get('Shield'), nodeByJoint.get('Hand.L'), origins.get('Hand.L'), shield);
  fitSpear(parts.get('Spear'), nodeByJoint.get('Hand.R'), origins.get('Hand.R'), spear);
}

export function mountGear(context) {
  mount(context, greenShield, spearAxis);
}

export function mountRedGear(context) {
  mount(context, redShield, redSpearAxis);
}

function formationPalette({ POSITION, COLOR_0 }, indices) {
  const defaults = {
    wine: [0.063, 0.015, 0.016],
    cream: [0.52, 0.35, 0.23],
    iron: [0.25, 0.24, 0.21],
    boss: [0.18, 0.17, 0.15],
    wood: [0.079, 0.036, 0.022],
    leather: [0.032, 0.021, 0.013],
  };
  const samples = Object.fromEntries(Object.keys(defaults).map((name) => [name, [0, 0, 0, 0]]));
  for (const index of new Set(indices)) {
    const offset = index * 3;
    const p = sub(POSITION.subarray(offset, offset + 3), shieldCentre);
    const [r, g, b] = COLOR_0.subarray(offset, offset + 3);
    const d = dot(p, shieldNormal);
    const radius = Math.hypot(dot(p, shieldForward), dot(p, shieldUp));
    let name;
    if (radius < 0.12 && d > 0.023) name = 'boss';
    else if (radius > 0.417 && d > -0.006 && r > 0.1 && g > r * 0.66) name = 'iron';
    else if (radius < 0.36 && radius > 0.13 && Math.abs(d) < 0.008) {
      if (r > 0.24 && g > 0.12) name = 'cream';
      else if (r < 0.15 && g < r * 0.42) name = 'wine';
    } else if (d < -0.021 && d > -0.028 && radius < 0.4) name = 'wood';
    else if (d < -0.03 && radius < 0.4) name = 'leather';
    if (!name) continue;
    const sample = samples[name];
    sample[0] += r;
    sample[1] += g;
    sample[2] += b;
    sample[3]++;
  }
  return Object.fromEntries(
    Object.entries(samples).map(([name, [r, g, b, count]]) => [
      name,
      count ? [r / count, g / count, b / count] : defaults[name],
    ]),
  );
}

function clipBoard(polygon, y, side) {
  const output = [];
  for (const [i, a] of polygon.entries()) {
    const b = polygon[(i + 1) % polygon.length];
    const da = (a[1] - y) * side;
    const db = (b[1] - y) * side;
    if (da >= 0) output.push(a);
    if (da * db < 0) output.push(mix(a, b, da / (da - db)));
  }
  return output;
}

export function redFormationShield(attributes, indices) {
  const palette = formationPalette(attributes, indices);
  const position = [];
  const normal = [];
  const color = [];
  const triangles = [];
  const rear = scale(shieldNormal, -1);
  const first = indices[0] * 4;
  const joint = attributes.JOINTS_0.subarray(first, first + 4);
  const weights = attributes.WEIGHTS_0.subarray(first, first + 4);
  function vertex(u, v, d, direction, tint) {
    const index = position.length / 3;
    position.push(...placeShield(u, v, d));
    normal.push(...direction);
    color.push(...tint);
    return index;
  }
  function triangle(a, b, c) {
    const get = (index, array) => array.slice(3 * index, 3 * index + 3);
    const A = get(a, position);
    const face = cross(sub(get(b, position), A), sub(get(c, position), A));
    if (Math.hypot(...face) < 1e-10) return;
    if (dot(face, get(a, normal)) < 0) [b, c] = [c, b];
    triangles.push(a, b, c);
  }
  function quad(a, b, c, d) {
    triangle(a, b, c);
    triangle(a, c, d);
  }
  function plate(points, direction, tint) {
    const vertices = points.map(([u, v, d]) => vertex(u, v, d, direction, tint));
    for (let i = 2; i < vertices.length; i++) triangle(vertices[0], vertices[i - 1], vertices[i]);
  }
  const angles = (count) => Array.from({ length: count }, (_, i) => (2 * Math.PI * i) / count);
  function ringProfile(circle, profile, u = 0, v = 0) {
    const rings = profile.map(([r, d, normalOut, normalAlong, tint]) =>
      circle.map((angle) => {
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        const outward = add(scale(shieldForward, x), scale(shieldUp, y));
        const direction = unit(add(scale(outward, normalOut), scale(shieldNormal, normalAlong)));
        return vertex(u + x * r, v + y * r, d, direction, tint);
      }),
    );
    for (let row = 1; row < rings.length; row++) {
      const a = rings[row - 1];
      const b = rings[row];
      for (let i = 0; i < circle.length; i++) {
        const j = (i + 1) % circle.length;
        quad(a[i], a[j], b[j], b[i]);
      }
    }
    return rings.at(-1);
  }
  function cap(ring, centre) {
    for (let i = 0; i < ring.length; i++) triangle(centre, ring[i], ring[(i + 1) % ring.length]);
  }

  const rimCircle = angles(48);
  const frontRadius = 0.432;
  const frontDepth = -0.004;
  const backRadius = 0.441;
  const backDepth = -0.026;
  const face = rimCircle.map((a) =>
    vertex(
      frontRadius * Math.cos(a),
      frontRadius * Math.sin(a),
      frontDepth,
      shieldNormal,
      palette.wine,
    ),
  );
  cap(face, vertex(0, 0, frontDepth, shieldNormal, palette.wine));
  ringProfile(rimCircle, [
    [frontRadius, frontDepth, -0.25, 1, scale(palette.iron, 0.78)],
    [0.445, 0.003, 0.45, 1, palette.iron],
    [0.45, -0.004, 1, 0.25, scale(palette.iron, 0.8)],
    [0.45, -0.019, 1, -0.4, scale(palette.iron, 0.58)],
    [backRadius, backDepth, 0.55, -1, scale(palette.iron, 0.63)],
  ]);

  // Each band ends exactly at a color boundary of the stepped cross.
  const inner = [0.033, 0.115, 0.279];
  const outer = [0.09, 0.171, 0.33];
  const steps = [...inner, ...outer, ...inner.map((v) => -v), ...outer.map((v) => -v)].sort(
    (a, b) => a - b,
  );
  const halfWidth = ([neck, step, end], height) =>
    height < neck ? end : height < step ? step : height < end ? neck : 0;
  for (let row = 1; row < steps.length; row++) {
    const low = steps[row - 1];
    const high = steps[row];
    const mid = Math.abs((low + high) / 2);
    const from = halfWidth(inner, mid);
    const to = halfWidth(outer, mid);
    const rects =
      from > 0
        ? [
            [-to, -from],
            [from, to],
          ]
        : [[-to, to]];
    const d = frontDepth + 0.001;
    for (const [left, right] of rects) {
      plate(
        [
          [left, low, d],
          [right, low, d],
          [right, high, d],
          [left, high, d],
        ],
        shieldNormal,
        palette.cream,
      );
    }
  }

  const boss = ringProfile(angles(16), [
    [0.113, 0.001, 0.45, 1, scale(palette.boss, 0.59)],
    [0.111, 0.015, 1, 0.45, scale(palette.boss, 0.83)],
    [0.096, 0.036, 0.67, 1, palette.boss],
    [0.064, 0.052, 0.37, 1, scale(palette.boss, 1.12)],
  ]);
  cap(boss, vertex(0, 0, 0.061, shieldNormal, scale(palette.boss, 1.18)));
  for (const a of angles(12)) {
    const u = 0.438 * Math.cos(a);
    const v = 0.438 * Math.sin(a);
    const rivets = angles(8).map((b) =>
      vertex(u + 0.009 * Math.cos(b), v + 0.009 * Math.sin(b), 0.004, shieldNormal, palette.iron),
    );
    cap(rivets, vertex(u, v, 0.009, shieldNormal, scale(palette.iron, 1.38)));
  }

  const disk = rimCircle.map((a) => [backRadius * Math.cos(a), backRadius * Math.sin(a)]);
  const boards = [0.95, 1.06, 0.92, 1.02, 0.94, 1.08];
  for (const [i, shade] of boards.entries()) {
    const lo = backRadius * ((2 * i) / boards.length - 1);
    const hi = backRadius * ((2 * (i + 1)) / boards.length - 1);
    const board = clipBoard(clipBoard(disk, lo, 1), hi, -1);
    plate(
      board.map(([u, v]) => [u, v, backDepth]),
      rear,
      scale(palette.wood, shade),
    );
  }
  for (const u of [-0.17, 0.14]) {
    plate(
      [
        [u - 0.026, -0.387, -0.033],
        [u + 0.026, -0.387, -0.033],
        [u + 0.026, 0.387, -0.033],
        [u - 0.026, 0.387, -0.033],
      ],
      rear,
      palette.leather,
    );
  }
  plate(
    [
      [0.18, -0.13, -0.029],
      [0.18, -0.085, -0.029],
      [0.205, -0.152, -0.152],
      [0.205, -0.17, -0.152],
    ],
    rear,
    palette.leather,
  );

  const vertexCount = position.length / 3;
  const joints = new Uint16Array(vertexCount * 4);
  const influences = new Float32Array(vertexCount * 4);
  for (let i = 0; i < vertexCount; i++) {
    joints.set(joint, i * 4);
    influences.set(weights, i * 4);
  }
  return {
    attributes: {
      POSITION: Float32Array.from(position),
      NORMAL: Float32Array.from(normal),
      COLOR_0: Float32Array.from(color),
      JOINTS_0: joints,
      WEIGHTS_0: influences,
    },
    indices: Uint32Array.from(triangles),
  };
}
