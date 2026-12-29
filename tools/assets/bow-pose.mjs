// Author the bow clip in metres. Hands are targets in the warrior's facing
// frame and elbow poles select the bend plane of the two-link arm.
export function bowTracks(bind, brace, fitted = {}) {
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const scale = (a, k) => a.map((v) => v * k);
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const unit = (a) => scale(a, 1 / Math.hypot(...a));
  const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];
  const turn = (axis, angle) => [...scale(axis, Math.sin(angle / 2)), Math.cos(angle / 2)];
  const yaw = (a) => turn([0, 1, 0], a);
  const roll = (a) => turn([0, 0, 1], a);
  const pitch = (a) => turn([1, 0, 0], a);
  const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
  function compose(a, b) {
    const u = a.slice(0, 3),
      v = b.slice(0, 3);
    return [...add(add(scale(u, b[3]), scale(v, a[3])), cross(u, v)), a[3] * b[3] - dot(u, v)];
  }
  const rotate = (q, v) => compose(compose(q, [...v, 0]), inverse(q)).slice(0, 3);
  function swing(from, to) {
    const a = unit(from),
      b = unit(to);
    return unit([...cross(a, b), 1 + dot(a, b)]);
  }

  const tracks = {};
  function key(time, joint, q) {
    const axis = q.slice(0, 3);
    (tracks[joint] ??= []).push([time, axis, 2 * Math.atan2(Math.hypot(...axis), q[3])]);
  }
  function arm(time, side, chest, target, pole, wrist) {
    const upper = 'UpperArm.' + side,
      lower = 'LowerArm.' + side,
      hand = 'Hand.' + side;
    const humerus = sub(bind.get(lower), bind.get(upper));
    const forearm = sub(bind.get(hand), bind.get(lower));
    const pivot = bind.get('Chest');
    const shoulder = add(pivot, rotate(chest, sub(bind.get(upper), pivot)));
    const reach = sub(target, shoulder),
      axis = unit(reach);
    const length = Math.hypot(...reach);
    const along = (length * length + dot(humerus, humerus) - dot(forearm, forearm)) / (2 * length);
    const heightSquared = dot(humerus, humerus) - along * along;
    if (heightSquared < 0) throw new Error('Unreachable ' + side + ' hand at Bow ' + time);
    const bend = Math.sqrt(heightSquared);
    const out = unit(sub(pole, scale(axis, dot(pole, axis))));
    const elbow = add(scale(axis, along), scale(out, bend));
    const upperQ = swing(humerus, rotate(inverse(chest), elbow));
    const worldUpper = compose(chest, upperQ);
    const lowerQ = swing(forearm, rotate(inverse(worldUpper), sub(reach, elbow)));
    key(time, upper, upperQ);
    key(time, lower, lowerQ);
    key(
      time,
      hand,
      fitted.relaxWrist && side === 'R'
        ? pitch(-0.06)
        : compose(inverse(compose(worldUpper, lowerQ)), wrist),
    );
  }

  const carry = {
    twist: 0.14,
    grip: [-0.444, 1.005, 0.289],
    fingers: [0.386, 0.945, 0.095],
    bow: compose(pitch(-0.62), compose(yaw(0.48), roll(0.49))),
    free: compose(yaw(-1.04), roll(-0.21)),
    ...fitted.carry,
  };
  const nock = {
    twist: 0.36,
    grip: [-0.105, 1.265, 0.478],
    fingers: [0.044, 1.313, 0.32],
    free: yaw(-1.22),
  };
  const rise = {
    twist: 0.58,
    grip: [-0.046, 1.44, 0.648],
    fingers: [0.075, 1.49, 0.25],
    free: yaw(-1.51),
  };
  const aim = {
    twist: 0.97,
    grip: [0.073, 1.524, 0.779],
    fingers: [0.116, 1.59, 0.178],
    free: compose(yaw(-1.72), roll(0.22)),
    ...fitted.aim,
  };
  const release = {
    ...aim,
    twist: 1.0,
    fingers: [0.17, 1.603, 0.058],
    bow: compose(yaw(1.5), pitch(0.07)),
  };
  const lower = {
    twist: 0.52,
    grip: [-0.24, 1.281, 0.579],
    fingers: [0.371, 1.279, 0.168],
    bow: compose(pitch(-0.25), compose(yaw(1.06), roll(0.28))),
    free: compose(yaw(-1.1), roll(-0.1)),
  };

  for (const [time, pose] of [
    [0, carry],
    [0.09, carry],
    [0.215, nock],
    [0.31, rise],
    [0.45, aim],
    [0.72, aim],
    [0.753, release],
    [0.802, release],
    [0.91, lower],
    [1, carry],
  ]) {
    const { twist, grip, fingers, free } = pose;
    const chest = yaw(twist);
    const line = sub(fingers, grip);
    const bow = pose.bow ?? compose(yaw(Math.atan2(-line[2], line[0])), pitch(0.08));
    key(time, 'Spine', yaw(twist * 0.52));
    key(time, 'Chest', yaw(twist * 0.48));
    key(time, 'Head', compose(yaw(-twist + 0.07), pitch(-0.035)));
    arm(time, 'L', chest, grip, pose === carry ? [-0.16, -0.43, -0.97] : [-1, -0.65, -0.8], bow);
    arm(
      time,
      'R',
      chest,
      fingers,
      pose === carry ? [0.32, -0.05, -1] : [1, twist * 1.08 - 0.87, -0.95],
      free,
    );
    // String centre is local to the grip. It snaps back before the arms lower.
    const draw = pose.bow ? brace : Math.hypot(line[0], line[2]);
    (tracks.BowNock ??= []).push([time, [draw, pose.bow ? 0 : 0.079, 0]]);
  }
  return tracks;
}
