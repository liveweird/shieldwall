#!/usr/bin/env node

/**
 * Original procedural Shieldwall warrior asset generator.
 *
 * No third-party packages are used. The roster and optional preview use self-contained glTF 2.0
 * binary files with embedded procedural textures, one humanoid skin, modular
 * equipment meshes, and authored animation clips.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import measurements from '../../packages/simulation/src/equipmentMeasurements.json' with { type: 'json' };
import frankishMeasurements from '../../packages/simulation/src/frankishEquipmentMeasurements.json' with { type: 'json' };
import { sculptSpearmanClothing, spearmanClothingMaterials } from './norse-spearman-clothing.mjs';
import { sculptDistantWarrior } from './warrior-distance.mjs';
import { finishWarrior } from './norse-spearman-finish.mjs';
import { sculptSpearmanHead, spearmanHeadMaterials } from './norse-spearman-head.mjs';
import {
  paintFrankishShield,
  tailorFrankishInfantry,
  tintFrankishInfantry,
} from './frankish-infantry.mjs';

import { bowTracks } from './bow-pose.mjs';

const BOW_BRACE = 0.2;
const GL = { FLOAT: 5126, UNSIGNED_SHORT: 5123, ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963 };
const ART_REVISION = 'S22b';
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
  ['LowerArm.L', 'UpperArm.L', [-0.17, -0.252, 0]],
  ['Hand.L', 'LowerArm.L', [-0.17, -0.22, 0]],
  ['Shoulder.R', 'Chest', [0.27, 0.12, 0]],
  ['UpperArm.R', 'Shoulder.R', [0.07, -0.07, 0]],
  ['LowerArm.R', 'UpperArm.R', [0.17, -0.252, 0]],
  ['Hand.R', 'LowerArm.R', [0.17, -0.22, 0]],
  ['BowNock', 'Hand.L', [BOW_BRACE, 0, 0]],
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
  if (secondaryWeight === 1) {
    joint = secondaryJoint;
    secondaryWeight = 0;
  }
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
      p.indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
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
  const radii = Array.isArray(radius) ? radius : [radius, radius];
  const axis = norm3(sub3(to, from));
  const helper = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const sideA = norm3(cross3(axis, helper));
  const sideB = cross3(axis, sideA);
  const start = p.positions.length / 3;
  for (let ring = 0; ring < 2; ring++) {
    const c = ring ? to : from;
    const ringRadius = radii[ring];
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const normal = add3(mul3(sideA, Math.cos(angle)), mul3(sideB, Math.sin(angle)));
      vertex(
        p,
        add3(c, mul3(normal, ringRadius)),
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
            add3(c, mul3(offset, radii[reverse ? 0 : 1])),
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

function extrudedPolygon(p, points, depth, joint, secondaryJoint = null, secondaryWeight = 0) {
  const signedArea = points.reduce((area, [x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length];
    return area + x * nextY - y * nextX;
  }, 0);
  const outline = signedArea < 0 ? points.toReversed() : points;
  const front = depth / 2;
  for (const [z, normal, reverse] of [
    [front, [0, 0, 1], false],
    [-front, [0, 0, -1], true],
  ]) {
    const start = p.positions.length / 3;
    for (const [x, y] of outline)
      vertex(p, [x, y, z], normal, [x, y], joint, secondaryJoint, secondaryWeight);
    for (let i = 1; i < outline.length - 1; i++)
      p.indices.push(start, start + (reverse ? i + 1 : i), start + (reverse ? i : i + 1));
  }
  for (let i = 0; i < outline.length; i++) {
    const next = (i + 1) % outline.length;
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[next];
    const normal = norm3([y1 - y0, x0 - x1, 0]);
    const start = p.positions.length / 3;
    for (const position of [
      [x0, y0, front],
      [x0, y0, -front],
      [x1, y1, -front],
      [x1, y1, front],
    ])
      vertex(
        p,
        position,
        normal,
        [position[2] > 0 ? 1 : 0, position[1]],
        joint,
        secondaryJoint,
        secondaryWeight,
      );
    p.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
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

function shieldPaint(primitive, center, radius, points) {
  const first = primitive.positions.length / 3;
  const signedArea = points.reduce((area, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    return area + x * nextY - y * nextX;
  }, 0);
  for (const [x, y] of points)
    vertex(
      primitive,
      add3(center, [x * radius, y * radius, 0]),
      [0, 0, 1],
      [0.5 + x / 2, 0.5 + y / 2],
      'Hand.L',
    );
  for (let i = 1; i < points.length - 1; i++) {
    if (signedArea > 0) primitive.indices.push(first, first + i, first + i + 1);
    else primitive.indices.push(first, first + i + 1, first + i);
  }
}

function shieldRim(primitive, center, radius, segments) {
  const start = primitive.positions.length / 3;
  const profile = [
    [radius - 0.001, -0.009, 1, 0],
    [radius - 0.007, 0.014, 0.6, 0.8],
    [radius - 0.026, 0.017, 0, 1],
    [radius - 0.038, 0.003, -0.7, 0.7],
  ];
  for (const [r, z, radialNormal, frontNormal] of profile) {
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      vertex(
        primitive,
        add3(center, [x * r, y * r, z]),
        [x * radialNormal, y * radialNormal, frontNormal],
        [i / segments, z],
        'Hand.L',
      );
    }
  }
  for (let ring = 0; ring < profile.length - 1; ring++) {
    for (let i = 0; i < segments; i++) {
      const a = start + ring * (segments + 1) + i;
      const b = a + segments + 1;
      primitive.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
}

function cloakStrip(primitive, upper, lower, chestWeight, twoSided = false) {
  const start = primitive.positions.length / 3;
  const width = upper.length;
  for (const [row, points] of [upper, lower].entries()) {
    for (const [column, position] of points.entries()) {
      const across = sub3(points[Math.min(column + 1, width - 1)], points[Math.max(column - 1, 0)]);
      const down = sub3(lower[column], upper[column]);
      vertex(
        primitive,
        position,
        cross3(across, down),
        [column / (width - 1), row],
        'Chest',
        'Spine',
        1 - chestWeight[row],
      );
    }
  }
  for (let i = 0; i < width - 1; i++) {
    const top = start + i;
    const bottom = top + width;
    primitive.indices.push(top, top + 1, bottom, top + 1, bottom + 1, bottom);
    if (twoSided) primitive.indices.push(top, bottom, top + 1, top + 1, bottom, bottom + 1);
  }
}

function makeMaterials(faction, high, textureIndex, culture = 'norse') {
  const reed = faction === 'reed';
  const colors =
    culture === 'frankish'
      ? {
          cloth: reed ? [0.11, 0.23, 0.42, 1] : [0.24, 0.27, 0.14, 1],
          accent: reed ? [0.84, 0.56, 0.21, 1] : [0.83, 0.69, 0.42, 1],
          skin: [0.72, 0.48, 0.33, 1],
          leather: [0.2, 0.09, 0.035, 1],
          wood: reed ? [0.38, 0.2, 0.07, 1] : [0.31, 0.15, 0.05, 1],
          metal: [0.58, 0.61, 0.62, 1],
          fur: [0.38, 0.31, 0.22, 1],
          cloak: reed ? [0.052, 0.155, 0.29, 1] : [0.49, 0.105, 0.115, 1],
          shield: reed ? [0.09, 0.26, 0.43, 1] : [0.49, 0.105, 0.115, 1],
        }
      : {
          cloth: reed ? [0.095, 0.32, 0.35, 1] : [0.47, 0.115, 0.085, 1],
          accent: reed ? [0.86, 0.57, 0.18, 1] : [0.67, 0.69, 0.63, 1],
          skin: [0.72, 0.48, 0.33, 1],
          leather: [0.18, 0.08, 0.035, 1],
          wood: reed ? [0.35, 0.19, 0.065, 1] : [0.28, 0.13, 0.045, 1],
          metal: reed ? [0.48, 0.56, 0.58, 1] : [0.62, 0.65, 0.66, 1],
          fur: reed ? [0.34, 0.27, 0.18, 1] : [0.22, 0.18, 0.15, 1],
          cloak: reed ? [0.04, 0.16, 0.19, 1] : [0.31, 0.062, 0.047, 1],
          shield: reed ? [0.055, 0.26, 0.3, 1] : [0.38, 0.095, 0.065, 1],
        };
  const source = high
    ? [
        ['Cloth', 'cloth', 0.0, 0.82, true],
        ['Accent', 'accent', 0.0, 0.76, true],
        ['Skin', 'skin', 0.0, 0.92, false],
        ['Leather', 'leather', 0.0, 0.88, true],
        ['Wood', 'wood', 0.0, 0.78, true],
        ['Iron', 'metal', 0.38, 0.48, false],
        ['Fur', 'fur', 0.0, 1.0, true],
        ['Cloak', 'cloak', 0.0, 0.91, true],
      ]
    : [
        ['Cloth', 'cloth', 0.0, 0.88, false],
        ['Accent', 'accent', 0.0, 0.84, false],
        ['Skin', 'skin', 0.0, 0.94, false],
        ['LeatherWood', 'leather', 0.0, 0.9, false],
        ['Iron', 'metal', 0.38, 0.54, false],
        ['Cloak', 'cloak', 0.0, 0.92, false],
      ];
  source.push(['ShieldBoard', 'shield', 0, 0.82, high]);
  const materials = source.map(([name, key, metallic, roughness, textured]) => ({
    name,
    ...(name === 'Cloak' ? { doubleSided: true } : {}),
    pbrMetallicRoughness: {
      baseColorFactor: colors[key],
      metallicFactor: metallic,
      roughnessFactor: roughness,
      ...(textured
        ? { baseColorTexture: { index: name === 'ShieldBoard' ? 1 : textureIndex } }
        : {}),
    },
  }));
  return { materials, id: Object.fromEntries(materials.map((m, i) => [m.name, i])) };
}

// Ring normals follow the changing profile, and the weights blend near joints.
function skinRings(primitive, rings, joint, adjacentJoint, weights = []) {
  const start = primitive.positions.length / 3;
  const sides = rings[0].length;
  const stride = sides + 1;
  for (const [row, ring] of rings.entries()) {
    const before = rings[Math.max(0, row - 1)];
    const after = rings[Math.min(rings.length - 1, row + 1)];
    for (let column = 0; column <= sides; column++) {
      const index = column % sides;
      const around = sub3(ring[(index + 1) % sides], ring[(index + sides - 1) % sides]);
      const along = sub3(after[index], before[index]);
      vertex(
        primitive,
        ring[index],
        cross3(along, around),
        [column / sides, row / (rings.length - 1)],
        joint,
        adjacentJoint,
        weights[row] ?? 0,
      );
    }
    if (!row) continue;
    for (let column = 0; column < sides; column++) {
      const a = start + (row - 1) * stride + column;
      const b = a + stride;
      primitive.indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}

// Limb and boot sections are [center, half width, half depth, joint blend].
function limbLoft(primitive, sections, sides, joint, adjacentJoint = null, axisOverride) {
  const axis = axisOverride ?? norm3(sub3(sections.at(-1)[0], sections[0][0]));
  const across = norm3(cross3(axis, [0, 0, 1]));
  const front = cross3(across, axis);
  const rings = sections.map(([center, width, depth]) =>
    Array.from({ length: sides }, (_, column) => {
      const angle = (column / sides) * Math.PI * 2;
      return add3(
        center,
        add3(mul3(across, Math.cos(angle) * width), mul3(front, Math.sin(angle) * depth)),
      );
    }),
  );
  skinRings(
    primitive,
    rings,
    joint,
    adjacentJoint,
    sections.map((section) => section[3]),
  );
}

function makeLeaderCloak(group, high, frankish) {
  // A second layer falls beyond the infantry mantle, with a bright woven border
  // on both sides of the shoulder line and a longer wind-folded back panel.
  const cloak = [group('Cloak'), group('Accent'), group('Iron')];
  const count = high ? 48 : 16;
  const collar = (rx, rz, y) =>
    Array.from({ length: count }, (_, i) => {
      const a = (2 * Math.PI * i) / count;
      const c = Math.cos(a),
        s = Math.sin(a);
      const drape = Math.max(0, 1.45 - y);
      const pleat = (0.008 + 0.038 * drape) * Math.sin(12 * a + 3 * drape);
      return [
        (rx + pleat) * c,
        y + 0.54 * drape * Math.max(s, 0) ** 3 + 0.038 * c + 0.014 * Math.cos(a * 6),
        (rz + pleat) * s - 0.032,
      ];
    });
  const bottom = collar(0.503, 0.363, 1.134);
  const binding = collar(0.506, 0.365, 1.224);
  const rows = [
    bottom,
    binding,
    collar(0.49, 0.348, 1.312),
    collar(0.478, 0.333, 1.416),
    collar(0.457, 0.316, 1.472),
    collar(0.401, 0.289, 1.516),
    collar(0.29, 0.25, 1.558),
    collar(0.19, 0.174, 1.576),
  ];
  skinRings(cloak[0], rows.slice(1), 'Chest');
  skinRings(cloak[1], [bottom, binding], 'Chest');
  if (high) {
    // A continuous chevron weave follows the angled mantle hem.
    const stitch = (i, t) =>
      bottom[i].map((v, k) => (v * (1 - t) + binding[i][k] * t) * (k === 1 ? 1 : 1.012));
    for (let i = 0; i < count; i++) {
      tube(
        cloak[0],
        stitch(i, i % 2 ? 0.76 : 0.22),
        stitch((i + 1) % count, i % 2 ? 0.22 : 0.76),
        0.0045,
        'Chest',
        5,
      );
    }
  }
  const panel = (width, y, z, flare) =>
    Array.from({ length: count + 1 }, (_, i) => {
      const u = (i / count) * 2 - 1;
      return [
        width * u - 0.05 * flare,
        y + 0.14 * flare * u * u + 0.023 * Math.cos(13 * u),
        z + u * u * 0.158 + (0.023 + 0.018 * flare) * Math.cos(14 * u + flare),
      ];
    });
  const hem = frankish ? 0.206 : 0.287;
  const back = [
    panel(0.35, 1.514, -0.307, 0),
    panel(0.441, 1.222, -0.389, 0.25),
    panel(0.47, 0.76, -0.464, 0.63),
    panel(0.51, hem + 0.06, -0.542, 1),
    panel(0.51, hem, -0.545, 1),
  ];
  const weights = [1, 0.79, 0.48, 0.25, 0.25];
  for (let i = 1; i < back.length; i++)
    cloakStrip(cloak[i === 4 ? 1 : 0], back[i - 1], back[i], weights.slice(i - 1, i + 1), i === 4);
  for (const [part, r, z] of [
    [2, 0.088, 0.314],
    [1, 0.074, 0.333],
    [2, 0.041, 0.349],
  ]) {
    ellipsoid(cloak[part], [0.033, 1.388, z], [r, r, 0.022], 'Chest', high ? 20 : 8, high ? 8 : 4);
  }
  if (high) {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ellipsoid(
        cloak[2],
        [0.033 + 0.057 * Math.cos(a), 1.388 + 0.057 * Math.sin(a), 0.351],
        [0.008, 0.008, 0.007],
        'Chest',
        8,
        4,
      );
    }
    tube(cloak[2], [-0.043, 1.368, 0.371], [0.112, 1.408, 0.371], 0.006, 'Chest', 8);
  }
  return cloak;
}

function buildGeometry(high, mat, culture, faction) {
  const frankish = culture === 'frankish';
  const kit = frankish ? { ...measurements, ...frankishMeasurements } : measurements;
  const sides = high ? 12 : 6;
  const group = (name) => emptyPrimitive(mat[name]);
  const shield = [
    group('ShieldBoard'),
    group('Iron'),
    group(high ? 'Leather' : 'LeatherWood'),
    group('Accent'),
  ];
  const shieldRadius = kit.roundShield.diameterMeters / 2;
  const shieldBack = 0.08;
  const shieldFace = shieldBack + kit.roundShield.boardThicknessMeters;
  const shieldCenter = [-0.68, 1.16, shieldFace];
  const emblem = add3(shieldCenter, [0, 0, 0.002]);
  const rimSegments = high ? 32 : 12;
  tube(shield[0], [-0.68, 1.16, shieldBack], shieldCenter, shieldRadius, 'Hand.L', rimSegments);
  if (frankish) {
    paintFrankishShield(shieldPaint, shield[3], emblem, shieldRadius, faction);
  } else if (faction === 'reed') {
    // Broad leaves and seedheads stay legible on a shield viewed a few dozen pixels wide.
    for (const direction of [-1, 1]) {
      const leaf = [
        [0, -0.72],
        [0.42, -0.32],
        [0.69, -0.27],
        [0.58, -0.47],
        [0.19, -0.73],
      ];
      const stem = [
        [0, -0.77],
        [0.13, 0.22],
        [0.36, 0.49],
        [0.43, 0.48],
        [0.23, 0.17],
        [0.1, -0.77],
      ];
      const seed = [
        [0.35, 0.36],
        [0.3, 0.47],
        [0.44, 0.68],
        [0.55, 0.69],
        [0.58, 0.58],
        [0.47, 0.4],
      ];
      for (const shape of [leaf, stem, seed])
        shieldPaint(
          shield[3],
          emblem,
          shieldRadius,
          shape.map(([x, y]) => [direction * x, y]),
        );
    }
    shieldPaint(shield[3], emblem, shieldRadius, [
      [-0.09, -0.73],
      [0.09, -0.73],
      [0.13, 0.61],
      [-0.1, 0.61],
    ]);
    shieldPaint(shield[3], emblem, shieldRadius, [
      [-0.15, 0.39],
      [0.14, 0.39],
      [0.14, 0.69],
      [0.04, 0.8],
      [-0.07, 0.79],
      [-0.17, 0.64],
    ]);
  } else {
    for (const height of [-0.34, 0.15]) {
      for (const direction of [-1, 1]) {
        const half = [
          [0, height + 0.38],
          [0.72, height - 0.13],
          [0.72, height - 0.3],
          [0, height + 0.18],
        ];
        shieldPaint(
          shield[3],
          emblem,
          shieldRadius,
          half.map(([x, y]) => [x * direction, y]),
        );
      }
    }
  }
  ellipsoid(
    shield[1],
    add3(shieldCenter, [0, 0, 0.014]),
    [0.101, 0.101, 0.056],
    'Hand.L',
    sides,
    high ? 6 : 3,
  );
  shieldRim(shield[1], shieldCenter, shieldRadius, rimSegments);
  tube(shield[2], [-0.68, 1.04, 0], [-0.68, 1.28, 0], 0.022, 'Hand.L', sides);
  for (const y of [1.045, 1.275]) {
    tube(shield[2], [-0.68, y, -0.015], [-0.68, y, shieldBack], 0.025, 'Hand.L', sides);
  }
  if (high) {
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const radius = shieldRadius - 0.057;
      ellipsoid(
        shield[1],
        add3(shieldCenter, [radius * Math.cos(angle), radius * Math.sin(angle), 0.006]),
        [0.012, 0.012, 0.009],
        'Hand.L',
        6,
        3,
      );
    }
  }

  const gripY = bindPosition.get('Hand.R')[1];
  for (const part of shield)
    for (let i = 1; i < part.positions.length; i += 3) part.positions[i] -= 0.132;
  const spear = [group(high ? 'Wood' : 'LeatherWood'), group('Iron')];
  const spearTip = gripY + kit.spear.reachMeters;
  const spearHead = kit.spear.headLengthMeters;
  tube(
    spear[0],
    [0.68, spearTip - kit.spear.lengthMeters, 0],
    [0.68, spearTip - spearHead, 0],
    0.018,
    'Hand.R',
    sides,
  );
  wedge(spear[1], [0.68, spearTip - spearHead / 2, 0], [0.105, spearHead, 0.045], 'Hand.R');
  tube(
    spear[1],
    [0.68, spearTip - spearHead, 0],
    [0.68, spearTip - spearHead + 0.075, 0],
    [0.028, 0.022],
    'Hand.R',
    sides,
  );

  const sword = [group('Iron'), group(high ? 'Leather' : 'LeatherWood')];
  const swordTip = gripY + kit.sword.reachMeters;
  const swordBlade = kit.sword.headLengthMeters - 0.12;
  box(sword[0], [0.68, gripY + swordBlade / 2, 0.02], [0.065, swordBlade, 0.028], 'Hand.R');
  wedge(sword[0], [0.68, swordTip - 0.06, 0.02], [0.065, 0.12, 0.028], 'Hand.R');
  tube(
    sword[1],
    [0.68, swordTip - kit.sword.lengthMeters, 0.02],
    [0.68, gripY, 0.02],
    0.027,
    'Hand.R',
    sides,
  );
  tube(
    sword[0],
    [frankish ? 0.545 : 0.57, gripY, 0.02],
    [frankish ? 0.815 : 0.79, gripY, 0.02],
    frankish ? 0.015 : 0.018,
    'Hand.R',
    sides,
  );
  const swordButt = swordTip - kit.sword.lengthMeters;
  ellipsoid(
    sword[0],
    [0.68, swordButt + 0.026, 0.02],
    frankish ? [0.06, 0.026, 0.042] : [0.045, 0.026, 0.038],
    'Hand.R',
    sides,
    high ? 4 : 3,
  );
  for (const y of [swordButt + 0.075, swordButt + 0.135])
    tube(sword[0], [0.68, y, 0.02], [0.68, y + 0.012, 0.02], 0.03, 'Hand.R', sides);

  const dagger = [group('Iron'), group(high ? 'Wood' : 'LeatherWood')];
  const daggerTip = gripY + measurements.dagger.reachMeters;
  const daggerHeel = daggerTip - measurements.dagger.headLengthMeters;
  extrudedPolygon(
    dagger[0],
    [
      [0.658, daggerHeel],
      [0.654, daggerTip - 0.075],
      [0.69, daggerTip],
      [0.706, daggerTip - 0.096],
      [0.702, daggerHeel],
    ],
    0.023,
    'Hand.R',
  );
  tube(
    dagger[1],
    [0.68, daggerTip - measurements.dagger.lengthMeters, 0],
    [0.68, daggerHeel, 0],
    0.024,
    'Hand.R',
    sides,
  );

  const axe = [group(high ? 'Wood' : 'LeatherWood'), group('Iron')];
  const axeButt = gripY - 0.1;
  const axeTop = axeButt + measurements.axe.lengthMeters;
  const axeEdge = axeTop - measurements.axe.headLengthMeters;
  tube(axe[0], [0.68, axeButt, -0.015], [0.68, axeTop, -0.015], 0.025, 'Hand.R', sides);
  extrudedPolygon(
    axe[1],
    [
      [0.856, axeTop - 0.07],
      [0.904, axeEdge],
      [0.953, axeEdge + 0.018],
      [0.977, axeEdge + 0.072],
      [0.978, axeTop],
      [0.788, axeTop - 0.017],
      [0.654, axeTop - 0.006],
      [0.654, axeTop - 0.061],
      [0.777, axeTop - 0.054],
    ],
    0.046,
    'Hand.R',
  );
  tube(
    axe[1],
    [0.68, axeEdge + 0.018, -0.015],
    [0.68, axeTop - 0.018, -0.015],
    0.034,
    'Hand.R',
    sides,
  );

  // A thin polished bevel and binding separate the edge from the haft.
  if (high) {
    const blade = group('SpearIronEdge');
    axe.push(blade);
    extrudedPolygon(
      blade,
      [
        [0.903, axeEdge],
        [0.946, axeEdge + 0.065],
        [0.948, axeTop - 0.007],
        [0.978, axeTop],
        [0.98, axeEdge + 0.069],
        [0.954, axeEdge + 0.018],
      ],
      0.048,
      'Hand.R',
    );
    for (let i = 0; i < 5; i++) {
      const y = axeEdge - i * 0.018;
      tube(axe[0], [0.68, y, -0.015], [0.68, y + 0.012, -0.015], 0.029, 'Hand.R', sides);
    }
  }
  const bow = [group(high ? 'Wood' : 'LeatherWood'), group(high ? 'Leather' : 'LeatherWood')];
  const bowHalfLength = measurements.selfBow.lengthMeters / 2;
  const bowGrip = bindPosition.get('Hand.L');
  // A single plane through the grip, both tips and the taut string.
  const crown = 0.046;
  const mid = Math.sqrt((bowHalfLength * 0.55) ** 2 - crown ** 2);
  const tip = mid + Math.sqrt((bowHalfLength * 0.45) ** 2 - (BOW_BRACE - crown) ** 2);
  const bowPoints = [
    [BOW_BRACE, tip],
    [crown, mid],
    [0, 0],
    [crown, -mid],
    [BOW_BRACE, -tip],
  ].map(([x, y]) => add3(bowGrip, [x, y, 0]));
  const bowRadii = [0.012, 0.019, 0.024, 0.019, 0.012];
  for (let i = 0; i < bowPoints.length - 1; i++)
    tube(bow[0], bowPoints[i], bowPoints[i + 1], bowRadii.slice(i, i + 2), 'Hand.L', sides);
  for (const end of [bowPoints[0], bowPoints.at(-1)]) {
    // Split the cord at its nocking point. Only the centre ring follows the fingers.
    tube(bow[1], end, bindPosition.get('BowNock'), 0.005, 'Hand.L', 4, false);
    const joints = bow[1].joints;
    for (let i = joints.length - 5 * 4; i < joints.length; i += 4)
      joints[i] = jointIndex.get('BowNock');
  }
  tube(
    bow[1],
    [bowGrip[0], bowGrip[1] - 0.09, bowGrip[2]],
    [bowGrip[0], bowGrip[1] + 0.09, bowGrip[2]],
    0.031,
    'Hand.L',
    sides,
  );

  const quiver = [
    group(high ? 'Leather' : 'LeatherWood'),
    group(high ? 'Wood' : 'LeatherWood'),
    group(high ? 'Fur' : 'Accent'),
  ];
  const quiverBottom = [0.18, 0.98, -0.36];
  const quiverMouth = [0.32, 1.67, -0.315];
  const quiverAxis = norm3(sub3(quiverMouth, quiverBottom));
  const acrossQuiver = cross3(quiverAxis, [0, 0, 1]);
  tube(quiver[0], quiverBottom, quiverMouth, 0.075, 'Chest', sides);
  tube(
    quiver[0],
    add3(quiverMouth, mul3(quiverAxis, -0.025)),
    add3(quiverMouth, mul3(quiverAxis, 0.025)),
    0.09,
    'Chest',
    sides,
  );
  if (high) tube(quiver[0], [-0.16, 1.46, -0.2], [0.25, 1.08, -0.205], 0.018, 'Chest', 8);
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

  const cloak = makeLeaderCloak(group, high, frankish);
  return {
    Body: [],
    Shield: shield,
    Spear: spear,
    Sword: sword,
    Dagger: dagger,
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
function makeAtlas() {
  const width = 64,
    height = 64;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4);
    row[0] = 0;
    for (let x = 0; x < width; x++) {
      const grain = ((x * 17 + y * 31 + (x ^ y) * 7) % 19) - 9;
      const base = [229, 225, 222];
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

function makeShieldGrain() {
  const width = 128;
  const rows = [];
  for (let y = 0; y < width; y++) {
    const row = Buffer.alloc(1 + width * 4);
    for (let x = 0; x < width; x++) {
      const plank = Math.floor(x / 22);
      const brightness = [233, 222, 243, 229, 239, 222][plank];
      const seam = x % 22 === 0 ? 53 : x % 22 === 1 ? 18 : 0;
      const warp = Math.sin(y / 23 + plank) * 1.2;
      const grain = 7 * Math.sin((x + warp) * 2.45) + 4 * Math.sin(x * 1.95 + y * 0.16);
      const edgeWear = 17 * Math.max(0, Math.hypot(x - 64, y - 64) / 55 - 0.8);
      const value = Math.round(brightness - seam + grain + edgeWear);
      row.set([value, value, value, 255], 1 + x * 4);
    }
    rows.push(row);
  }
  return encodeRgbaPng(width, width, rows);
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

// Preserve the sculpt's semantic vertex ranges through material packing.
// A range can be fitted or omitted independently without splitting draw calls.
function region(primitive, name) {
  const start = primitive.positions.length / 3;
  return () => {
    primitive.regions ??= [];
    primitive.regions.push({ name, start, count: primitive.positions.length / 3 - start });
  };
}

function copyRegions(target, source, offset, material) {
  for (const range of source.regions ?? []) {
    target.regions ??= [];
    target.regions.push({
      ...range,
      start: offset + range.start,
      tint: material.pbrMetallicRoughness.baseColorFactor.slice(0, 3),
    });
  }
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
    copyRegions(merged, part, vertexStart, sourceMaterial);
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

function makeAnimations(store, nodeByJoint, fitClip = undefined) {
  const pitch = (keys) => keys.map(([time, angle]) => [time, [1, 0, 0], angle]);
  const roll = (keys) => keys.map(([time, angle]) => [time, [0, 0, 1], angle]);
  const hold = (axis, angle) => [
    [0, axis, angle],
    [1, axis, angle],
  ];
  const yaw = (angle) => hold([0, 1, 0], angle);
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
        'UpperArm.L': yaw(1.45),
        'LowerArm.L': yaw(0.57),
        'Hand.L': yaw(-2.01),
        'UpperArm.R': hold([-0.055, -1, -0.12], 1.04),
        'LowerArm.R': yaw(-0.72),
        'Hand.R': yaw(0.95),
        'UpperLeg.L': hold([-0.17, 0, -0.12], 0.209),
        'UpperLeg.R': hold([0.075, 0, 0.135], 0.155),
        'LowerLeg.L': hold([1, 0, 0], 0.21),
        'Foot.L': hold([-0.04, 0, 0.12], 0.126),
        'Foot.R': hold([-0.075, 0, -0.135], 0.155),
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
      tracks: bowTracks(bindPosition, BOW_BRACE),
    },
  ];
  // Keep the staggered stance when the archer starts drawing.
  const bowClip = clips.find((clip) => clip.name === 'Bow');
  for (const [joint, keys] of Object.entries(clips[0].tracks)) {
    if (joint.includes('Leg.') || joint.startsWith('Foot.')) bowClip.tracks[joint] = keys;
  }
  // Brace over a bent lead knee. Let the rear foot turn out under the hip.
  const guard = {
    Chest: hold([0.38, 1, 0.12], 0.205),
    Head: hold([-0.44, -1, 0.09], 0.26),
    'UpperArm.L': yaw(1.33),
    'LowerArm.L': yaw(0.58),
    'Hand.L': yaw(-1.96),
  };
  const neutralLimbTracks = {
    'UpperLeg.L': hold([-0.44, 0, -0.24], 0.501),
    'UpperLeg.R': hold([0.048, 0, 0.255], 0.26),
    'LowerLeg.L': hold([1, 0, 0], 0.435),
    'LowerLeg.R': hold([1, 0, 0], 0.27),
    'Foot.L': hold([-0.055, 0, 0.21], 0.217),
    'Foot.R': hold([-0.318, 0, -0.22], 0.387),
    'UpperArm.R': hold([0.09, -1, -0.43], 0.48),
    'LowerArm.R': hold([0.33, -1, 0.02], 0.67),
  };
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
  const marchingGuard = { ...guard };
  {
    for (const [side, sign] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const thigh = 'UpperLeg.' + side;
      shortSteps[thigh] = shortSteps[thigh].map(([time, , angle]) => {
        const stride = angle - 0.09;
        return [time, [stride, 0, sign * 0.128], Math.hypot(stride, 0.128)];
      });
      const foot = 'Foot.' + side;
      shortSteps[foot] = shortSteps[foot].map(([time, , angle]) => [
        time,
        [angle, 0, -sign * 0.128],
        Math.hypot(angle, 0.128),
      ]);
    }
    marchingGuard.Chest = [
      [0, [0.38, 1, 0.12], 0.205],
      [0.25, [0.38, 1, 0.08], 0.27],
      [0.75, [0.38, 1, 0.19], 0.14],
      [1, [0.38, 1, 0.12], 0.205],
    ];
  }
  for (const clip of clips) clip.tracks['Hand.L'] ??= yaw(0);
  clips.push(
    { name: 'Thrust', duration: 1.35, tracks: thrust },
    { name: 'Guard', duration: 2.4, tracks: { ...neutralLimbTracks, ...guard } },
    {
      name: 'GuardMarch',
      duration: 1.0,
      tracks: { ...neutralLimbTracks, ...shortSteps, ...marchingGuard },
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
        Head: [
          [0, [0, 1, 0], 0],
          [0.38, [1, 0, 0], 0.27],
          [0.74, [0, 1, 0], -0.8],
          [1, [0, 1, 0], -0.68],
        ],
        'UpperLeg.L': pitch([
          [0, 0],
          [0.23, -0.47],
          [0.56, -0.88],
          [1, -0.61],
        ]),
        'UpperLeg.R': pitch([
          [0, 0],
          [0.3, -0.21],
          [0.68, -0.17],
          [1, -0.04],
        ]),
        'LowerLeg.L': pitch([
          [0, 0],
          [0.3, 1.08],
          [0.62, 1.42],
          [1, 1.24],
        ]),
        'LowerLeg.R': pitch([
          [0, 0],
          [0.26, 0.6],
          [0.72, 0.19],
          [1, 0.08],
        ]),
        'UpperArm.L': roll([
          [0, 0],
          [0.36, -0.73],
          [1, -1.03],
        ]),
        'UpperArm.R': roll([
          [0, 0],
          [0.48, 0.65],
          [1, 0.21],
        ]),
        'LowerArm.R': pitch([
          [0, 0],
          [0.41, -0.94],
          [1, -0.47],
        ]),
      },
    },
  );
  return clips.map((clip) => {
    fitClip?.(clip);
    const samplers = [],
      channels = [];
    for (const [joint, keys] of Object.entries(clip.tracks)) {
      const times = keys.map(([fraction]) => fraction * clip.duration);
      const position = joint === 'BowNock';
      const values = keys.flatMap(([, axis, angle]) => (position ? axis : quat(axis, angle)));
      const sampler = samplers.length;
      samplers.push({
        input: store.accessor(new Float32Array(times), GL.FLOAT, 'SCALAR', undefined, true),
        output: store.accessor(new Float32Array(values), GL.FLOAT, position ? 'VEC3' : 'VEC4'),
        interpolation: 'LINEAR',
      });
      channels.push({
        sampler,
        target: { node: nodeByJoint.get(joint), path: position ? 'translation' : 'rotation' },
      });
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

function detailShield(geometry, ids, { culture, faction, center: fittedCenter }) {
  const [board, , grip, paint] = geometry.Shield;
  const { roundShield } = culture === 'frankish' ? frankishMeasurements : measurements;
  const radius = roundShield.diameterMeters / 2;
  const z = 0.08 + roundShield.boardThicknessMeters;
  const center = fittedCenter ?? [-0.68, 1.028, z];
  const rim = emptyPrimitive(ids.Iron);
  const fitting = emptyPrimitive(ids.SpearIronDark);
  const boss = emptyPrimitive(ids.SpearIronEdge);
  const emblem = faction === 'reed' ? emptyPrimitive(paint.material) : paint;
  geometry.Shield = [board, rim, grip, emblem, fitting, boss];
  shieldRim(rim, center, radius, 80);
  const stud = (r, a, h) => add3(center, [r * Math.cos(a), r * Math.sin(a), h]);
  for (let i = 0; i < 20; i++) {
    const a = (2 * Math.PI * i) / 20;
    ellipsoid(fitting, stud(radius - 0.019, a, 0.017), [0.012, 0.012, 0.004], 'Hand.L', 6, 3);
    ellipsoid(rim, stud(radius - 0.019, a, 0.021), [0.008, 0.008, 0.007], 'Hand.L', 7, 4);
  }
  tube(fitting, center, add3(center, [0, 0, 0.012]), 0.112, 'Hand.L', 48);
  tube(rim, add3(center, [0, 0, 0.011]), add3(center, [0, 0, 0.017]), 0.103, 'Hand.L', 48);
  ellipsoid(boss, add3(center, [0, 0, 0.016]), [0.086, 0.086, 0.078], 'Hand.L', 32, 14);
  for (let i = 0; i < 8; i++) {
    ellipsoid(
      fitting,
      stud(0.095, (i * Math.PI) / 4, 0.018),
      [0.005, 0.005, 0.003],
      'Hand.L',
      8,
      4,
    );
  }
  if (faction !== 'reed') return;
  // Follow the grain with three brush-shaped ears and long curved leaves.
  const mark = add3(center, [0, 0, 0.002]);
  for (const sign of [-1, 0, 1]) {
    const stroke = (centerline, halfWidth) => {
      const point = (t, side) => {
        const [x, y] = centerline(t);
        const [x1, y1] = centerline(t + 0.001);
        const w = (side * halfWidth(t)) / Math.hypot(x1 - x, y1 - y);
        return [x + w * (y1 - y), y - w * (x1 - x)];
      };
      for (let i = 0; i < 20; i++) {
        const a = i / 20,
          b = (i + 1) / 20;
        shieldPaint(emblem, mark, radius, [point(a, -1), point(a, 1), point(b, 1), point(b, -1)]);
      }
    };
    stroke(
      (t) => [sign * (0.058 + 0.45 * t * t), -0.91 + (sign ? 1.52 : 1.75) * t],
      () => 0.019,
    );
    stroke(
      (t) => [sign * (0.328 + 0.237 * t), sign ? 0.31 + 0.373 * t : 0.381 + 0.407 * t],
      (t) => 0.078 * (0.19 + 0.81 * Math.sin(t * Math.PI) ** 0.36),
    );
    if (sign)
      stroke(
        (t) => [sign * (0.098 + 0.568 * t * t), -0.88 + 1.23 * t - 0.895 * t * t + 0.266 * t ** 3],
        (t) => 0.063 * Math.sin(t * Math.PI) ** 0.84 + 0.005,
      );
  }
}

// Match the ivory stepped cross on the Hill spearman's shield. Build one
// quadrant in board radii, then reflect it around the boss.
function hillCross(paint, front, radius) {
  const corner = [
    [0, 0.81],
    [0.205, 0.81],
    [0.205, 0.505],
    [0.505, 0.505],
    [0.505, 0.205],
    [0.81, 0.205],
    [0.81, 0],
  ];
  const inset = corner.map(([x, y]) => [Math.max(0, x - 0.139), Math.max(0, y - 0.139)]);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      for (let i = 1; i < corner.length; i++) {
        const strip = [corner[i - 1], corner[i], inset[i], inset[i - 1]];
        shieldPaint(
          paint,
          [0, 0, front + 0.002],
          radius,
          strip.map(([x, y]) => [sx * x, sy * y]),
        );
      }
    }
}

// Grip-relative shield for the imported axemen. Share the rim, boss,
// rivets and emblem with the detailed roster asset, and bake the board and
// hardware finishes into vertex colors so the shield draws as one primitive.
function makeFittedShield(faction) {
  const { boardThicknessMeters, diameterMeters } = measurements.roundShield;
  const front = 0.105;
  const back = front - boardThicknessMeters;
  const radius = diameterMeters / 2;
  const board = emptyPrimitive(0);
  const grip = emptyPrimitive(2);
  const paint = emptyPrimitive(3);
  const geometry = { Shield: [board, null, grip, paint] };

  const boardColor = faction === 'hill' ? [0.158, 0.029, 0.025] : [0.036, 0.119, 0.128];
  const segments = 80;
  tube(board, [0, 0, back], [0, 0, front], radius, 'Hand.L', segments, false);
  board.colors = [];
  for (let i = 0; i < board.positions.length / 3; i++) board.colors.push(...mul3(boardColor, 0.69));
  for (const [depth, facing] of [
    [back, -1],
    [front, 1],
  ]) {
    // Sample thin strips along the grain and duplicate the seven plank edges.
    // The face outlines use the same angular samples as the cylindrical edge.
    const plankSizes = [4, 5, 7, 8, 7, 5, 4];
    let slice = 0;
    for (const [plank, slices] of plankSizes.entries()) {
      const start = board.positions.length / 3;
      const plankTint = 0.97 + 0.065 * Math.sin(4 * plank);
      for (let i = 0; i <= slices; i++) {
        const angle = (Math.PI * (slice + i)) / (segments / 2);
        const x = -radius * Math.cos(angle);
        const y = radius * Math.sin(angle);
        const seam = i === 0 || i === slices ? 0.74 : 1;
        const grain = 1 + 0.055 * Math.sin((slice + i) * 9.91);
        for (const sign of [-1, 1]) {
          vertex(board, [x, sign * y, depth], [0, 0, facing], [0, 0], 'Hand.L');
          const color = facing === 1 ? boardColor : [0.082, 0.047, 0.025];
          board.colors.push(...mul3(color, plankTint * seam * grain));
        }
      }
      for (let i = 0; i < slices; i++) {
        const a = start + i * 2;
        if (slice + i > 0) {
          if (facing === 1) board.indices.push(a, a + 2, a + 1);
          else board.indices.push(a, a + 1, a + 2);
        }
        if (slice + i + 1 < segments / 2) {
          if (facing === 1) board.indices.push(a + 1, a + 2, a + 3);
          else board.indices.push(a + 1, a + 3, a + 2);
        }
      }
      slice += slices;
    }
  }
  tube(grip, [0, -0.115, 0], [0, 0.115, 0], 0.017, 'Hand.L', 12);
  for (const y of [-0.105, 0.105]) tube(grip, [0, y, -0.009], [0, y, back], 0.018, 'Hand.L', 12);

  if (faction === 'hill') hillCross(paint, front, radius);
  detailShield(
    geometry,
    { Iron: 1, SpearIronDark: 4, SpearIronEdge: 5 },
    { culture: 'norse', faction, center: [0, 0, front] },
  );
  const palette = [
    boardColor,
    [0.21, 0.21, 0.2],
    [0.12, 0.06, 0.03],
    faction === 'hill' ? [0.607, 0.422, 0.252] : [0.72, 0.43, 0.115],
    [0.12, 0.122, 0.117],
    [0.24, 0.239, 0.224],
  ];
  // Keep the back of the domed boss inside the board, clear of the grip.
  if (faction === 'hill') {
    const boss = geometry.Shield[5];
    for (let i = 2; i < boss.positions.length; i += 3) {
      if (boss.positions[i] < front) boss.positions[i] = front + (boss.positions[i] - front) * 0.08;
    }
  }
  const merged = emptyPrimitive(2);
  merged.colors = [];
  for (const part of geometry.Shield) {
    const offset = merged.positions.length / 3;
    for (const attribute of ['positions', 'normals', 'uvs', 'joints', 'weights'])
      merged[attribute].push(...part[attribute]);
    merged.indices.push(...part.indices.map((index) => index + offset));
    if (part.colors) merged.colors.push(...part.colors);
    else {
      const color = palette[part.material];
      for (let i = 0; i < part.positions.length; i += 3) {
        const [x, y, z] = part.positions.slice(i, i + 3);
        const wear = 0.94 + 0.05 * Math.sin(x * 97 + y * 127 + z * 47);
        merged.colors.push(...mul3(color, wear));
      }
    }
  }
  return merged;
}

// Pack surface tint and baked occlusion together. Hard metal, wool and skin
// retain their different light responses without a draw call per facial feature.
function packDetailedBody(parts, materials) {
  const packed = new Map();
  for (const part of parts) {
    if (!part.indices.length) continue;
    const material = materials[part.material],
      pbr = material.pbrMetallicRoughness;
    const family =
      pbr.metallicFactor > 0
        ? 'Hardware'
        : pbr.baseColorTexture
          ? material.doubleSided
            ? 'Mantle'
            : 'Fabric'
          : 'Complexion';
    if (!packed.has(family)) {
      const target = emptyPrimitive(materials.length);
      target.colors = [];
      packed.set(family, target);
      materials.push({
        name: family,
        doubleSided: !!material.doubleSided,
        pbrMetallicRoughness: { ...pbr, baseColorFactor: [1, 1, 1, 1] },
      });
    }
    const target = packed.get(family);
    const start = target.positions.length / 3;
    copyRegions(target, part, start, material);
    for (const attribute of ['positions', 'normals', 'uvs', 'joints', 'weights']) {
      for (const value of part[attribute]) target[attribute].push(value);
    }
    for (const index of part.indices) target.indices.push(start + index);
    for (const [index, value] of part.colors.entries())
      target.colors.push(value * pbr.baseColorFactor[index % 3]);
  }
  return [...packed.values()];
}

function makeBody(materials, materialIds, style) {
  const sculptMaterials = style.high
    ? { ...spearmanClothingMaterials, ...spearmanHeadMaterials }
    : {};
  for (const [name, material] of Object.entries(sculptMaterials)) {
    materialIds[name] = materials.length;
    materials.push({
      name,
      ...(material.doubleSided ? { doubleSided: true } : {}),
      pbrMetallicRoughness: {
        baseColorFactor: [...material.color, 1],
        roughnessFactor: material.roughness ?? 0.88,
        metallicFactor: material.metallic ?? 0,
        ...(material.texture ? { baseColorTexture: { index: 0 } } : {}),
      },
    });
  }
  const bodyParts = new Map();
  const part = (name) => {
    if (!bodyParts.has(name)) bodyParts.set(name, emptyPrimitive(materialIds[name]));
    return bodyParts.get(name);
  };
  const helpers = { vertex, ellipsoid, tube, skinRings, limbLoft, box, region };
  if (!style.high) {
    ['Cloth', 'Skin', 'LeatherWood', 'Iron'].forEach(part);
    sculptDistantWarrior(part, helpers, style);
  } else {
    sculptSpearmanClothing(part, helpers);
    sculptSpearmanHead(part, helpers, style);
  }
  if (style.culture === 'frankish') {
    tailorFrankishInfantry([...bodyParts.values()], part, helpers, style);
  }
  return [...bodyParts.values()];
}

function makeGlb(faction, quality, culture = 'norse', spearmanPreview = false) {
  const high = quality === 'high';
  const artRevision = spearmanPreview ? `${ART_REVISION}-spearman-preview` : ART_REVISION;
  const store = new BinaryStore();
  const imageView = high ? store.add(makeAtlas()) : null;
  const shieldView = high ? store.add(makeShieldGrain()) : null;
  const { materials, id: materialIds } = makeMaterials(faction, high, 0, culture);
  const style = { high, culture, faction };
  const body = makeBody(materials, materialIds, style);
  const geometry = buildGeometry(high, materialIds, culture, faction);
  geometry.Body = body;
  if (high) detailShield(geometry, materialIds, style);
  finishWarrior(geometry, materials, JOINTS, style);
  if (culture === 'frankish') tintFrankishInfantry(materials, faction);
  if (high) geometry.Body = packDetailedBody(geometry.Body, materials);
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
  const meshNames =
    culture === 'norse' && !spearmanPreview ? [...MESH_NAMES, 'Dagger'] : MESH_NAMES;
  const meshes = meshNames.map((name) => ({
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
  const appearance = {
    culture,
    faction,
    surfaces: Object.fromEntries(
      geometry.Body.filter((p) => p.regions).map((p) => [materials[p.material].name, p.regions]),
    ),
  };
  const meshNodeIndices = [];
  meshNames.forEach((name, mesh) => {
    meshNodeIndices.push(nodes.length);
    nodes.push({
      name,
      mesh,
      skin: 0,
      extras: {
        role: name.toLowerCase(),
        defaultVisible: name === 'Body',
        ...(name === 'Body' ? { appearance } : {}),
      },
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
      generator: `Shieldwall original procedural warrior generator (${artRevision})`,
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
            {
              name: `${culture === 'frankish' ? 'frankish-' : ''}${faction}-procedural-atlas`,
              bufferView: imageView,
              mimeType: 'image/png',
            },
            { name: 'shield-board-grain', bufferView: shieldView, mimeType: 'image/png' },
          ],
          samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
          textures: [
            { name: 'WarriorAtlas', sampler: 0, source: 0 },
            { name: 'ShieldBoardGrain', sampler: 0, source: 1 },
          ],
        }
      : {
          images: [
            {
              name: `${culture === 'frankish' ? 'frankish-' : ''}${faction}-low-body-metallic-roughness`,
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
        artRevision,
        ...(culture === 'frankish' ? { culture } : {}),
        faction,
        quality,
        upAxis: 'Y',
        frontAxis: '+Z',
        heightMeters: 1.94,
        meshNames,
        animationNames: animations.map((a) => a.name),
      },
    },
  };
  if (gltf.meshes.some((mesh) => !mesh.primitives.length))
    throw new Error('Every semantic mesh must contain geometry');
  if (new Set(gltf.meshes.map((mesh) => mesh.name)).size !== meshNames.length)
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
async function writeWarrior(filename, glb) {
  const file = resolve(outputDirectory, filename);
  await writeFile(file, glb);
  console.log(`wrote ${file} (${glb.length.toLocaleString()} bytes)`);
}

export {
  BinaryStore,
  JOINTS,
  box,
  ellipsoid,
  emptyPrimitive,
  encodeGlb,
  encodePrimitive,
  makeAnimations,
  makeFittedShield,
  tube,
  wedge,
};

if (import.meta.main) {
  await mkdir(outputDirectory, { recursive: true });
  const frankishOnly = process.argv.includes('--frankish-only');
  if (!process.argv.includes('--spearman-preview')) {
    for (const culture of frankishOnly ? ['frankish'] : ['norse', 'frankish']) {
      for (const faction of ['reed', 'hill']) {
        for (const quality of ['high', 'low']) {
          const prefix = culture === 'norse' ? 'warrior' : 'warrior-frankish';
          await writeWarrior(
            `${prefix}-${faction}-${quality}.glb`,
            makeGlb(faction, quality, culture),
          );
        }
      }
    }
  }
  if (!frankishOnly) {
    await writeWarrior(
      'warrior-norse-spearman-preview.glb',
      makeGlb('reed', 'high', 'norse', true),
    );
  }
}
