import { Color3, type Mesh, type Scene, type TransformNode } from '@babylonjs/core';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';
import {
  addPropPanel,
  addPropQuad,
  addPropTop,
  createPropMesh,
  propFaces,
  propGeometry,
  propShade,
  type PropFace,
  type PropGeometry,
} from './arenaProps.js';

const FIELDSTONE = new Color3(0.52, 0.46, 0.38);
const COPING = new Color3(0.56, 0.51, 0.44);

function addFieldstone(
  data: PropGeometry,
  face: PropFace,
  left: number,
  right: number,
  bottom: number,
  top: number,
  relief: number,
  shade: number,
): void {
  const joint = Math.min(0.026, (right - left) * 0.14, (top - bottom) * 0.18);
  const skew = (shade - 0.935) * joint;
  const a = face.point(left, bottom, 0);
  const b = face.point(right, bottom, 0);
  const c = face.point(right, top, 0);
  const d = face.point(left, top, 0);
  const innerA = face.point(left + joint + skew, bottom + joint * 0.72, relief);
  const innerB = face.point(right - joint, bottom + joint * 0.88, relief);
  const innerC = face.point(right - joint + skew, top - joint * 0.72, relief);
  const innerD = face.point(left + joint, top - joint * 0.88, relief);
  const stone = FIELDSTONE.scale(shade);
  // The bevel stays inside the obstacle, so every course shares a flush outer edge.
  addPropQuad(data, a, b, innerB, innerA, stone.scale(0.65));
  addPropQuad(data, b, c, innerC, innerB, stone.scale(0.76));
  addPropQuad(data, c, d, innerD, innerC, stone.scale(0.86));
  addPropQuad(data, d, a, innerA, innerD, stone.scale(0.71));
  addPropQuad(data, innerA, innerB, innerC, innerD, stone);
}

/** Builds one closed stone segment. Two separate pier obstacles can frame an unobstructed gate. */
export function createFieldstoneWallArt(
  scene: Scene,
  root: TransformNode,
  obstacle: ArenaObstacle,
  variant: 'wall' | 'pier' | 'rubble' = 'wall',
): Mesh {
  const data = propGeometry();
  const bounds = obstacle.boundsMeters;
  const { minX, maxX, minZ, maxZ } = bounds;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const alongX = width >= depth;
  const base = obstacle.baseElevationMeters ?? 0;
  const height = obstacle.heightMeters;
  const top = base + height;
  const rubble = variant === 'rubble';
  const copingHeight = rubble
    ? Math.min(0.09, height * 0.16)
    : Math.min(0.18, height * (variant === 'pier' ? 0.19 : 0.14));
  const bodyHeight = height - copingHeight;
  const courses = Math.max(1, Math.min(7, Math.round(bodyHeight / (rubble ? 0.18 : 0.3))));
  const copingStones =
    variant === 'pier'
      ? 1
      : Math.max(1, Math.min(24, Math.ceil(Math.max(width, depth) / (rubble ? 0.38 : 0.74))));
  const relief = Math.min(0.012, width * 0.12, depth * 0.12, height * 0.08);
  const positionSeed = Math.round(minX * 100) * 31 + Math.round(minZ * 100) * 53;

  for (const [side, face] of propFaces(bounds).entries()) {
    const stones = Math.max(1, Math.min(24, Math.ceil(face.span / (rubble ? 0.41 : 0.65))));
    const pitch = face.span / stones;
    for (let course = 0; course < courses; course += 1) {
      const bottom = base + (course * bodyHeight) / courses;
      const courseTop = base + ((course + 1) * bodyHeight) / courses;
      const offset = (course % 2) * 0.45;
      const joints = Array.from({ length: stones + 2 }, (_, index) => {
        const nominal = (index - offset) * pitch;
        if (index === 0) return 0;
        if (index === stones + 1 || (offset === 0 && index === stones)) return face.span;
        return nominal + (propShade(positionSeed + side, course, index) - 0.935) * pitch * 0.68;
      });
      for (let stone = 0; stone <= stones; stone += 1) {
        const left = joints[stone];
        const right = joints[stone + 1];
        if (right <= left) continue;
        addFieldstone(
          data,
          face,
          left,
          right,
          bottom,
          courseTop,
          relief,
          propShade(positionSeed + side + 19, course, stone),
        );
      }
    }
    const alongFace = alongX ? side % 2 === 0 : side % 2 === 1;
    const copingCount = alongFace ? copingStones : 1;
    for (let stone = 0; stone < copingCount; stone += 1) {
      addPropPanel(
        data,
        face,
        (stone * face.span) / copingCount,
        ((stone + 1) * face.span) / copingCount,
        base + bodyHeight,
        top,
        0,
        COPING.scale(propShade(positionSeed + side + 31, 0, stone)),
      );
    }
  }

  for (let stone = 0; stone < copingStones; stone += 1) {
    const capBounds = alongX
      ? {
          ...bounds,
          minX: minX + (stone * width) / copingStones,
          maxX: minX + ((stone + 1) * width) / copingStones,
        }
      : {
          ...bounds,
          minZ: minZ + (stone * depth) / copingStones,
          maxZ: minZ + ((stone + 1) * depth) / copingStones,
        };
    const capColor = rubble ? FIELDSTONE.scale(0.85 + (stone % 3) * 0.11) : COPING;
    addPropTop(data, capBounds, top, capColor.scale(propShade(positionSeed + 46, 0, stone)));
  }
  addPropQuad(
    data,
    [minX, base, minZ],
    [minX, base, maxZ],
    [maxX, base, maxZ],
    [maxX, base, minZ],
    FIELDSTONE.scale(0.7),
  );

  const mesh = createPropMesh(scene, root, `obstacle-${obstacle.obstacleId}`, data);
  mesh.isPickable = true;
  mesh.checkCollisions = true;
  return mesh;
}
