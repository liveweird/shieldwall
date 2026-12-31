import { smooth, smoothCloth } from './import-sculpt.mjs';
import { axeRig, fitAxeClip } from './axe-rig.mjs';
import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };

const ramp = (x, a, b) => smooth((x - a) / (b - a));

// Fit each handler to the same animated warrior and independent animal.
// Coordinates use thousandths of the source unit after levelling.
export function handlerRig({
  faction,
  pitch,
  shift,
  depth = 0.05,
  scale,
  cutLead,
  armRegion,
  neck,
  measure,
  axis,
  shapeStock,
  leadSample = [193, -81, 35],
  bracerSample,
  sleeveSeed = (side) => (side === '.R' ? [-165, -30, 92] : [165, -32, 25]),
  elbowHeight = 12,
  sleeveDepth = (_x, _y, z) => ramp(z, -68, -28),
  tunicSample = () => [133, -76, 39],
}) {
  const c = Math.cos(pitch),
    s = Math.sin(pitch);
  const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
  // Cut the baked strap and keep only the component containing the head.
  function prepare({ pos, faces }) {
    const points = [];
    const parent = new Int32Array(pos.length / 3);
    const weld = new Map();
    for (let i = 0; i < parent.length; i++) {
      pos[i * 3] += shift;
      pos[i * 3 + 1] -= depth * s;
      pos[i * 3 + 2] -= depth * c;
      const p = leveled(...pos.subarray(i * 3, i * 3 + 3).map((v) => v * 1000));
      points.push(p);
      const key = p.join(',');
      if (!weld.has(key)) weld.set(key, i);
      parent[i] = weld.get(key);
    }
    function root(i) {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    }
    const selected = [];
    const outside = points.map(cutLead);
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i],
        b = faces[i + 1],
        d = faces[i + 2];
      if (outside[a] || outside[b] || outside[d]) continue;
      const r = root(a);
      parent[root(b)] = r;
      parent[root(d)] = r;
      selected.push(a, b, d);
    }
    const top = points.findIndex(([, y], i) => !outside[i] && y > 400);
    const handler = root(top);
    return Uint32Array.from(selected.filter((i) => root(i) === handler));
  }

  const shield = axeRig({ faction });
  const turn = faction === 'hill' ? 0.48 : 1.1;
  function makeShield(origin) {
    const result = shield.makeShield(origin);
    for (const values of [result.positions, result.normals]) {
      for (let i = 0; i < values.length; i += 3) {
        const x = values[i] - (values === result.positions ? origin[0] : 0);
        const z = values[i + 2] - (values === result.positions ? origin[2] : 0);
        values[i] += x * (Math.cos(turn) - 1) + z * Math.sin(turn);
        values[i + 2] += z * (Math.cos(turn) - 1) - x * Math.sin(turn);
      }
    }
    return result;
  }
  // Follow the continuous skin and wrappings down from each elbow. Position
  // alone cannot distinguish the palm from the adjacent tunic or cloak.
  function segment(indices, point) {
    const welded = new Map(),
      vertices = new Map();
    function vertex(i) {
      if (vertices.has(i)) return vertices.get(i);
      const p = point(i),
        key = p.join();
      if (!welded.has(key)) welded.set(key, { p, neighbors: new Set() });
      const v = welded.get(key);
      vertices.set(i, v);
      return v;
    }
    for (let i = 0; i < indices.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = vertex(indices[i + k]),
          b = vertex(indices[i + ((k + 1) % 3)]);
        a.neighbors.add(b);
        b.neighbors.add(a);
      }
    for (const side of ['.R', '.L']) {
      const sleeve = sleeveSeed(side);
      const queue = [...welded.values()].filter(
        ({ p }) => Math.hypot(...p.map((v, k) => v - sleeve[k])) < 23,
      );
      while (queue.length) {
        const node = queue.pop(),
          [x, y, z] = node.p;
        if (node.arm || y > elbowHeight || !armRegion(side, x, y, z)) continue;
        node.arm = side;
        queue.push(...node.neighbors);
      }
    }
    const cloth = [];
    for (const node of welded.values()) {
      const [, y] = node.p;
      node.weights = skinWeights(node.p, node);
      if (y < -136 && !node.arm)
        for (const neighbor of node.neighbors) if (neighbor.arm) node.neighbors.delete(neighbor);
      if ((y > -43 && y < 210) || (!node.arm && y < -137 && y > -295)) cloth.push(node);
    }
    smoothCloth(cloth, 34);
    return vertices;
  }
  // Sever the small fused bridges between fingers and cloth. Each side
  // of the cut must follow its own bone, even at full extension.
  function finish({ parts, nodeByJoint }) {
    const body = parts.get('Body');
    const hands = new Set(['Hand.R', 'Hand.L'].map((name) => nodeByJoint.get(name)));
    const grip = body.points.map(([, y], i) => y < -60 && hands.has(body.joints[i * 4]));
    // Round off the remaining stubs of the baked strap under the fingers.
    body.points.forEach(([x, y, z], i) => {
      if (!grip[i] || x < 0) return;
      const tip = [x - 176, y + 90, z - 11];
      const radius = Math.hypot(tip[0] / 37, tip[1] / 34, tip[2] / 36);
      if (radius > 1)
        for (let k = 0; k < 3; k++) body.positions[i * 3 + k] -= scale * tip[k] * (1 - 1 / radius);
    });
    const kept = [];
    for (let i = 0; i < body.indices.length; i += 3) {
      const face = body.indices.slice(i, i + 3);
      if (face.every((j) => body.points[j][1] < -60) && face.some((j) => grip[j] !== grip[face[0]]))
        continue;
      kept.push(...face);
    }
    body.indices = kept;
    for (const part of parts.values()) patch(part, nodeByJoint);
  }
  // Close the reverse sides of the hands, haft and tunic. Match edges by
  // position across UV islands and sample an unbroken area of each material.
  function patch(part, nodeByJoint) {
    const border = new Map(),
      vertices = new Map();
    const vertex = (i) => {
      const key = part.points[i].join();
      if (!vertices.has(key)) vertices.set(key, i);
      return vertices.get(key);
    };
    for (let i = 0; i < part.indices.length; i++) {
      const a = vertex(part.indices[i]),
        b = vertex(part.indices[i % 3 === 2 ? i - 2 : i + 1]);
      const key = Math.min(a, b) + ':' + Math.max(a, b);
      if (!border.delete(key)) border.set(key, [a, b]);
    }
    while (border.size) {
      const rim = new Set(border.values().next().value),
        edges = [];
      let n;
      do {
        n = rim.size;
        for (const [key, [a, b]] of border) {
          if (!rim.has(a) && !rim.has(b)) continue;
          edges.push([a, b]);
          rim.add(a);
          rim.add(b);
          border.delete(key);
        }
      } while (rim.size > n);
      const mean = (values, k) => [...rim].reduce((v, i) => v + values[i * 3 + k] / rim.size, 0);
      const center = [0, 1, 2].map((k) => mean(part.positions, k));
      const [x, , z] = center.map((v) => v / scale);
      const first = rim.values().next().value;
      const hand = ['Hand.R', 'Hand.L'].some(
        (name) => nodeByJoint.get(name) === part.joints[4 * first],
      );
      const wood = hand && (x < -180 || (x > -120 && x < 0));
      const sample = hand
        ? wood
          ? x < -180
            ? [-213, -60, 28]
            : [-97, -148, 133]
          : x > 0
            ? leadSample
            : [-176, -87, 102]
        : x < 0
          ? [-100, -99, 77]
          : z < -54
            ? [124, -96, -113]
            : bracerSample && center[1] / scale > 419
              ? bracerSample
              : tunicSample(center[1] / scale);
      const dist = (i) => Math.hypot(...part.points[i].map((v, k) => v - sample[k]));
      let best = 0;
      for (let i = 1; i < part.points.length; i++) if (dist(i) < dist(best)) best = i;
      const uv = part.uvs.slice(2 * best, 2 * best + 2);
      const normal = hand
        ? wood
          ? [0, 0, -1]
          : x < 0
            ? [1, 0, 0]
            : Math.abs(z) > 18
              ? [0, 0, Math.sign(z)]
              : [-1, 0, 0]
        : x < 0
          ? [0, 0, 1]
          : [1, 0, 0];
      function add(i, p) {
        const idx = part.positions.length / 3;
        part.positions.push(...p);
        part.uvs.push(...uv);
        part.normals.push(...normal);
        part.tangents.push(0, 1, 0, 1);
        for (const key of ['weights', 'joints'])
          part[key].push(...part[key].slice(4 * i, 4 * i + 4));
        return idx;
      }
      const hub = add(first, center),
        copies = new Map();
      for (const i of rim) copies.set(i, add(i, part.positions.slice(i * 3, i * 3 + 3)));
      for (const [a, b] of edges) part.indices.push(copies.get(b), copies.get(a), hub);
    }
  }
  function fitEquipment(name, p, xyz, lo, hi) {
    // Extend the wooden stock on both sides of the fingers without stretching
    // the iron edge. The strand of wood in the fist remains on the body.
    const d = measure(xyz);
    shapeStock?.(p, xyz, d);
    const length = kit.axe.lengthMeters - (hi - lo) * scale;
    const offset = d < 0 ? -0.36 * ramp(-d, 53, 78) : 0.64 * ramp(d, 52, 94);
    for (let k = 0; k < 3; k++) p[k] += axis[k] * length * offset;
  }
  function skinWeights(xyz, region) {
    const [x, y, z] = xyz;
    const side = x < 0 ? '.R' : '.L';
    if (y > 211) {
      const head = ramp(y, 226, 314) * ramp(Math.abs(x), 127, 76);
      return { Head: head, Chest: 1 - head };
    }
    if (y < -136 && !region.arm) {
      const leg = ramp(y, -131, -210) * Math.max(ramp(z, -84, -50), ramp(y, -248, -276));
      const knee = ramp(y, -202, -264),
        ankle = ramp(y, -318, -371);
      return {
        Hips: 1 - leg,
        ['UpperLeg' + side]: leg * (1 - knee),
        ['LowerLeg' + side]: leg * knee * (1 - ankle),
        ['Foot' + side]: leg * ankle,
      };
    }
    const chest = ramp(y, -46, 118);
    const blend = ramp(y, -2, elbowHeight + 1);
    const arm =
      (region.arm ? 1 - blend : 0) +
      blend * ramp(Math.abs(x), 102, 144) * ramp(y, 218, 87) * sleeveDepth(x, y, z);
    const wrist = ramp(y, -22, -73),
      elbow = ramp(y, 90, 10);
    return {
      [y < -30 ? 'Hips' : 'Spine']: (1 - arm) * (1 - chest),
      Chest: (1 - arm) * chest,
      ['UpperArm' + side]: arm * (1 - elbow),
      ['LowerArm' + side]: arm * elbow * (1 - wrist),
      ['Hand' + side]: arm * wrist,
    };
  }
  function fitClip(clip) {
    fitAxeClip(clip);
    const { name, tracks } = clip;
    const hold = (axis, angle) => [
      [0, axis, angle],
      [1, axis, angle],
    ];
    const pitch = [1, 0, 0];
    tracks.Neck = hold(...neck);
    if (name === 'Fall' || name === 'Bow') return;
    if (name === 'Guard') {
      for (const key of ['UpperLeg.L', 'UpperLeg.R', 'Foot.L', 'Foot.R'])
        tracks[key] = tracks[key].map(([time, [x, y, z], angle]) => [time, [x, y, -z], angle]);
    }
    tracks['Hand.R'] = tracks['Hand.R'].map(([time, [x, y, z], angle]) => [
      time,
      [x, -y, -z],
      angle,
    ]);
    if (
      name.startsWith('Guard') ||
      name === 'Block' ||
      name.includes('Melee') ||
      name.includes('Thrust')
    )
      return;
    tracks['UpperArm.L'] = hold([1, 0, 0.12], -0.14);
    tracks['LowerArm.L'] = hold(pitch, -0.26);
    tracks['Hand.L'] = hold(pitch, 0.12);
    tracks['Hand.R'] = hold([0, 1, 0], -0.17);
  }

  return {
    faction,
    role: 'axe-handler',
    mirrorX: false,
    equipment: { Axe: 'Hand.R' },
    leveled,
    prepare,
    measure,
    fitEquipment,
    skinWeights: (_, region) => region.weights,
    fitClip,
    makeShield,
    segment,
    joinEquipment: false,
    hairMask,
    finish,
  };
}
function hairMask(body, albedo, info) {
  const strands = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (y < 239 || Math.abs(x) > 110 || (y < 305 && z < 83)) continue;
    const k =
      3 *
      (Math.floor(body.uvs[2 * i] * info.width) +
        info.width * Math.floor(body.uvs[2 * i + 1] * info.height));
    if (albedo[k] < 139 && albedo[k + 1] < albedo[k] * 0.89) strands.push(i);
  }
  return strands;
}
