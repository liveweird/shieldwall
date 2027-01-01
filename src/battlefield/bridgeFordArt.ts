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
} from './arenaProps.js';

const OAK = new Color3(0.48, 0.32, 0.18);
const SEAM = new Color3(0.22, 0.14, 0.08);

/** Close-set planks over the measured dry grade. Terrain remains the pickable surface. */
export function createTimberCausewayArt(
  scene: Scene,
  root: TransformNode,
  surface: { boundsMeters: ArenaObstacle['boundsMeters']; elevationMeters: number },
): Mesh {
  const data = propGeometry();
  const { minX, maxX, minZ, maxZ } = surface.boundsMeters;
  const elevation = surface.elevationMeters + 0.008;
  const boardCount = Math.max(1, Math.min(48, Math.round((maxZ - minZ) / 0.27)));
  const pitch = (maxZ - minZ) / boardCount;
  const joint = Math.min(0.012, pitch * 0.08) / pitch;
  const seed = Math.round(minX * 100) * 31 + Math.round(minZ * 100) * 53;

  for (let board = 0; board < boardCount; board += 1) {
    const start = minZ + board * pitch;
    const end = board + 1 === boardCount ? maxZ : minZ + (board + 1) * pitch;
    const oak = OAK.scale(propShade(seed, 0, board));
    const grain = propShade(seed, 1, board) * 0.11;
    // Offset the grain lines at either end while keeping every strip on the same flat face.
    const grainBands = [
      { edge: joint, shade: SEAM },
      { edge: 0.28 + grain, shade: oak.scale(0.94) },
      { edge: 0.38 + grain, shade: oak.scale(1.03) },
      { edge: 0.72, shade: oak.scale(0.85) },
      { edge: 1, shade: oak },
    ];
    const skew = (propShade(seed, 2, board) - 0.935) * pitch * 0.55;
    let south = { west: start, east: start };
    for (const { edge, shade } of grainBands) {
      const west = edge === 1 ? end : start + pitch * edge;
      const north = { west, east: west + (edge > joint && edge < 1 ? skew : 0) };
      addPropQuad(
        data,
        [minX, elevation, south.west],
        [maxX, elevation, south.east],
        [maxX, elevation, north.east],
        [minX, elevation, north.west],
        shade,
      );
      south = north;
    }
  }

  return createPropMesh(scene, root, 'timber-causeway-planks', data);
}

/** Solid parapet panels meet the observed collision envelope, including the end faces and cap. */
export function createTimberCausewayParapetArt(
  scene: Scene,
  root: TransformNode,
  obstacle: ArenaObstacle,
): Mesh {
  const data = propGeometry();
  const bounds = obstacle.boundsMeters;
  const base = obstacle.baseElevationMeters ?? 0;
  const height = obstacle.heightMeters;
  const capHeight = Math.min(0.085, height * 0.2);
  const panelHeight = (height - capHeight) / 3;
  const joint = Math.min(0.012, panelHeight * 0.14);
  const seed = Math.round(bounds.minX * 100) * 31 + Math.round(bounds.minZ * 100) * 53;

  for (const [side, face] of propFaces(bounds).entries()) {
    const panels = Math.max(1, Math.min(24, Math.ceil(face.span / 1.5)));
    for (let row = 0; row < 3; row += 1) {
      const bottom = base + row * panelHeight;
      for (let column = 0; column < panels; column += 1) {
        const left = (column * face.span) / panels;
        const right = ((column + 1) * face.span) / panels;
        const edge = Math.min(joint, (right - left) * 0.12);
        const shade = OAK.scale(propShade(seed + side, row, column));
        addPropPanel(data, face, left, right, bottom, bottom + joint, 0, SEAM);
        addPropPanel(data, face, left, left + edge, bottom + joint, bottom + panelHeight, 0, SEAM);
        addPropPanel(
          data,
          face,
          left + edge,
          right,
          bottom + joint,
          bottom + panelHeight,
          0,
          shade,
        );
      }
    }
    addPropPanel(data, face, 0, face.span, base + height - capHeight, base + height, 0, SEAM);
  }
  addPropTop(data, bounds, base + height, OAK.scale(0.94));
  addPropTop(data, bounds, base, SEAM);

  const mesh = createPropMesh(scene, root, `obstacle-${obstacle.obstacleId}`, data);
  mesh.isPickable = true;
  mesh.checkCollisions = true;
  return mesh;
}
