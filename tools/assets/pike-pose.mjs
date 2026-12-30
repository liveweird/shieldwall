// Both spearmen already have bent arms in the ready pose. Retarget the
// rotation tracks that would otherwise pull the spear across the fighter's chest.
export function fitPikeClip({ name, tracks }) {
  // The head in the source looks over his shoulder. Bring his gaze along the line of attack.
  tracks.Neck = [
    [0, [0.1, 1, 0], 0.54],
    [1, [0.1, 1, 0], 0.54],
  ];
  if (name === 'Bow' || name === 'Fall') return;
  const pitch = [1, 0, 0],
    yaw = [0, 1, 0];
  const hold = (axis, angle) => [
    [0, axis, angle],
    [1, axis, angle],
  ];
  const guard = name.startsWith('Guard') || name === 'Block';
  for (const key of Object.keys(tracks)) {
    if (key.includes('Arm.') || key.startsWith('Hand.')) delete tracks[key];
  }
  if (name === 'Idle') {
    for (const key of Object.keys(tracks))
      if (key.includes('Leg.') || key.startsWith('Foot.')) delete tracks[key];
  }
  // The sculpt already has a wide stance. Fit the knee bends to the shared
  // 58 mm guard crouch and keep each boot level over its own contact point.
  if (name === 'Guard') {
    tracks['UpperLeg.L'] = hold([-0.305, 0, -0.139], 0.335);
    tracks['LowerLeg.L'] = hold(pitch, 0.345);
    tracks['Foot.L'] = hold([-0.04, 0, 0.139], 0.145);
    tracks['UpperLeg.R'] = hold([0.04, 0, 0.205], 0.209);
    tracks['LowerLeg.R'] = hold(pitch, 0.245);
    tracks['Foot.R'] = hold([-0.285, 0, -0.205], 0.351);
  }
  if (name === 'GuardMarch') {
    for (const key of ['UpperLeg.L', 'UpperLeg.R', 'Foot.L', 'Foot.R'])
      tracks[key] = tracks[key].map(([time, axis]) => [time, pitch, axis[0]]);
  }
  if (guard) {
    tracks['UpperArm.L'] = hold(pitch, -0.21);
    tracks['LowerArm.L'] = hold(pitch, -0.16);
    tracks['Hand.L'] = hold([0.32, 1, 0], 0.54);
    tracks['UpperArm.R'] = hold(yaw, -0.08);
    tracks['Hand.R'] = hold(pitch, 0.17);
  }
  if (name === 'March' || name === 'GuardMarch') {
    tracks['UpperArm.R'] = [
      [0, pitch, 0.095],
      [0.5, pitch, -0.095],
      [1, pitch, 0.095],
    ];
    tracks['Hand.R'] = hold(pitch, 0.23);
  }
  if (name === 'Block')
    tracks['LowerArm.L'] = [
      [0, pitch, -0.16],
      [0.27, pitch, -0.51],
      [1, pitch, -0.16],
    ];
  if (name.includes('Thrust') || name.includes('Melee')) {
    tracks['UpperArm.R'] = [
      [0, pitch, 0],
      [0.35, pitch, 0.36],
      [0.65, pitch, -0.77],
      [1, pitch, 0],
    ];
    tracks['LowerArm.R'] = [
      [0, pitch, 0],
      [0.35, pitch, -0.31],
      [0.65, pitch, 0.67],
      [1, pitch, 0],
    ];
    tracks['Hand.R'] = [
      [0, pitch, guard ? 0.17 : 0],
      [0.35, pitch, 1.42],
      [0.65, pitch, 1.47],
      [1, pitch, guard ? 0.17 : 0],
    ];
  }
}
