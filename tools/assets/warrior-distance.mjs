// Shared, deliberately economical distance silhouette for the Norse and Frankish kits.
// Coordinates are in the WarriorRig bind pose (face +Z). The lean body and the
// lowered hands are authored here because the close sculpt's finish is not run
// on this mesh. Keep Body on the four palette-compatible source materials.
export function sculptDistantWarrior(
  part,
  { ellipsoid, tube, skinRings, limbLoft, box, region },
  { culture },
) {
  const cloth = part('Cloth');
  const skin = part('Skin');
  const leather = part('LeatherWood');
  const iron = part('Iron');
  const frankish = culture === 'frankish';
  const sides = 10;
  const tau = Math.PI * 2;

  // The close sculpt narrows sharply at the belt and drops the open sleeves.
  // A small angular fold keeps the broad mantle separate from the fitted coat.
  function bodyRings(surface, stations, joint, adjacent = null) {
    skinRings(
      surface,
      stations.map(([y, width, depth, forward = 0, , fold = 0]) =>
        Array.from({ length: sides }, (_, i) => {
          const angle = (i / sides) * tau;
          const crease = fold * Math.cos(angle * 5 + 0.6);
          return [
            (width + crease) * Math.cos(angle),
            y,
            forward + (depth + crease) * Math.sin(angle),
          ];
        }),
      ),
      joint,
      adjacent,
      stations.map((station) => station[4] ?? 0),
    );
  }

  // Trousers are exposed below the hem; slim calf wraps and long shoes give
  // the same planted, athletic outline as the inspection sculpt.
  for (const sign of [-1, 1]) {
    const side = sign < 0 ? 'L' : 'R';
    const hip = `UpperLeg.${side}`;
    const calf = `LowerLeg.${side}`;
    const foot = `Foot.${side}`;
    const x = sign * 0.14;
    limbLoft(
      leather,
      [
        [[x, 0.7, -0.013], 0.109, 0.11, 0],
        [[x, 0.58, 0.008], 0.101, 0.103, 0.25],
        [[x, 0.43, 0.006], 0.091, 0.094, 0.85],
        [[x, 0.33, 0], 0.077, 0.083, 1],
      ],
      10,
      hip,
      calf,
    );
    limbLoft(
      cloth,
      [
        [[x, 0.43, 0.005], 0.096, 0.099],
        [[x, 0.34, 0.004], 0.095, 0.096],
        [[x, 0.23, 0.001], 0.077, 0.079],
        [[x, 0.17, 0], 0.07, 0.074],
      ],
      10,
      calf,
    );
    limbLoft(
      leather,
      [
        [[x, 0.22, 0], 0.067, 0.068, 0],
        [[x, 0.11, 0.022], 0.079, 0.086, 0.5],
        [[x + sign * 0.011, 0.055, 0.057], 0.093, 0.129, 1],
        [[x + sign * 0.017, 0.024, 0.084], 0.091, 0.151, 1],
        [[x + sign * 0.019, 0.017, 0.115], 0.077, 0.127, 1],
      ],
      10,
      calf,
      foot,
      [0, -1, 0],
    );
  }

  const hem = frankish ? 0.71 : 0.61;
  const hemWidth = frankish ? 0.336 : 0.37;
  bodyRings(
    cloth,
    [
      [hem, hemWidth, 0.226, 0.01, 0, 0.009],
      [hem + 0.045, hemWidth - 0.004, 0.221, 0.01, 0, 0.009],
      [0.83, 0.307, 0.197, 0.009, 0.02, 0.006],
      [0.94, 0.226, 0.163, 0.009, 0.12],
      [1.01, 0.193, 0.137, 0.01, 0.25],
    ],
    'Hips',
    'Spine',
  );
  bodyRings(
    cloth,
    [
      [0.97, 0.193, 0.139, 0.01, 0],
      [1.045, 0.203, 0.147, 0.01, 0.13],
      [1.16, 0.22, 0.159, 0.01, 0.28],
      [1.29, 0.273, 0.192, 0.006, 0.5],
      [1.405, 0.318, 0.204, -0.004, 0.8],
      [1.49, 0.287, 0.169, -0.012, 1],
      [1.54, 0.115, 0.101, -0.012, 1],
    ],
    'Spine',
    'Chest',
  );
  const mantle = region(leather, 'mantle');
  // A short dark shoulder wrap is part of the skinned Body; leaders have their
  // independent LeaderCloak mesh in the caller.
  bodyRings(
    leather,
    [
      [1.257, 0.389, 0.268, -0.02, 0, 0.007],
      [1.315, 0.405, 0.272, -0.018, 0, 0.009],
      [1.405, 0.391, 0.265, -0.018, 0, 0.006],
      [1.49, 0.31, 0.218, -0.026],
      [1.54, 0.145, 0.129, -0.025],
    ],
    'Chest',
  );
  mantle();
  // The belt reads as a narrow ring at distance. A metal buckle preserves the
  // bright center without requiring a fifth Body material.
  bodyRings(
    leather,
    [
      [0.937, 0.23, 0.171, 0.01],
      [0.952, 0.236, 0.175, 0.01],
      [1.012, 0.205, 0.154, 0.01],
      [1.024, 0.2, 0.15, 0.01],
    ],
    'Hips',
  );
  box(iron, [0.012, 0.987, 0.176], [0.067, 0.058, 0.021], 'Hips');
  // Simple seam/trim cues distinguish the Frankish coat at medium range.
  if (frankish) {
    tube(leather, [0, 1.04, 0.159], [0, 1.42, 0.205], 0.012, 'Spine', 5, true, 'Chest', 0.45);
  } else {
    tube(leather, [-0.29, 1.46, 0.12], [0.16, 1.065, 0.14], 0.012, 'Chest', 5, true, 'Spine', 0.4);
  }

  // Limbs end at the actual lowered grip centers (±0.68, 1.028, 0).
  for (const sign of [-1, 1]) {
    const side = sign < 0 ? 'L' : 'R';
    const upper = `UpperArm.${side}`;
    const lower = `LowerArm.${side}`;
    const hand = `Hand.${side}`;
    const rows = (items) =>
      items.map(([x, y, z, width, depth, blend = 0]) => [[sign * x, y, z], width, depth, blend]);
    limbLoft(
      cloth,
      rows([
        [0.266, 1.47, -0.017, 0.096, 0.105],
        [0.362, 1.421, -0.007, 0.099, 0.104],
        [0.437, 1.348, 0.003, 0.079, 0.085, 0.12],
      ]),
      10,
      upper,
      lower,
    );
    limbLoft(
      skin,
      rows([
        [0.425, 1.362, 0.004, 0.063, 0.069],
        [0.482, 1.287, 0.01, 0.07, 0.072, 0.2],
        [0.546, 1.208, 0.005, 0.06, 0.063, 0.82],
        [0.61, 1.119, 0, 0.047, 0.051, 1],
        [0.653, 1.059, 0, 0.039, 0.041, 1],
      ]),
      10,
      upper,
      lower,
    );
    limbLoft(
      leather,
      rows([
        [0.578, 1.16, 0.001, 0.057, 0.06, 0],
        [0.611, 1.112, 0, 0.05, 0.054, 0.3],
      ]),
      8,
      lower,
      hand,
    );
    ellipsoid(skin, [sign * 0.681, 1.028, 0], [0.06, 0.069, 0.058], hand, 8, 5);
  }

  // Head coordinates include the close sculpt's final 0.86 width reduction,
  // slight crown compression and forward shift. Faceted cheeks and a raised
  // nose bridge are one continuous face surface, avoiding a spherical nose.
  const headPoint = ([x, y, z]) => [x * 0.86, 1.72 + (y - 1.72) * 0.97, 0.066 + z * 0.955];
  function headRings(surface, stations, count = 14) {
    skinRings(
      surface,
      stations.map(([y, width, depth, forward = 0, bridge = 0]) =>
        Array.from({ length: count }, (_, i) => {
          const angle = (i / count) * tau;
          const c = Math.cos(angle);
          const front = Math.max(0, Math.sin(angle));
          const nose = bridge * Math.exp(-((c / 0.22) ** 2)) * front;
          return headPoint([width * c, y, forward + depth * Math.sin(angle) + nose]);
        }),
      ),
      'Head',
    );
  }
  limbLoft(
    skin,
    [
      [[0, 1.49, 0.066], 0.062, 0.071],
      [[0, 1.57, 0.066], 0.069, 0.077],
    ],
    10,
    'Neck',
  );
  const face = region(skin, 'face');
  headRings(skin, [
    [1.542, 0.051, 0.073, 0.028],
    [1.578, 0.094, 0.105, 0.026],
    [1.626, 0.126, 0.13, 0.019],
    [1.673, 0.148, 0.143, 0.013, 0.018],
    [1.704, 0.152, 0.139, 0.006, 0.05],
    [1.728, 0.15, 0.135, 0.004, 0.035],
    [1.76, 0.145, 0.139, 0],
    [1.797, 0.131, 0.13, -0.003],
    [1.834, 0.062, 0.067, -0.007],
  ]);
  face();
  for (const sign of [-1, 1]) {
    const ear = headPoint([sign * 0.149, 1.68, 0.008]);
    ellipsoid(skin, ear, [0.018, 0.032, 0.022], 'Head', 7, 4);
    const eye = headPoint([sign * 0.063, 1.712, 0.148]);
    ellipsoid(leather, eye, [0.01, 0.007, 0.004], 'Head', 6, 3);
  }
  const crown = region(leather, 'crown');
  headRings(
    leather,
    [
      [1.746, 0.153, 0.153],
      [1.776, 0.164, 0.164],
      [1.798, 0.16, 0.16],
      [1.865, 0.132, 0.134],
      [1.919, 0.058, 0.061],
      [1.925, 0.002, 0.002],
    ],
    12,
  );
  crown();
  const locks = region(leather, 'locks');
  for (const sign of [-1, 1]) {
    limbLoft(
      leather,
      [
        [headPoint([sign * 0.135, 1.531, -0.109]), 0.037, 0.044],
        [headPoint([sign * 0.116, 1.63, -0.077]), 0.063, 0.099],
        [headPoint([sign * 0.105, 1.766, -0.06]), 0.052, 0.083],
      ],
      8,
      'Head',
    );
  }
  locks();
  const beard = region(leather, 'beard');
  // The beard wraps the chin, but stops below the cheekbones.
  headRings(
    leather,
    [
      [1.499, 0.047, 0.079, 0.06],
      [1.535, 0.09, 0.106, 0.044],
      [1.571, 0.117, 0.125, 0.029],
      [1.603, 0.129, 0.133, 0.022],
    ],
    10,
  );
  beard();
  const helmet = region(iron, 'helmet');
  if (!frankish) {
    // Broad, shallow helmet dome and nasal remain legible as a Norse kit.
    headRings(iron, [
      [1.766, 0.169, 0.164, 0],
      [1.795, 0.178, 0.17, 0],
      [1.86, 0.152, 0.151, 0],
      [1.922, 0.096, 0.097, 0],
      [1.943, 0.013, 0.017, 0],
    ]);
    const nasal = headPoint([0, 1.742, 0.176]);
    box(iron, nasal, [0.028, 0.096, 0.022], 'Head');
    for (const sign of [-1, 1]) {
      const cheek = headPoint([sign * 0.139, 1.704, 0.072]);
      box(iron, cheek, [0.033, 0.113, 0.078], 'Head');
    }
  } else {
    // Retain the Frankish helmet's conical apex, brow and cheek guards.
    headRings(
      iron,
      [
        [1.737, 0.17, 0.167, -0.005],
        [1.749, 0.185, 0.196, -0.005],
        [1.789, 0.185, 0.196, -0.005],
        [1.8, 0.168, 0.178, -0.005],
        [1.866, 0.147, 0.155, -0.005],
        [1.927, 0.102, 0.111, -0.005],
        [1.982, 0.044, 0.046, -0.005],
        [2.008, 0.007, 0.008, -0.005],
      ],
      16,
    );
    for (const sign of [-1, 1]) {
      limbLoft(
        iron,
        [
          [headPoint([sign * 0.135, 1.598, 0.093]), 0.007, 0.01],
          [headPoint([sign * 0.157, 1.665, 0.064]), 0.016, 0.046],
          [headPoint([sign * 0.162, 1.756, 0.056]), 0.015, 0.043],
        ],
        6,
        'Head',
      );
    }
  }
  helmet();
}
