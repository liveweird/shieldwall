import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import { makeFittedShield } from './generate-warriors.mjs';

// Both sculpts have a closed fist around a diagonal haft and an empty offhand.
export function axeRig({ axis, pivots, scale, measure, partAt, faction }) {
  function fitEquipment(name, p, xyz, lo, hi) {
    // Preserve both cuts and the grip. Correct the length along the shaft only.
    const d = measure(xyz);
    const delta =
      Math.sign(d) *
      Math.max(0, Math.abs(d) - 60) *
      ((kit.axe.lengthMeters / scale - 120) / (hi - lo - 120) - 1) *
      scale;
    p[0] -= axis[0] * delta;
    p[1] += axis[1] * delta;
    p[2] += axis[2] * delta;
  }
  function makeShield(origin) {
    const shield = makeFittedShield(faction);
    const a = faction === 'hill' ? -0.24 : -0.55;
    for (const values of [shield.positions, shield.normals]) {
      for (let i = 0; i < values.length; i += 3) {
        const x = values[i],
          z = values[i + 2];
        values[i] = Math.cos(a) * x + Math.sin(a) * z;
        values[i + 2] = -Math.sin(a) * x + Math.cos(a) * z;
        if (values === shield.positions) for (let k = 0; k < 3; k++) values[i + k] += origin[k];
      }
    }
    return shield;
  }

  // Separate the hanging arms from the nearby belt and tunic by connectivity
  // below the sleeves. Weld matching positions across UV islands for this pass.
  function segment(indices, point) {
    const nodes = new Map(),
      vertices = new Map();
    function vertex(i) {
      if (vertices.has(i)) return vertices.get(i);
      const xyz = point(i),
        key = xyz.join(',');
      if (!nodes.has(key)) nodes.set(key, { xyz, neighbors: new Set() });
      vertices.set(i, nodes.get(key));
      return vertices.get(i);
    }
    for (let i = 0; i < indices.length; i += 3) {
      const [first, second, third] = [
        vertex(indices[i]),
        vertex(indices[i + 1]),
        vertex(indices[i + 2]),
      ];
      if (partAt(first.xyz.map((v, k) => (v + second.xyz[k] + third.xyz[k]) / 3)) !== 'Body')
        continue;
      for (let k = 0; k < 3; k++) {
        const a = vertex(indices[i + k]),
          b = vertex(indices[i + ((k + 1) % 3)]);
        a.neighbors.add(b);
        b.neighbors.add(a);
      }
    }
    for (const side of ['.R', '.L']) {
      const grip = pivots['Hand' + side];
      const queue = [...nodes.values()].filter(
        ({ xyz }) => Math.hypot(...xyz.map((v, k) => v - grip[k])) < 51,
      );
      while (queue.length) {
        const node = queue.pop();
        if (node.region || node.xyz[1] > 80) continue;
        if (node.xyz[1] < -148 || Math.abs(node.xyz[0]) < 110)
          throw Error('Arm cut crosses the tunic');
        node.region = side;
        queue.push(...node.neighbors);
      }
    }
    return vertices;
  }
  return { fitEquipment, makeShield, segment };
}

// The source stands at ease, with a much wider stance than the roster rig.
export function fitAxeClip({ name, tracks }) {
  const pitch = [1, 0, 0],
    yaw = [0, 1, 0];
  const hold = (axis, angle) => [
    [0, axis, angle],
    [1, axis, angle],
  ];
  tracks.Neck = hold([-0.34, 1, 0.15], 0.626);
  if (name === 'Fall' || name === 'Bow') return;
  const guard = name.startsWith('Guard') || name === 'Block';
  for (const key of Object.keys(tracks)) {
    if (
      key.includes('Arm.') ||
      key.startsWith('Hand.') ||
      (name === 'Idle' && (key.includes('Leg.') || key.startsWith('Foot.')))
    )
      delete tracks[key];
  }
  if (name === 'Guard') {
    tracks['UpperLeg.L'] = hold([-0.34, 0, -0.2], 0.395);
    tracks['LowerLeg.L'] = hold(pitch, 0.4);
    tracks['Foot.L'] = hold([-0.06, 0, 0.2], 0.209);
    tracks['UpperLeg.R'] = hold([0.13, 0, 0.178], 0.2204);
    tracks['LowerLeg.R'] = hold(pitch, 0.16);
    tracks['Foot.R'] = hold([-0.29, 0, -0.178], 0.34);
  }
  if (name === 'GuardMarch') {
    for (const key of ['UpperLeg.L', 'UpperLeg.R', 'Foot.L', 'Foot.R'])
      tracks[key] = tracks[key].map(([time, axis]) => [time, pitch, axis[0]]);
  }
  const brace = guard ? -0.48 : -0.19,
    bend = guard ? -0.98 : -0.82;
  tracks['UpperArm.L'] = hold(pitch, brace);
  tracks['LowerArm.L'] = hold(pitch, bend);
  tracks['Hand.L'] = hold(pitch, -brace - bend - 0.06);
  if (name === 'Block')
    tracks['UpperArm.L'] = [
      [0, pitch, brace],
      [0.27, pitch, -0.85],
      [1, pitch, brace],
    ];
  const lift = guard ? -0.28 : -0.07,
    elbow = guard ? -0.57 : -0.1;
  tracks['UpperArm.R'] = hold(pitch, lift);
  tracks['LowerArm.R'] = hold(pitch, elbow);
  tracks['Hand.R'] = hold(yaw, guard ? 0.54 : 0.17);
  if (name === 'March' || name === 'GuardMarch')
    tracks['UpperArm.R'] = [
      [0, pitch, lift + 0.17],
      [0.5, pitch, lift - 0.17],
      [1, pitch, lift + 0.17],
    ];
  if (name.includes('Melee') || name.includes('Thrust')) {
    const swing = (start, windup, strike) => [
      [0, pitch, start],
      [0.32, pitch, windup],
      [0.65, pitch, strike],
      [1, pitch, start],
    ];
    tracks['UpperArm.R'] = swing(lift, -0.93, -1.23);
    tracks['LowerArm.R'] = swing(elbow, -1.24, -0.19);
    tracks['Hand.R'] = [
      [0, yaw, guard ? 0.54 : 0.17],
      [0.32, yaw, 0.69],
      [0.65, [0.91, 0.73, -0.35], 1.22],
      [1, yaw, guard ? 0.54 : 0.17],
    ];
  }
}
