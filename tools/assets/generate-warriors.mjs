#!/usr/bin/env node

/**
 * Original procedural Shieldwall warrior asset generator.
 *
 * No third-party packages are used. The output is four self-contained glTF 2.0
 * binary files with an embedded procedural texture, one humanoid skin, modular
 * equipment meshes, and authored animation clips.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import measurements from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };

const GL = { FLOAT: 5126, UNSIGNED_SHORT: 5123, ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963 };
const MESH_NAMES = ['Body', 'Shield', 'Spear', 'Sword', 'Axe', 'Bow', 'Quiver', 'LeaderCloak'];
const JOINTS = [
  ['Root', null, [0, 0, 0]],
  ['Hips', 'Root', [0, 0.96, 0]],
  ['Spine', 'Hips', [0, 0.24, 0]],
  ['Chest', 'Spine', [0, 0.25, 0]],
  ['Neck', 'Chest', [0, 0.2, 0]],
  ['Head', 'Neck', [0, 0.04, 0]],
  ['Shoulder.L', 'Chest', [-0.27, 0.12, 0]],
  ['UpperArm.L', 'Shoulder.L', [-0.07, -0.07, 0]],
  ['LowerArm.L', 'UpperArm.L', [-0.17, -0.16, 0]],
  ['Hand.L', 'LowerArm.L', [-0.17, -0.18, 0]],
  ['Shoulder.R', 'Chest', [0.27, 0.12, 0]],
  ['UpperArm.R', 'Shoulder.R', [0.07, -0.07, 0]],
  ['LowerArm.R', 'UpperArm.R', [0.17, -0.16, 0]],
  ['Hand.R', 'LowerArm.R', [0.17, -0.18, 0]],
  ['UpperLeg.L', 'Hips', [-0.14, -0.05, 0]],
  ['LowerLeg.L', 'UpperLeg.L', [0, -0.43, 0]],
  ['Foot.L', 'LowerLeg.L', [0, -0.4, 0.035]],
  ['UpperLeg.R', 'Hips', [0.14, -0.05, 0]],
  ['LowerLeg.R', 'UpperLeg.R', [0, -0.43, 0]],
  ['Foot.R', 'LowerLeg.R', [0, -0.4, 0.035]],
];

const jointIndex = new Map(JOINTS.map(([name], index) => [name, index]));

function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function mul3(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm3(a) {
  const n = Math.hypot(...a) || 1;
  return mul3(a, 1 / n);
}

const bindPosition = new Map();
for (const [name, parent, translation] of JOINTS) {
  bindPosition.set(name, parent ? add3(bindPosition.get(parent), translation) : translation);
}

function quat(axis, angle) {
  const n = norm3(axis);
  const s = Math.sin(angle / 2);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(angle / 2)];
}

function emptyPrimitive(material) {
  return { material, positions: [], normals: [], uvs: [], joints: [], weights: [], indices: [] };
}

function vertex(p, position, normal, uv, joint, secondaryJoint = null, secondaryWeight = 0) {
  const index = p.positions.length / 3;
  p.positions.push(...position);
  p.normals.push(...norm3(normal));
  p.uvs.push(...uv);
  p.joints.push(
    jointIndex.get(joint),
    secondaryJoint && secondaryWeight > 0 ? jointIndex.get(secondaryJoint) : 0,
    0,
    0,
  );
  p.weights.push(1 - secondaryWeight, secondaryWeight, 0, 0);
  return index;
}

function box(
  p,
  center,
  size,
  joint,
  uvOffset = [0, 0],
  secondaryJoint = null,
  secondaryWeight = 0,
) {
  const h = mul3(size, 0.5);
  const faces = [
    [
      [0, 0, 1],
      [
        [-1, -1, 1],
        [1, -1, 1],
        [1, 1, 1],
        [-1, 1, 1],
      ],
    ],
    [
      [0, 0, -1],
      [
        [1, -1, -1],
        [-1, -1, -1],
        [-1, 1, -1],
        [1, 1, -1],
      ],
    ],
    [
      [1, 0, 0],
      [
        [1, -1, 1],
        [1, -1, -1],
        [1, 1, -1],
        [1, 1, 1],
      ],
    ],
    [
      [-1, 0, 0],
      [
        [-1, -1, -1],
        [-1, -1, 1],
        [-1, 1, 1],
        [-1, 1, -1],
      ],
    ],
    [
      [0, 1, 0],
      [
        [-1, 1, 1],
        [1, 1, 1],
        [1, 1, -1],
        [-1, 1, -1],
      ],
    ],
    [
      [0, -1, 0],
      [
        [-1, -1, -1],
        [1, -1, -1],
        [1, -1, 1],
        [-1, -1, 1],
      ],
    ],
  ];
  for (const [normal, corners] of faces) {
    const start = p.positions.length / 3;
    const uv = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    corners.forEach((corner, i) =>
      vertex(
        p,
        add3(center, [corner[0] * h[0], corner[1] * h[1], corner[2] * h[2]]),
        normal,
        [uvOffset[0] + uv[i][0] * 0.5, uvOffset[1] + uv[i][1] * 0.5],
        joint,
        secondaryJoint,
        secondaryWeight,
      ),
    );
    p.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
}

function ellipsoid(
  p,
  center,
  radius,
  joint,
  segments,
  rings,
  uvOffset = [0, 0],
  secondaryJoint = null,
  secondaryWeight = 0,
) {
  const start = p.positions.length / 3;
  for (let y = 0; y <= rings; y++) {
    const v = y / rings;
    const phi = v * Math.PI;
    for (let x = 0; x <= segments; x++) {
      const u = x / segments;
      const theta = u * Math.PI * 2;
      const n = [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
      vertex(
        p,
        add3(center, [n[0] * radius[0], n[1] * radius[1], n[2] * radius[2]]),
        [n[0] / radius[0], n[1] / radius[1], n[2] / radius[2]],
        [uvOffset[0] + u * 0.5, uvOffset[1] + v * 0.5],
        joint,
        secondaryJoint,
        secondaryWeight,
      );
    }
  }
  const stride = segments + 1;
  for (let y = 0; y < rings; y++)
    for (let x = 0; x < segments; x++) {
      const a = start + y * stride + x;
      p.indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
}

function tube(
  p,
  from,
  to,
  radius,
  joint,
  sides,
  cap = true,
  secondaryJoint = null,
  secondaryWeight = 0,
) {
  const axis = norm3(sub3(to, from));
  const helper = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const sideA = norm3(cross3(axis, helper));
  const sideB = cross3(axis, sideA);
  const start = p.positions.length / 3;
  for (let ring = 0; ring < 2; ring++) {
    const c = ring ? to : from;
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const normal = add3(mul3(sideA, Math.cos(angle)), mul3(sideB, Math.sin(angle)));
      vertex(
        p,
        add3(c, mul3(normal, radius)),
        normal,
        [i / sides, ring],
        joint,
        secondaryJoint,
        secondaryWeight,
      );
    }
  }
  for (let i = 0; i < sides; i++) {
    const a = start + i;
    const b = start + sides + 1 + i;
    p.indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  if (cap) {
    for (const [c, normal, reverse] of [
      [from, mul3(axis, -1), true],
      [to, axis, false],
    ]) {
      const centerIndex = vertex(p, c, normal, [0.5, 0.5], joint, secondaryJoint, secondaryWeight);
      const rim = [];
      for (let i = 0; i < sides; i++) {
        const angle = (i / sides) * Math.PI * 2;
        const offset = add3(mul3(sideA, Math.cos(angle)), mul3(sideB, Math.sin(angle)));
        rim.push(
          vertex(
            p,
            add3(c, mul3(offset, radius)),
            normal,
            [0.5 + Math.cos(angle) * 0.5, 0.5 + Math.sin(angle) * 0.5],
            joint,
            secondaryJoint,
            secondaryWeight,
          ),
        );
      }
      for (let i = 0; i < sides; i++) {
        const next = rim[(i + 1) % sides];
        p.indices.push(centerIndex, reverse ? next : rim[i], reverse ? rim[i] : next);
      }
    }
  }
}

function wedge(p, center, size, joint) {
  // A compact double-sided spear/axe/sword point with a crisp stylized silhouette.
  const [x, y, z] = center;
  const [w, h, d] = size;
  const points = [
    [x, y + h / 2, z],
    [x - w / 2, y - h / 2, z],
    [x + w / 2, y - h / 2, z],
    [x, y, z + d / 2],
    [x, y, z - d / 2],
  ];
  const faces = [
    [0, 1, 3],
    [0, 3, 2],
    [0, 4, 1],
    [0, 2, 4],
    [1, 2, 3],
    [1, 4, 2],
  ];
  for (const face of faces) {
    const a = points[face[0]],
      b = points[face[1]],
      c = points[face[2]];
    const n = norm3(cross3(sub3(b, a), sub3(c, a)));
    const base = p.positions.length / 3;
    vertex(p, a, n, [0.5, 1], joint);
    vertex(p, b, n, [0, 0], joint);
    vertex(p, c, n, [1, 0], joint);
    p.indices.push(base, base + 1, base + 2);
  }
}

function shieldSector(p, center, radius, fromAngle, segments) {
  const normal = [0, 0, 1];
  const hub = vertex(p, center, normal, [0.5, 0.5], 'Hand.L');
  let previous;
  for (let step = 0; step <= segments; step++) {
    const angle = fromAngle + (step / segments) * (Math.PI / 2);
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    const edge = vertex(
      p,
      add3(center, [x * radius, y * radius, 0]),
      normal,
      [0.5 + x / 2, 0.5 + y / 2],
      'Hand.L',
    );
    if (previous !== undefined) p.indices.push(hub, previous, edge);
    previous = edge;
  }
}

function cloakStrip(primitive, upper, lower, chestWeight) {
  const start = primitive.positions.length / 3;
  for (const [row, points] of [upper, lower].entries()) {
    for (const [column, position] of points.entries()) {
      vertex(
        primitive,
        position,
        [0, 0, -1],
        [column / 2, row],
        'Chest',
        'Spine',
        1 - chestWeight[row],
      );
    }
  }
  primitive.indices.push(start, start + 1, start + 3, start + 1, start + 4, start + 3);
  primitive.indices.push(start + 1, start + 2, start + 4, start + 2, start + 5, start + 4);
}

function makeMaterials(faction, high, textureIndex) {
  const reed = faction === 'reed';
  const colors = {
    cloth: reed ? [0.12, 0.31, 0.42, 1] : [0.48, 0.12, 0.09, 1],
    accent: reed ? [0.82, 0.55, 0.14, 1] : [0.4, 0.46, 0.52, 1],
    skin: [0.68, 0.45, 0.31, 1],
    leather: [0.2, 0.105, 0.055, 1],
    wood: reed ? [0.32, 0.18, 0.08, 1] : [0.25, 0.13, 0.055, 1],
    metal: reed ? [0.46, 0.52, 0.54, 1] : [0.58, 0.61, 0.62, 1],
    fur: reed ? [0.32, 0.27, 0.21, 1] : [0.24, 0.2, 0.17, 1],
    cloak: reed ? [0.19, 0.32, 0.34, 1] : [0.42, 0.17, 0.105, 1],
  };
  const source = high
    ? [
        ['Cloth', 'cloth', 0.0, 0.82, true],
        ['Accent', 'accent', 0.0, 0.76, true],
        ['Skin', 'skin', 0.0, 0.92, false],
        ['Leather', 'leather', 0.0, 0.88, true],
        ['Wood', 'wood', 0.0, 0.78, true],
        ['Iron', 'metal', 0.72, 0.32, false],
        ['Fur', 'fur', 0.0, 1.0, true],
        ['Cloak', 'cloak', 0.0, 0.91, true],
      ]
    : [
        ['Cloth', 'cloth', 0.0, 0.88, false],
        ['Accent', 'accent', 0.0, 0.84, false],
        ['Skin', 'skin', 0.0, 0.94, false],
        ['LeatherWood', 'leather', 0.0, 0.9, false],
        ['Iron', 'metal', 0.62, 0.4, false],
        ['Cloak', 'cloak', 0.0, 0.92, false],
      ];
  const materials = source.map(([name, key, metallic, roughness, textured]) => ({
    name,
    ...(name === 'Cloak' ? { doubleSided: true } : {}),
    pbrMetallicRoughness: {
      baseColorFactor: colors[key],
      metallicFactor: metallic,
      roughnessFactor: roughness,
      ...(textured ? { baseColorTexture: { index: textureIndex } } : {}),
    },
  }));
  return { materials, id: Object.fromEntries(materials.map((m, i) => [m.name, i])) };
}

function buildGeometry(high, mat) {
  const sides = high ? 12 : 6;
  const sphereSegments = high ? 16 : 8;
  const sphereRings = high ? 10 : 5;
  const group = (name) => emptyPrimitive(mat[name]);
  const body = [
    group('Cloth'),
    group('Accent'),
    group('Skin'),
    group(high ? 'Leather' : 'LeatherWood'),
    group('Iron'),
    ...(high ? [group('Fur')] : []),
  ];
  const [cloth, accent, skin, leather, iron, fur] = body;

  // Feet and legs: grounded at y=0, broad enough to read at tactical zoom.
  for (const [suffix, x] of [
    ['L', -0.14],
    ['R', 0.14],
  ]) {
    box(leather, [x, 0.026, 0.046], [0.2, 0.052, 0.31], `Foot.${suffix}`);
    ellipsoid(
      leather,
      [x, 0.09, 0.038],
      [0.101, 0.083, 0.159],
      `Foot.${suffix}`,
      sides,
      high ? 5 : 3,
    );
  }
  tube(cloth, [-0.14, 0.16, 0], [-0.14, 0.52, 0], 0.095, 'LowerLeg.L', sides);
  tube(cloth, [0.14, 0.16, 0], [0.14, 0.52, 0], 0.095, 'LowerLeg.R', sides);
  tube(cloth, [-0.14, 0.52, 0], [-0.14, 0.91, 0], 0.12, 'UpperLeg.L', sides);
  tube(cloth, [0.14, 0.52, 0], [0.14, 0.91, 0], 0.12, 'UpperLeg.R', sides);
  for (const [suffix, x] of [
    ['L', -0.14],
    ['R', 0.14],
  ]) {
    tube(leather, [x, 0.2, 0], [x, 0.39, 0], 0.103, `LowerLeg.${suffix}`, sides);
    if (high) {
      for (const y of [0.24, 0.31, 0.38]) {
        tube(fur, [x, y, 0], [x, y + 0.025, 0], 0.107, `LowerLeg.${suffix}`, sides);
      }
    }
  }
  // Tunic, belt, shoulders and head.
  ellipsoid(
    cloth,
    [0, 1.18, 0],
    [0.31, 0.38, 0.19],
    'Spine',
    sphereSegments,
    sphereRings,
    [0.5, 0],
    'Chest',
    0.35,
  );
  box(leather, [0, 0.97, 0], [0.53, 0.075, 0.33], 'Hips');
  if (high) {
    box(accent, [0.02, 0.97, 0.172], [0.095, 0.069, 0.03], 'Hips');
    ellipsoid(fur, [0, 1.45, -0.01], [0.35, 0.11, 0.21], 'Chest', sphereSegments, 4);
  }
  ellipsoid(skin, [0, 1.68, 0.015], [0.16, 0.19, 0.145], 'Head', sphereSegments, sphereRings);
  // Nose establishes front +Z; beard and helmet make the Norse-inspired silhouette explicit without horns.
  wedge(skin, [0, 1.69, 0.165], [0.055, 0.075, 0.07], 'Head');
  ellipsoid(
    iron,
    [0, 1.82, 0],
    [0.175, 0.115, 0.155],
    'Head',
    sphereSegments,
    Math.max(4, sphereRings / 2),
  );
  box(iron, [0, 1.79, 0.153], [0.045, 0.17, 0.025], 'Head');
  if (high) {
    wedge(leather, [0, 1.57, 0.13], [0.18, 0.2, 0.075], 'Head');
    tube(iron, [-0.175, 1.78, 0], [0.175, 1.78, 0], 0.018, 'Head', 8);
  }
  // Relaxed bind-pose arms; joint rotations supply motion.
  const arms = [
    ['L', [-0.34, 1.5, 0], [-0.51, 1.34, 0], [-0.68, 1.16, 0]],
    ['R', [0.34, 1.5, 0], [0.51, 1.34, 0], [0.68, 1.16, 0]],
  ];
  for (const [side, shoulder, elbow, hand] of arms) {
    tube(cloth, shoulder, elbow, 0.105, `UpperArm.${side}`, sides);
    tube(skin, elbow, hand, 0.075, `LowerArm.${side}`, sides);
    ellipsoid(skin, hand, [0.085, 0.09, 0.075], `Hand.${side}`, sphereSegments, sphereRings);
  }

  const shield = [
    group(high ? 'Wood' : 'LeatherWood'),
    group('Iron'),
    group(high ? 'Leather' : 'LeatherWood'),
    group('Accent'),
  ];
  const shieldRadius = measurements.roundShield.diameterMeters / 2;
  const shieldBack = 0.08;
  const shieldFace = shieldBack + measurements.roundShield.boardThicknessMeters;
  tube(
    shield[0],
    [-0.68, 1.16, shieldBack],
    [-0.68, 1.16, shieldFace],
    shieldRadius,
    'Hand.L',
    high ? 24 : 12,
  );
  for (const angle of [0, Math.PI]) {
    shieldSector(
      shield[3],
      [-0.68, 1.16, shieldFace + 0.002],
      shieldRadius * 0.945,
      angle,
      high ? 6 : 3,
    );
  }
  ellipsoid(
    shield[1],
    [-0.68, 1.16, shieldFace + 0.018],
    [0.105, 0.105, 0.06],
    'Hand.L',
    sides,
    high ? 5 : 3,
  );
  tube(
    shield[2],
    [-0.8, 1.16, shieldBack - 0.022],
    [-0.56, 1.16, shieldBack - 0.022],
    0.022,
    'Hand.L',
    sides,
  );
  if (high) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      tube(
        shield[1],
        [-0.68 + Math.cos(a) * 0.39, 1.16 + Math.sin(a) * 0.39, shieldFace],
        [-0.68 + Math.cos(a) * 0.39, 1.16 + Math.sin(a) * 0.39, shieldFace + 0.018],
        0.012,
        'Hand.L',
        6,
      );
    }
  }

  const gripY = bindPosition.get('Hand.R')[1];
  const spear = [group(high ? 'Wood' : 'LeatherWood'), group('Iron')];
  const spearTip = gripY + measurements.spear.reachMeters;
  const spearHead = measurements.spear.headLengthMeters;
  tube(
    spear[0],
    [0.68, spearTip - measurements.spear.lengthMeters, 0],
    [0.68, spearTip - spearHead, 0],
    0.018,
    'Hand.R',
    sides,
  );
  wedge(spear[1], [0.68, spearTip - spearHead / 2, 0], [0.105, spearHead, 0.045], 'Hand.R');

  const sword = [group('Iron'), group(high ? 'Leather' : 'LeatherWood')];
  const swordTip = gripY + measurements.sword.reachMeters;
  const swordBlade = measurements.sword.headLengthMeters - 0.12;
  box(sword[0], [0.68, gripY + swordBlade / 2, 0.02], [0.065, swordBlade, 0.028], 'Hand.R');
  wedge(sword[0], [0.68, swordTip - 0.06, 0.02], [0.065, 0.12, 0.028], 'Hand.R');
  tube(
    sword[1],
    [0.68, swordTip - measurements.sword.lengthMeters, 0.02],
    [0.68, gripY, 0.02],
    0.027,
    'Hand.R',
    sides,
  );
  tube(sword[0], [0.57, gripY, 0.02], [0.79, gripY, 0.02], 0.018, 'Hand.R', sides);

  const axe = [group(high ? 'Wood' : 'LeatherWood'), group('Iron')];
  const axeButt = gripY - 0.1;
  const axeTop = axeButt + measurements.axe.lengthMeters;
  const axeHeadLength = measurements.axe.headLengthMeters;
  tube(axe[0], [0.68, axeButt, -0.015], [0.68, axeTop, -0.015], 0.025, 'Hand.R', sides);
  wedge(axe[1], [0.77, axeTop - axeHeadLength / 2, -0.015], [0.22, axeHeadLength, 0.055], 'Hand.R');

  const bow = [group(high ? 'Wood' : 'LeatherWood'), group(high ? 'Leather' : 'LeatherWood')];
  const bowHalfLength = measurements.selfBow.lengthMeters / 2;
  const bowShape = [
    [-0.65, gripY + bowHalfLength, 0.01],
    [-0.73, gripY + bowHalfLength * 0.62, 0.08],
    [-0.76, gripY, 0.11],
    [-0.73, gripY - bowHalfLength * 0.62, 0.08],
    [-0.65, gripY - bowHalfLength, 0.01],
  ];
  const bowLength = bowShape
    .slice(1)
    .reduce((length, point, index) => length + Math.hypot(...sub3(point, bowShape[index])), 0);
  const bowGrip = bowShape[2];
  const bowPoints = bowShape.map((point) =>
    add3(bowGrip, mul3(sub3(point, bowGrip), measurements.selfBow.lengthMeters / bowLength)),
  );
  for (let i = 0; i < bowPoints.length - 1; i++)
    tube(bow[0], bowPoints[i], bowPoints[i + 1], 0.018, 'Hand.L', sides);
  tube(bow[1], bowPoints[0], bowPoints.at(-1), 0.006, 'Hand.L', 4);

  const quiver = [
    group(high ? 'Leather' : 'LeatherWood'),
    group(high ? 'Wood' : 'LeatherWood'),
    group(high ? 'Fur' : 'Accent'),
  ];
  const quiverBottom = [0.18, 0.98, -0.18];
  const quiverMouth = [0.28, 1.58, -0.18];
  const quiverAxis = norm3(sub3(quiverMouth, quiverBottom));
  const acrossQuiver = cross3(quiverAxis, [0, 0, 1]);
  tube(quiver[0], quiverBottom, quiverMouth, 0.075, 'Chest', sides);
  const arrowCount = high ? 5 : 3;
  for (let i = 0; i < arrowCount; i++) {
    const offset = (i - (arrowCount - 1) / 2) * 0.021;
    const nock = add3(
      add3(quiverMouth, mul3(acrossQuiver, offset)),
      mul3(quiverAxis, 0.2 - (i % 3) * 0.012),
    );
    tube(
      quiver[1],
      add3(nock, mul3(quiverAxis, -measurements.arrow.lengthMeters)),
      nock,
      0.006,
      'Chest',
      5,
    );
    for (const sign of [-1, 1]) {
      const base = add3(nock, mul3(quiverAxis, -0.075));
      const tip = add3(nock, mul3(quiverAxis, -0.018));
      const corner = add3(add3(nock, mul3(quiverAxis, -0.03)), [0, 0, sign * 0.024]);
      const index = quiver[2].positions.length / 3;
      for (const point of [base, tip, corner])
        vertex(quiver[2], point, acrossQuiver, [0, 0], 'Chest');
      quiver[2].indices.push(index, index + 1, index + 2, index, index + 2, index + 1);
    }
  }

  const cloak = [group('Cloak'), group('Accent'), group('Iron')];
  const shoulders = [
    [-0.31, 1.5, -0.125],
    [0, 1.54, -0.215],
    [0.31, 1.5, -0.125],
  ];
  const folds = [
    [-0.32, 1.34, -0.17],
    [0, 1.35, -0.262],
    [0.32, 1.34, -0.17],
  ];
  const hem = [
    [-0.28, 1, -0.22],
    [-0.03, 1.02, -0.29],
    [0.28, 0.98, -0.22],
  ];
  const border = hem.map(([x, y, z]) => [x, y - 0.035, z]);
  cloakStrip(cloak[0], shoulders, folds, [1, 0.62]);
  cloakStrip(cloak[0], folds, hem, [0.62, 0.25]);
  cloakStrip(cloak[1], hem, border, [0.25, 0.25]);
  cloakStrip(
    cloak[0],
    [
      [0.08, 1.54, 0.12],
      [0.18, 1.53, 0.11],
      [0.288, 1.51, 0.073],
    ],
    [
      [0.1, 1.38, 0.182],
      [0.21, 1.37, 0.169],
      [0.28, 1.36, 0.127],
    ],
    [1, 0.68],
  );
  tube(cloak[2], [0.14, 1.5, 0.176], [0.14, 1.5, 0.197], 0.039, 'Chest', high ? 10 : 6);

  return {
    Body: body,
    Shield: shield,
    Spear: spear,
    Sword: sword,
    Axe: axe,
    Bow: bow,
    Quiver: quiver,
    LeaderCloak: cloak,
  };
}

// PNG support (RGBA, filter 0) using only node:zlib.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const name = Buffer.from(type);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  name.copy(out, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return out;
}
function encodeRgbaPng(width, height, rows) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function makeAtlas(faction) {
  const width = 64,
    height = 64;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4);
    row[0] = 0;
    for (let x = 0; x < width; x++) {
      const quadrant = (x >= 32 ? 1 : 0) + (y >= 32 ? 2 : 0);
      const grain = ((x * 17 + y * 31 + (x ^ y) * 7) % 19) - 9;
      // A mostly neutral woven/wood grain multiplies each material's faction color.
      // Subtle warm/cool quadrants prevent the atlas from reading as a flat swatch.
      const base =
        faction === 'reed'
          ? [
              [222, 230, 232],
              [230, 224, 205],
              [214, 205, 192],
              [225, 216, 198],
            ][quadrant]
          : [
              [230, 216, 210],
              [218, 224, 230],
              [211, 201, 194],
              [224, 211, 198],
            ][quadrant];
      const stripe = (x + y * 2) % 13 === 0 ? 12 : 0;
      const o = 1 + x * 4;
      row[o] = Math.max(0, Math.min(255, base[0] + grain + stripe));
      row[o + 1] = Math.max(0, Math.min(255, base[1] + grain + stripe));
      row[o + 2] = Math.max(0, Math.min(255, base[2] + grain + stripe));
      row[o + 3] = 255;
    }
    rows.push(row);
  }
  return encodeRgbaPng(width, height, rows);
}

function makeMetallicRoughnessPalette(sourceParts, materials) {
  const row = Buffer.alloc(1 + sourceParts.length * 4);
  row[0] = 0;
  for (const [index, part] of sourceParts.entries()) {
    const pbr = materials[part.material].pbrMetallicRoughness;
    const offset = 1 + index * 4;
    row[offset] = 255;
    row[offset + 1] = Math.round(pbr.roughnessFactor * 255);
    row[offset + 2] = Math.round(pbr.metallicFactor * 255);
    row[offset + 3] = 255;
  }
  return encodeRgbaPng(sourceParts.length, 1, [row]);
}

class BinaryStore {
  constructor() {
    this.parts = [];
    this.byteLength = 0;
    this.bufferViews = [];
    this.accessors = [];
  }
  add(data, target) {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad) {
      this.parts.push(Buffer.alloc(pad));
      this.byteLength += pad;
    }
    const buffer = Buffer.isBuffer(data)
      ? data
      : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const index = this.bufferViews.length;
    this.bufferViews.push({
      buffer: 0,
      byteOffset: this.byteLength,
      byteLength: buffer.length,
      ...(target ? { target } : {}),
    });
    this.parts.push(buffer);
    this.byteLength += buffer.length;
    return index;
  }
  accessor(array, componentType, type, target, minMax = false) {
    const view = this.add(array, target);
    const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const accessor = { bufferView: view, componentType, count: array.length / components, type };
    if (minMax) {
      accessor.min = Array(components).fill(Infinity);
      accessor.max = Array(components).fill(-Infinity);
      for (let i = 0; i < array.length; i++) {
        const c = i % components;
        accessor.min[c] = Math.min(accessor.min[c], array[i]);
        accessor.max[c] = Math.max(accessor.max[c], array[i]);
      }
    }
    this.accessors.push(accessor);
    return this.accessors.length - 1;
  }
  finish() {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad) {
      this.parts.push(Buffer.alloc(pad));
      this.byteLength += pad;
    }
    return Buffer.concat(this.parts);
  }
}

function encodePrimitive(store, primitive) {
  if (!primitive.indices.length) return null;
  if (primitive.positions.length / 3 > 65535)
    throw new Error('Primitive exceeds uint16 index range');
  return {
    attributes: {
      POSITION: store.accessor(
        new Float32Array(primitive.positions),
        GL.FLOAT,
        'VEC3',
        GL.ARRAY_BUFFER,
        true,
      ),
      NORMAL: store.accessor(
        new Float32Array(primitive.normals),
        GL.FLOAT,
        'VEC3',
        GL.ARRAY_BUFFER,
      ),
      TEXCOORD_0: store.accessor(
        new Float32Array(primitive.uvs),
        GL.FLOAT,
        'VEC2',
        GL.ARRAY_BUFFER,
      ),
      ...(primitive.paletteUvs
        ? {
            TEXCOORD_1: store.accessor(
              new Float32Array(primitive.paletteUvs),
              GL.FLOAT,
              'VEC2',
              GL.ARRAY_BUFFER,
            ),
          }
        : {}),
      ...(primitive.colors
        ? {
            COLOR_0: store.accessor(
              new Float32Array(primitive.colors),
              GL.FLOAT,
              'VEC3',
              GL.ARRAY_BUFFER,
            ),
          }
        : {}),
      JOINTS_0: store.accessor(
        new Uint16Array(primitive.joints),
        GL.UNSIGNED_SHORT,
        'VEC4',
        GL.ARRAY_BUFFER,
      ),
      WEIGHTS_0: store.accessor(
        new Float32Array(primitive.weights),
        GL.FLOAT,
        'VEC4',
        GL.ARRAY_BUFFER,
      ),
    },
    indices: store.accessor(
      new Uint16Array(primitive.indices),
      GL.UNSIGNED_SHORT,
      'SCALAR',
      GL.ELEMENT_ARRAY_BUFFER,
    ),
    material: primitive.material,
    ...(primitive.extras ? { extras: primitive.extras } : {}),
  };
}

function mergeLowBody(sourceParts, materials, material) {
  const usedParts = sourceParts.filter((part) => part.indices.length > 0);
  const merged = emptyPrimitive(material);
  merged.paletteUvs = [];
  merged.colors = [];
  merged.extras = { sourceParts: [] };
  for (const [paletteTexel, part] of usedParts.entries()) {
    const sourceMaterial = materials[part.material];
    const vertexStart = merged.positions.length / 3;
    const vertexCount = part.positions.length / 3;
    const indexStart = merged.indices.length;
    const [red, green, blue, alpha] = sourceMaterial.pbrMetallicRoughness.baseColorFactor;
    if (
      alpha !== 1 ||
      (sourceMaterial.alphaMode ?? 'OPAQUE') !== 'OPAQUE' ||
      sourceMaterial.doubleSided
    ) {
      throw new Error('Low Body source materials must be opaque and single-sided.');
    }
    const paletteU = (paletteTexel + 0.5) / usedParts.length;
    merged.positions.push(...part.positions);
    merged.normals.push(...part.normals);
    merged.uvs.push(...part.uvs);
    merged.joints.push(...part.joints);
    merged.weights.push(...part.weights);
    merged.indices.push(...part.indices.map((index) => index + vertexStart));
    for (let vertexIndex = 0; vertexIndex < vertexCount; vertexIndex++) {
      merged.colors.push(red, green, blue);
      merged.paletteUvs.push(paletteU, 0.5);
    }
    merged.extras.sourceParts.push({
      material: sourceMaterial.name,
      vertexStart,
      vertexCount,
      indexStart,
      indexCount: part.indices.length,
      paletteTexel,
    });
  }
  return { merged, usedParts };
}

function makeAnimations(store, nodeByJoint) {
  const pitch = (keys) => keys.map(([time, angle]) => [time, [1, 0, 0], angle]);
  const roll = (keys) => keys.map(([time, angle]) => [time, [0, 0, 1], angle]);
  const clips = [
    {
      name: 'Idle',
      duration: 2.4,
      tracks: {
        Chest: [
          [0, [1, 0, 0], -0.025],
          [0.5, [1, 0, 0], 0.025],
          [1, [1, 0, 0], -0.025],
        ],
        Head: [
          [0, [0, 1, 0], -0.035],
          [0.5, [0, 1, 0], 0.035],
          [1, [0, 1, 0], -0.035],
        ],
        'UpperArm.L': [
          [0, [0, 0, 1], -0.025],
          [0.5, [0, 0, 1], 0.025],
          [1, [0, 0, 1], -0.025],
        ],
      },
    },
    {
      name: 'March',
      duration: 1.0,
      tracks: {
        'UpperLeg.L': [
          [0, [1, 0, 0], 0.52],
          [0.5, [1, 0, 0], -0.52],
          [1, [1, 0, 0], 0.52],
        ],
        'UpperLeg.R': [
          [0, [1, 0, 0], -0.52],
          [0.5, [1, 0, 0], 0.52],
          [1, [1, 0, 0], -0.52],
        ],
        'LowerLeg.L': [
          [0, [1, 0, 0], 0.12],
          [0.5, [1, 0, 0], 0.58],
          [1, [1, 0, 0], 0.12],
        ],
        'LowerLeg.R': [
          [0, [1, 0, 0], 0.58],
          [0.5, [1, 0, 0], 0.12],
          [1, [1, 0, 0], 0.58],
        ],
        'Foot.L': pitch([
          [0, -0.15],
          [0.24, 0],
          [0.5, 0.13],
          [0.78, -0.24],
          [1, -0.15],
        ]),
        'Foot.R': pitch([
          [0, 0.13],
          [0.28, -0.24],
          [0.5, -0.15],
          [0.74, 0],
          [1, 0.13],
        ]),
        'UpperArm.L': [
          [0, [1, 0, 0], -0.34],
          [0.5, [1, 0, 0], 0.34],
          [1, [1, 0, 0], -0.34],
        ],
        'UpperArm.R': [
          [0, [1, 0, 0], 0.34],
          [0.5, [1, 0, 0], -0.34],
          [1, [1, 0, 0], 0.34],
        ],
        Chest: [
          [0, [0, 1, 0], -0.05],
          [0.5, [0, 1, 0], 0.05],
          [1, [0, 1, 0], -0.05],
        ],
      },
    },
    {
      name: 'Melee',
      duration: 1.35,
      tracks: {
        Chest: [
          [0, [0, 1, 0], 0],
          [0.32, [0, 1, 0], -0.32],
          [0.65, [0, 1, 0], 0.28],
          [1, [0, 1, 0], 0],
        ],
        'UpperArm.R': [
          [0, [1, 0, 0], 0],
          [0.32, [1, 0, 0], -1.45],
          [0.65, [1, 0, 0], 0.72],
          [1, [1, 0, 0], 0],
        ],
        'LowerArm.R': [
          [0, [1, 0, 0], 0.1],
          [0.32, [1, 0, 0], -0.42],
          [0.65, [1, 0, 0], 0.35],
          [1, [1, 0, 0], 0.1],
        ],
        'UpperArm.L': [
          [0, [0, 1, 0], 0],
          [0.5, [0, 1, 0], -0.28],
          [1, [0, 1, 0], 0],
        ],
        'UpperLeg.R': [
          [0, [1, 0, 0], 0],
          [0.5, [1, 0, 0], -0.22],
          [1, [1, 0, 0], 0],
        ],
      },
    },
    {
      name: 'Bow',
      duration: 1.8,
      tracks: {
        Chest: [
          [0, [0, 1, 0], 0],
          [0.45, [0, 1, 0], -0.2],
          [0.72, [0, 1, 0], -0.2],
          [1, [0, 1, 0], 0],
        ],
        'UpperArm.L': [
          [0, [1, 0, 0], 0],
          [0.45, [1, 0, 0], -1.05],
          [0.72, [1, 0, 0], -1.05],
          [1, [1, 0, 0], 0],
        ],
        'LowerArm.L': [
          [0, [0, 1, 0], 0],
          [0.45, [0, 1, 0], 0.48],
          [0.72, [0, 1, 0], 0.48],
          [1, [0, 1, 0], 0],
        ],
        'UpperArm.R': [
          [0, [1, 0, 0], 0],
          [0.45, [1, 0, 0], -1.22],
          [0.72, [1, 0, 0], -1.22],
          [1, [1, 0, 0], 0],
        ],
        'LowerArm.R': [
          [0, [0, 1, 0], 0],
          [0.45, [0, 1, 0], -1.18],
          [0.72, [0, 1, 0], -1.18],
          [1, [0, 1, 0], 0],
        ],
        Head: [
          [0, [0, 1, 0], 0],
          [0.45, [0, 1, 0], -0.18],
          [0.72, [0, 1, 0], -0.18],
          [1, [0, 1, 0], 0],
        ],
      },
    },
  ];
  const yaw = (angle) => [
    [0, [0, 1, 0], angle],
    [1, [0, 1, 0], angle],
  ];
  const guard = {
    Chest: yaw(0),
    Head: yaw(0),
    'UpperArm.L': yaw((2 * Math.PI) / 3),
    'LowerArm.L': yaw(0),
    'Hand.L': yaw((-2 * Math.PI) / 3),
  };
  const neutralLimbTracks = Object.fromEntries(
    [
      'UpperLeg.L',
      'UpperLeg.R',
      'LowerLeg.L',
      'LowerLeg.R',
      'Foot.L',
      'Foot.R',
      'UpperArm.R',
      'LowerArm.R',
    ].map((joint) => [joint, yaw(0)]),
  );
  const march = clips.find(({ name }) => name === 'March');
  const melee = clips.find(({ name }) => name === 'Melee');
  const thrust = {
    Chest: pitch([
      [0, 0],
      [0.35, -0.08],
      [0.65, 0.19],
      [1, 0],
    ]),
    'UpperArm.R': pitch([
      [0, 0],
      [0.35, -0.4],
      [0.65, -1.02],
      [1, 0],
    ]),
    'LowerArm.R': pitch([
      [0, 0],
      [0.35, -0.64],
      [0.65, 0.72],
      [1, 0],
    ]),
    'Hand.R': pitch([
      [0, 0],
      [0.35, 1.65],
      [0.65, 1.84],
      [1, 0],
    ]),
    'UpperLeg.L': pitch([
      [0, 0],
      [0.3, -0.04],
      [0.65, -0.26],
      [1, 0],
    ]),
    'LowerLeg.R': pitch([
      [0, 0],
      [0.45, 0.1],
      [0.65, 0.25],
      [1, 0],
    ]),
  };
  const shortSteps = Object.fromEntries(
    ['UpperLeg.L', 'UpperLeg.R', 'LowerLeg.L', 'LowerLeg.R', 'Foot.L', 'Foot.R'].map((joint) => [
      joint,
      march.tracks[joint].map(([time, axis, angle]) => [time, axis, angle * 0.48]),
    ]),
  );
  for (const clip of clips) clip.tracks['Hand.L'] = yaw(0);
  clips.push(
    { name: 'Thrust', duration: 1.35, tracks: thrust },
    { name: 'Guard', duration: 2.4, tracks: { ...neutralLimbTracks, ...guard } },
    {
      name: 'GuardMarch',
      duration: 1.0,
      tracks: { ...neutralLimbTracks, ...shortSteps, ...guard },
    },
    {
      name: 'GuardMelee',
      duration: 1.35,
      tracks: { ...neutralLimbTracks, ...melee.tracks, ...guard },
    },
    {
      name: 'GuardThrust',
      duration: 1.35,
      tracks: { ...neutralLimbTracks, ...thrust, ...guard },
    },
    {
      name: 'Hit',
      duration: 0.33,
      tracks: {
        Hips: pitch([
          [0, 0],
          [0.26, 0.11],
          [1, 0],
        ]),
        Spine: pitch([
          [0, 0],
          [0.24, 0.36],
          [0.62, 0.14],
          [1, 0],
        ]),
        Chest: roll([
          [0, 0],
          [0.28, -0.19],
          [0.65, -0.06],
          [1, 0],
        ]),
        Head: pitch([
          [0, 0],
          [0.35, -0.22],
          [1, 0],
        ]),
        'LowerLeg.R': pitch([
          [0, 0],
          [0.28, 0.4],
          [1, 0],
        ]),
        'LowerLeg.L': pitch([
          [0, 0],
          [0.22, 0.26],
          [1, 0],
        ]),
      },
    },
    {
      name: 'Block',
      duration: 0.27,
      tracks: {
        ...guard,
        Hips: pitch([
          [0, 0.03],
          [0.25, 0.1],
          [1, 0.03],
        ]),
        Chest: pitch([
          [0, 0],
          [0.22, 0.17],
          [1, 0],
        ]),
        'LowerArm.L': pitch([
          [0, 0],
          [0.25, -0.25],
          [1, 0],
        ]),
        'LowerLeg.L': pitch([
          [0, 0.12],
          [0.25, 0.33],
          [1, 0.12],
        ]),
      },
    },
    {
      name: 'Fall',
      duration: 0.53,
      tracks: {
        Hips: roll([
          [0, 0],
          [0.3, -0.11],
          [0.68, -0.23],
          [1, -0.18],
        ]),
        Spine: pitch([
          [0, 0],
          [0.27, 0.22],
          [0.7, 0.13],
          [1, 0.02],
        ]),
        Head: pitch([
          [0, 0],
          [0.38, 0.26],
          [0.74, 0.14],
          [1, 0.04],
        ]),
        'UpperLeg.L': pitch([
          [0, 0],
          [0.23, -0.32],
          [0.56, -0.44],
          [1, -0.15],
        ]),
        'UpperLeg.R': pitch([
          [0, 0],
          [0.3, -0.21],
          [0.68, -0.17],
          [1, -0.04],
        ]),
        'LowerLeg.L': pitch([
          [0, 0],
          [0.3, 0.79],
          [0.62, 0.34],
          [1, 0.21],
        ]),
        'LowerLeg.R': pitch([
          [0, 0],
          [0.26, 0.6],
          [0.72, 0.19],
          [1, 0.08],
        ]),
        'UpperArm.L': roll([
          [0, 0],
          [0.36, -0.57],
          [1, -0.39],
        ]),
        'UpperArm.R': roll([
          [0, 0],
          [0.48, 0.73],
          [1, 0.56],
        ]),
        'LowerArm.R': pitch([
          [0, 0],
          [0.41, -0.62],
          [1, -0.19],
        ]),
      },
    },
  );
  return clips.map((clip) => {
    const samplers = [],
      channels = [];
    for (const [joint, keys] of Object.entries(clip.tracks)) {
      const times = keys.map(([fraction]) => fraction * clip.duration);
      const rotations = keys.flatMap(([, axis, angle]) => quat(axis, angle));
      const sampler = samplers.length;
      samplers.push({
        input: store.accessor(new Float32Array(times), GL.FLOAT, 'SCALAR', undefined, true),
        output: store.accessor(new Float32Array(rotations), GL.FLOAT, 'VEC4'),
        interpolation: 'LINEAR',
      });
      channels.push({ sampler, target: { node: nodeByJoint.get(joint), path: 'rotation' } });
    }
    return {
      name: clip.name,
      samplers,
      channels,
      extras: {
        cyclic: ['Idle', 'March', 'Guard', 'GuardMarch'].includes(clip.name),
        durationSeconds: clip.duration,
      },
    };
  });
}

function makeGlb(faction, quality) {
  const high = quality === 'high';
  const store = new BinaryStore();
  const imageView = high ? store.add(makeAtlas(faction)) : null;
  const { materials, id: materialIds } = makeMaterials(faction, high, 0);
  const geometry = buildGeometry(high, materialIds);
  let lowPaletteView;
  if (!high) {
    const paletteMaterial = materials.length;
    materials.push({
      name: 'LowBodyPalette',
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: 1,
        roughnessFactor: 1,
        metallicRoughnessTexture: { index: 0, texCoord: 1 },
      },
    });
    const { merged, usedParts } = mergeLowBody(geometry.Body, materials, paletteMaterial);
    lowPaletteView = store.add(makeMetallicRoughnessPalette(usedParts, materials));
    geometry.Body = [merged];
  }
  const meshes = MESH_NAMES.map((name) => ({
    name,
    primitives: geometry[name].map((p) => encodePrimitive(store, p)).filter(Boolean),
    extras: { selectableEquipment: name !== 'Body', lod: quality },
  }));

  const nodes = [];
  const nodeByJoint = new Map();
  for (const [name, parent, translation] of JOINTS) {
    const index = nodes.length;
    nodes.push({ name, translation, rotation: [0, 0, 0, 1] });
    nodeByJoint.set(name, index);
    if (parent) (nodes[nodeByJoint.get(parent)].children ??= []).push(index);
  }
  const meshNodeIndices = [];
  MESH_NAMES.forEach((name, mesh) => {
    meshNodeIndices.push(nodes.length);
    nodes.push({
      name,
      mesh,
      skin: 0,
      extras: { role: name.toLowerCase(), defaultVisible: name === 'Body' },
    });
  });

  const inverseBind = [];
  for (const [name] of JOINTS) {
    const [x, y, z] = bindPosition.get(name);
    inverseBind.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1);
  }
  const inverseBindAccessor = store.accessor(new Float32Array(inverseBind), GL.FLOAT, 'MAT4');
  const animations = makeAnimations(store, nodeByJoint);
  const binary = store.finish();
  const gltf = {
    asset: {
      version: '2.0',
      generator: 'Shieldwall original procedural warrior generator',
      copyright: 'Original project-owned procedural asset',
    },
    scene: 0,
    scenes: [{ name: 'Warrior', nodes: [nodeByJoint.get('Root'), ...meshNodeIndices] }],
    nodes,
    meshes,
    materials,
    skins: [
      {
        name: 'WarriorRig',
        inverseBindMatrices: inverseBindAccessor,
        skeleton: nodeByJoint.get('Root'),
        joints: JOINTS.map(([name]) => nodeByJoint.get(name)),
      },
    ],
    animations,
    ...(high
      ? {
          images: [
            { name: `${faction}-procedural-atlas`, bufferView: imageView, mimeType: 'image/png' },
          ],
          samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
          textures: [{ name: 'WarriorAtlas', sampler: 0, source: 0 }],
        }
      : {
          images: [
            {
              name: `${faction}-low-body-metallic-roughness`,
              bufferView: lowPaletteView,
              mimeType: 'image/png',
            },
          ],
          samplers: [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }],
          textures: [{ name: 'LowBodyMetallicRoughness', sampler: 0, source: 0 }],
        }),
    accessors: store.accessors,
    bufferViews: store.bufferViews,
    buffers: [{ byteLength: binary.length }],
    extras: {
      shieldwall: {
        faction,
        quality,
        upAxis: 'Y',
        frontAxis: '+Z',
        heightMeters: 1.94,
        meshNames: MESH_NAMES,
        animationNames: animations.map((a) => a.name),
      },
    },
  };
  if (gltf.meshes.some((mesh) => !mesh.primitives.length))
    throw new Error('Every semantic mesh must contain geometry');
  if (new Set(gltf.meshes.map((mesh) => mesh.name)).size !== MESH_NAMES.length)
    throw new Error('Mesh names must be unique');
  return encodeGlb(gltf, binary);
}

function encodeGlb(gltf, binary) {
  let json = Buffer.from(JSON.stringify(gltf));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat([binary, Buffer.alloc((4 - (binary.length % 4)) % 4)]);
  const out = Buffer.alloc(12 + 8 + json.length + 8 + bin.length);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(json.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  json.copy(out, 20);
  const binHeader = 20 + json.length;
  out.writeUInt32LE(bin.length, binHeader);
  out.writeUInt32LE(0x004e4942, binHeader + 4);
  bin.copy(out, binHeader + 8);
  return out;
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const outputDirectory = resolve(projectRoot, 'public/assets');
await mkdir(outputDirectory, { recursive: true });
for (const faction of ['reed', 'hill']) {
  for (const quality of ['high', 'low']) {
    const file = resolve(outputDirectory, `warrior-${faction}-${quality}.glb`);
    const glb = makeGlb(faction, quality);
    await writeFile(file, glb);
    console.log(`wrote ${file} (${glb.length.toLocaleString()} bytes)`);
  }
}
