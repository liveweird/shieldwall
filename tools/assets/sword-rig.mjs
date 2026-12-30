import kit from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import { smoothCloth } from './import-sculpt.mjs';

// Keep the fist fixed and fit the pommel, guard and blade along the fuller.
export function swordRig({
  axis,
  along,
  scale,
  shieldCenter,
  gripStart,
  gripEnd,
  partAt,
  weightsAt,
  seed,
  accept,
  clothPasses = 18,
  cutFace,
  prepare,
}) {
  function fitEquipment(name, p, xyz, lo, hi) {
    if (name === 'Sword') {
      const d = along(xyz);
      // Preserve both cuts beside the fist. Scale the steel beyond the crossguard.
      const delta =
        d < gripStart
          ? (gripStart - d) * (1 - 0.04 / ((gripStart - lo) * scale))
          : Math.max(0, d - gripEnd) *
            ((kit.sword.lengthMeters - 0.04 - (gripEnd - gripStart) * scale) /
              ((hi - gripEnd) * scale) -
              1);
      for (let k = 0; k < 3; k++) p[k] += (k === 0 ? -1 : 1) * axis[k] * scale * delta;
    } else {
      const center = shieldCenter;
      const factor = kit.roundShield.diameterMeters / (scale * (hi - lo));
      for (let k = 0; k < 3; k++) p[k] = center[k] + (p[k] - center[k]) * factor;
    }
  }

  // Flood along the welded surface below the cuff to distinguish the hand
  // and pommel from the adjacent folds of wool, including across UV islands.
  function segment(indices, point) {
    const nodes = new Map(),
      vertices = new Map();
    for (const i of indices) {
      if (vertices.has(i)) continue;
      const xyz = point(i),
        key = xyz.join();
      if (!nodes.has(key)) nodes.set(key, { xyz, neighbors: new Set() });
      vertices.set(i, nodes.get(key));
    }
    for (let i = 0; i < indices.length; i += 3) {
      const a = vertices.get(indices[i]),
        b = vertices.get(indices[i + 1]),
        c = vertices.get(indices[i + 2]);
      const part = partAt(a.xyz.map((v, k) => (v + b.xyz[k] + c.xyz[k]) / 3));
      if (!part) {
        cutFace?.(a, b, c);
        continue;
      }
      for (const [first, second] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        first.neighbors.add(second);
        second.neighbors.add(first);
        if (part !== 'Body') first.part = part;
      }
    }
    const queue = [...nodes.values()].filter(({ xyz }) => seed(...xyz));
    while (queue.length) {
      const node = queue.pop();
      if (node.grip || !accept(...node.xyz)) continue;
      node.grip = true;
      queue.push(...node.neighbors);
    }
    for (const node of nodes.values()) {
      node.weights = node.part
        ? { [node.part === 'Sword' ? 'Hand.R' : 'Hand.L']: 1 }
        : weightsAt(node.xyz, node.grip);
    }
    // The cloak is welded to both calves and one shoulder. Diffuse the
    // influences across the cloth while preserving boot soles and rigid cuts.
    const cloth = [...nodes.values()].filter(
      ({ xyz: [, y], part, grip }) => !part && (!grip || y > -25) && y > -382 && y < 359,
    );

    prepare?.(nodes, cloth);
    smoothCloth(cloth, clothPasses);
    return vertices;
  }
  return { fitEquipment, segment };
}
export function fitSwordClip({ name, tracks }, neckAxis, turn) {
  const pitch = [1, 0, 0],
    yaw = [0, 1, 0],
    hold = (a, b) => [
      [0, a, b],
      [1, a, b],
    ];
  tracks.Neck = hold(neckAxis, turn);
  if (name === 'Fall' || name === 'Bow') return;
  for (const key of Object.keys(tracks))
    if (
      key.includes('Arm.') ||
      key.startsWith('Hand.') ||
      (name === 'Idle' && (key.includes('Leg.') || key.startsWith('Foot.')))
    )
      delete tracks[key];
  const guard = name.startsWith('Guard') || name === 'Block';
  if (name === 'Guard') {
    for (const [side, sign] of [
      ['.L', 1],
      ['.R', -1],
    ]) {
      tracks['UpperLeg' + side] = hold([-0.34, 0, -0.2 * sign], 0.395);
      tracks['LowerLeg' + side] = hold(pitch, 0.4);
      tracks['Foot' + side] = hold([-0.06, 0, 0.2 * sign], 0.209);
    }
  }
  if (name === 'GuardMarch')
    for (const key of ['UpperLeg.L', 'UpperLeg.R', 'Foot.L', 'Foot.R'])
      tracks[key] = tracks[key].map(([time, a]) => [time, pitch, a[0]]);
  const lift = guard ? -0.28 : -0.07,
    elbow = guard ? -0.55 : -0.09;
  tracks['UpperArm.L'] = hold(pitch, guard ? -0.18 : -0.045);
  tracks['LowerArm.L'] = hold(pitch, guard ? -0.21 : -0.05);
  tracks['Hand.L'] = hold([0.85, 1, 0], guard ? 0.52 : 0.08);
  if (name === 'Block')
    tracks['UpperArm.L'] = [
      [0, pitch, -0.18],
      [0.27, pitch, -0.43],
      [1, pitch, -0.18],
    ];
  tracks['UpperArm.R'] = hold(pitch, lift);
  tracks['LowerArm.R'] = hold(pitch, elbow);
  tracks['Hand.R'] = hold(yaw, guard ? 0.5 : 0.03);
  if (name === 'March' || name === 'GuardMarch')
    tracks['UpperArm.R'] = [
      [0, pitch, lift + 0.16],
      [0.5, pitch, lift - 0.16],
      [1, pitch, lift + 0.16],
    ];
  if (name.includes('Melee') || name.includes('Thrust')) {
    const swing = (start, windup, strike) => [
      [0, pitch, start],
      [0.32, pitch, windup],
      [0.65, pitch, strike],
      [1, pitch, start],
    ];
    tracks['UpperArm.R'] = swing(lift, -0.87, -1.23);
    tracks['LowerArm.R'] = swing(elbow, -1.24, -0.19);
    tracks['Hand.R'] = [
      [0, yaw, guard ? 0.5 : 0.03],
      [0.32, yaw, 0.69],
      [0.65, [0.91, 0.73, -0.35], 1.22],
      [1, yaw, guard ? 0.5 : 0.03],
    ];
  }
}
