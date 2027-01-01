import { Color3, type Mesh, type Scene, type TransformNode } from '@babylonjs/core';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';
import {
  addPropQuad,
  createPropCollider,
  createPropMesh,
  propFaces,
  propGeometry,
  propShade,
  type PropFace,
  type PropGeometry,
} from './arenaProps.js';

const LIMESTONE = {
  ledge: { color: new Color3(0.52, 0.48, 0.4), beds: 6, pitch: 0.96, reliefMeters: 0.065 },
  scree: { color: new Color3(0.47, 0.42, 0.34), beds: 4, pitch: 0.82, reliefMeters: 0.045 },
};

type RockKind = keyof typeof LIMESTONE;
type Point = ReturnType<PropFace['point']>;

// The faces between the ledge and its scree stay flush. The inside of the shelter
// is left open between the separate east and west obstacles.
const SHELTER_ROCKS = new Map<string, { kind: RockKind; joinedFace: number }>([
  ['west-abutment', { kind: 'ledge', joinedFace: 3 }],
  ['east-abutment', { kind: 'ledge', joinedFace: 1 }],
  ['west-scree', { kind: 'scree', joinedFace: 1 }],
  ['east-scree', { kind: 'scree', joinedFace: 3 }],
]);

const BED_PROFILE = [
  { fraction: 0, inset: 1 },
  { fraction: 0.14, inset: 0.12 },
  { fraction: 0.78, inset: 0 },
  { fraction: 0.92, inset: 0.32 },
  { fraction: 1, inset: 1 },
];
const BED_SHADES = [1.08, 0.96, 0.81, 0.63];

function addRockFace(
  data: PropGeometry,
  face: PropFace,
  style: (typeof LIMESTONE)[RockKind],
  base: number,
  height: number,
  relief: number,
  seed: number,
): void {
  const columns = Math.max(2, Math.min(7, Math.ceil(face.span / style.pitch)));
  const stations = Array.from({ length: columns + 1 }, (_, column) => {
    const edge = column === 0 || column === columns;
    const jitter = edge ? 0 : (propShade(seed, 0, column) - 0.935) * 0.85;
    const along = ((column + jitter) / columns) * face.span;
    const [x, , z] = face.point(along, base, 0);
    const beds = Array.from({ length: style.beds + 1 }, (_, bed) => {
      if (bed === 0) return base;
      if (bed === style.beds) return base + height;
      // A world-position pattern carries each crooked bed across all four corners.
      const shift = Math.sin(x * 1.08 + z * 0.73 + bed * 1.5) * 0.17;
      const tilt = Math.sin(x * 0.56 - z * 0.45 + bed * 0.8) * 0.14;
      return base + ((bed + shift + tilt) / style.beds) * height;
    });
    return { along, beds, relief: edge ? 0 : relief * propShade(seed, 0, column) };
  });

  function point(station: (typeof stations)[number], bed: number, profile: number): Point {
    const { fraction, inset } = BED_PROFILE[profile];
    const bottom = station.beds[bed];
    const top = station.beds[bed + 1];
    const atBase = bed === 0 && profile === 0;
    const atTop = bed === style.beds - 1 && profile === BED_PROFILE.length - 1;
    return face.point(
      station.along,
      bottom + (top - bottom) * fraction,
      atBase || atTop ? 0 : station.relief * inset,
    );
  }

  for (let bed = 0; bed < style.beds; bed += 1) {
    for (let column = 0; column < columns; column += 1) {
      const left = stations[column];
      const right = stations[column + 1];
      const stone = style.color.scale(propShade(seed, bed, column) * (bed % 3 === 1 ? 1.08 : 1));
      for (const [profile, shade] of BED_SHADES.entries()) {
        addPropQuad(
          data,
          point(left, bed, profile),
          point(right, bed, profile),
          point(right, bed, profile + 1),
          point(left, bed, profile + 1),
          stone.scale(shade),
        );
      }
    }
  }
}

function addRockTriangle(data: PropGeometry, a: Point, b: Point, c: Point, color: Color3): void {
  const first = data.positions.length / 3;
  data.positions.push(...a, ...b, ...c);
  data.indices.push(first, first + 1, first + 2);
  for (let vertex = 0; vertex < 3; vertex += 1) data.colors.push(color.r, color.g, color.b, 1);
}

function addRockCap(
  data: PropGeometry,
  { minX, maxX, minZ, maxZ }: ArenaObstacle['boundsMeters'],
  y: number,
  color: Color3,
  seed: number,
): void {
  const columns = Math.max(2, Math.min(7, Math.ceil((maxX - minX) / 0.73)));
  const rows = Math.max(2, Math.min(7, Math.ceil((maxZ - minZ) / 0.73)));
  function point(column: number, row: number): Point {
    const xJitter = column === 0 || column === columns ? 0 : propShade(seed, row, column) - 0.935;
    const zJitter = row === 0 || row === rows ? 0 : propShade(seed + 12, row, column) - 0.935;
    return [
      minX + ((column + xJitter) / columns) * (maxX - minX),
      y,
      minZ + ((row + zJitter) / rows) * (maxZ - minZ),
    ];
  }

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const a = point(column, row);
      const b = point(column + 1, row);
      const c = point(column + 1, row + 1);
      const d = point(column, row + 1);
      const shade = propShade(seed + 24, row, column);
      addRockTriangle(data, a, b, d, color.scale(shade));
      addRockTriangle(data, b, c, d, color.scale(shade * propShade(seed + 40, row, column)));
    }
  }
}

/** Limestone skin for the shelter's existing solid abutments and scree. */
export function createRockShelterObstacleArt(
  scene: Scene,
  root: TransformNode,
  obstacle: ArenaObstacle,
): { rock: Mesh; collider: Mesh } | undefined {
  const definition = SHELTER_ROCKS.get(obstacle.obstacleId);
  if (!definition) return undefined;
  const data = propGeometry();
  const style = LIMESTONE[definition.kind];
  const { boundsMeters: bounds, heightMeters: height } = obstacle;
  const { minX, maxX, minZ, maxZ } = bounds;
  const base = obstacle.baseElevationMeters ?? 0;
  const seed = Math.round(minX * 100) * 31 + Math.round(minZ * 100) * 53;
  const relief = Math.min(style.reliefMeters, (maxX - minX) * 0.1, (maxZ - minZ) * 0.1);
  for (const [index, face] of propFaces(bounds).entries()) {
    addRockFace(
      data,
      face,
      style,
      base,
      height,
      index === definition.joinedFace ? 0 : relief,
      seed + index,
    );
  }
  addRockCap(data, bounds, base + height, style.color.scale(1.13), seed);
  addPropQuad(
    data,
    [minX, base, minZ],
    [minX, base, maxZ],
    [maxX, base, maxZ],
    [maxX, base, minZ],
    style.color.scale(0.75),
  );

  const rock = createPropMesh(scene, root, `rock-shelter-${obstacle.obstacleId}`, data);
  // The rendered relief is recessed. Keep the hit surface at the exact authored box.
  const collider = createPropCollider(scene, root, obstacle);
  return { rock, collider };
}
