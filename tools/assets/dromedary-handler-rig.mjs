import { smooth } from './import-sculpt.mjs';
import { handlerRig } from './axe-handler-rig.mjs';
const ramp = (x, a, b) => smooth((x - a) / (b - a));

export function dromedaryHandlerRig({
  offset,
  pitch,
  yaw,
  leadArm,
  wristDepth,
  elbowDepth,
  ...options
}) {
  const rig = handlerRig({ ...options, pitch: 0, depth: 0, shift: 0 });
  // Level the oblique pair in the handler's frame. Only the warrior is
  // retained. The animal, harness, flasks and working lead move separately.
  function prepare(source) {
    const { pos, normal, tangent } = source;
    const c = Math.cos(pitch),
      s = Math.sin(pitch),
      a = Math.cos(yaw),
      b = Math.sin(yaw);
    function rotate(x, y, z) {
      const depth = b * x + a * z;
      return [a * x - b * z, c * y - s * depth, s * y + c * depth];
    }
    for (let i = 0, j = 0; i < pos.length; i += 3, j += 4) {
      pos.set(
        rotate(
          2 * (pos[i] + offset[0]),
          2 * (pos[i + 1] + offset[1]),
          2 * (pos[i + 2] + offset[2]),
        ),
        i,
      );
      normal.set(rotate(normal[i], normal[i + 1], normal[i + 2]), i);
      tangent.set(rotate(tangent[j], tangent[j + 1], tangent[j + 2]), j);
    }
    return rig.prepare(source);
  }
  function skinWeights([x, y, z], region) {
    if (x > 105 && y > 5 && y < 215) {
      // The left elbow is already bent at a right angle. Blend along the
      // bracer towards the raised hand, rather than down towards the belt.
      const arm = leadArm(x, y, z);
      const wrist = ramp(z, ...wristDepth),
        elbow = ramp(z, ...elbowDepth);
      const chest = ramp(y, -46, 118);
      return {
        Spine: (1 - arm) * (1 - chest),
        Chest: (1 - arm) * chest,
        'UpperArm.L': arm * (1 - elbow),
        'LowerArm.L': arm * elbow * (1 - wrist),
        'Hand.L': arm * elbow * wrist,
      };
    }
    if (x < -126 && y < -20 && region.arm) {
      const hand = ramp(y, -14, -47);
      return { 'Hand.R': hand, 'LowerArm.R': 1 - hand };
    }
    return region.weights;
  }
  function fitClip(clip) {
    rig.fitClip(clip);
    if (['Idle', 'March'].includes(clip.name))
      for (const key of ['UpperArm.L', 'LowerArm.L', 'Hand.L']) delete clip.tracks[key];
  }

  return { ...rig, prepare, skinWeights, fitClip };
}
