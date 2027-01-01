import { Color3, type Scene, type ShadowGenerator, type TransformNode } from '@babylonjs/core';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';
import {
  addPropPanel,
  addPropQuad,
  addPropTop,
  addStoneCourses,
  createPropCollider,
  createPropMesh,
  propFaces,
  propGeometry,
  propShade,
  type PropFace,
  type PropGeometry,
} from './arenaProps.js';

const CHAPEL_STONE = new Color3(0.55, 0.51, 0.44);
const DRESSED_STONE = new Color3(0.69, 0.64, 0.53);
const ROOF_SLATE = new Color3(0.31, 0.35, 0.35);
const GRAVE_STONE = new Color3(0.49, 0.5, 0.44);
const GRAVE_CUT = new Color3(0.25, 0.26, 0.22);
const OAK = new Color3(0.39, 0.26, 0.15);
const DARK_OAK = new Color3(0.22, 0.15, 0.1);
const WROUGHT_IRON = new Color3(0.17, 0.17, 0.15);

function addChapelDoor(data: PropGeometry, face: PropFace, base: number, height: number) {
  const center = face.span / 2;
  const radius = Math.min(0.71, face.span * 0.19, height * 0.19);
  const spring = base + Math.min(1.59, height * 0.38);
  const jamb = Math.min(0.17, radius * 0.25);
  const inset = 0.015;

  addPropPanel(
    data,
    face,
    center - radius - jamb,
    center - radius,
    base,
    spring,
    inset,
    DRESSED_STONE,
  );
  addPropPanel(
    data,
    face,
    center + radius,
    center + radius + jamb,
    base,
    spring,
    inset,
    DRESSED_STONE,
  );
  addPropPanel(data, face, center - radius, center + radius, base, spring, inset, DARK_OAK);

  const segments = 12;
  const pointOnArch = (angle: number, distance: number, depth: number) =>
    face.point(center - Math.cos(angle) * distance, spring + Math.sin(angle) * distance, depth);
  for (let segment = 0; segment < segments; segment += 1) {
    const from = (Math.PI * segment) / segments;
    const to = (Math.PI * (segment + 1)) / segments;
    addPropQuad(
      data,
      pointOnArch(from, radius, inset),
      pointOnArch(to, radius, inset),
      pointOnArch(to, radius + jamb, inset),
      pointOnArch(from, radius + jamb, inset),
      DRESSED_STONE.scale(propShade(237, 0, segment)),
    );
    addPropQuad(
      data,
      face.point(center - Math.cos(from) * radius, spring, inset),
      face.point(center - Math.cos(to) * radius, spring, inset),
      pointOnArch(to, radius, inset),
      pointOnArch(from, radius, inset),
      DARK_OAK,
    );
  }

  // The door's lighter vertical boards leave a dark joint and continue into the arch.
  const boards = 10;
  for (let column = 0; column < boards; column += 1) {
    const left = -radius + (2 * radius * column) / boards + 0.018;
    const right = -radius + (2 * radius * (column + 1)) / boards - 0.018;
    const boardTop = (x: number) => spring + Math.sqrt(radius * radius - x * x) * 0.96 - 0.012;
    addPropQuad(
      data,
      face.point(center + left, base + 0.04, 0.01),
      face.point(center + right, base + 0.04, 0.01),
      face.point(center + right, boardTop(right), 0.01),
      face.point(center + left, boardTop(left), 0.01),
      OAK.scale(propShade(319, 0, column)),
    );
  }
  for (const fraction of [0.29, 0.66]) {
    const y = base + (spring - base) * fraction;
    const strap = radius * 0.85;
    for (const [left, right] of [
      [center - strap, center - 0.032],
      [center + 0.032, center + strap],
    ]) {
      addPropPanel(data, face, left, right, y, y + 0.068, 0.005, WROUGHT_IRON);
    }
  }
}

function addChapel(data: PropGeometry, obstacle: ArenaObstacle): void {
  const { boundsMeters: bounds, heightMeters: height } = obstacle;
  const base = obstacle.baseElevationMeters ?? 0;
  const top = base + height;
  const footing = base + height * 0.085;
  const eaves = top - height * 0.095;
  for (const [side, face] of propFaces(bounds).entries()) {
    const corner = Math.min(0.23, face.span * 0.08);
    addPropPanel(data, face, 0, face.span, base, footing, 0, CHAPEL_STONE.scale(0.72));
    addStoneCourses(data, face, footing, eaves - footing, 9, 0.035, CHAPEL_STONE, 205 + side * 47);
    for (const left of [0, face.span - corner]) {
      for (let row = 0; row < 7; row += 1) {
        const bottom = footing + ((eaves - footing) * row) / 7;
        const rowTop = footing + ((eaves - footing) * (row + 1)) / 7;
        addPropPanel(
          data,
          face,
          left,
          left + corner,
          bottom,
          rowTop,
          0,
          DRESSED_STONE.scale(propShade(side + 203, row, left === 0 ? 0 : 1)),
        );
      }
    }
    if (side === 0) {
      addChapelDoor(data, face, base, height);
      const center = face.span / 2;
      const lintel = base + height * 0.65;
      const arm = Math.min(0.26, face.span * 0.1);
      const stroke = arm * 0.25;
      addPropPanel(
        data,
        face,
        center - stroke,
        center + stroke,
        lintel,
        lintel + height * 0.2,
        0.01,
        DRESSED_STONE,
      );
      addPropPanel(
        data,
        face,
        center - arm,
        center - stroke,
        lintel + height * 0.125,
        lintel + height * 0.155,
        0.01,
        DRESSED_STONE,
      );
      addPropPanel(
        data,
        face,
        center + stroke,
        center + arm,
        lintel + height * 0.125,
        lintel + height * 0.155,
        0.01,
        DRESSED_STONE,
      );
    } else {
      for (const fraction of side === 2 ? [0.5] : [0.33, 0.67]) {
        const center = face.span * fraction;
        const sill = base + height * 0.51;
        const width = Math.min(0.27, face.span * 0.065);
        const head = sill + height * 0.19;
        addPropPanel(data, face, center - width, center + width, sill, head, 0.022, DRESSED_STONE);
        addPropPanel(
          data,
          face,
          center - width * 0.46,
          center + width * 0.46,
          sill + height * 0.025,
          head - height * 0.035,
          0.015,
          DARK_OAK,
        );
      }
    }
    addPropPanel(
      data,
      face,
      0,
      face.span,
      eaves,
      top - height * 0.045,
      0,
      DRESSED_STONE.scale(0.83),
    );
    addPropPanel(data, face, 0, face.span, top - height * 0.045, top, 0, ROOF_SLATE.scale(0.86));
  }

  const width = bounds.maxX - bounds.minX;
  const length = bounds.maxZ - bounds.minZ;
  const rows = Math.min(16, Math.ceil(length / 0.55));
  const tiles = Math.min(16, Math.ceil(width / 0.55));
  for (let row = 0; row < rows; row += 1) {
    const offset = (row % 2) * 0.5 - 0.5;
    for (let tile = 0; tile <= tiles; tile += 1) {
      const left = Math.max(0, (width * (tile + offset)) / tiles);
      const right = Math.min(width, (width * (tile + offset + 1)) / tiles);
      if (right <= left) continue;
      addPropTop(
        data,
        {
          minX: bounds.minX + left,
          maxX: bounds.minX + right,
          minZ: bounds.minZ + (length * row) / rows,
          maxZ: bounds.minZ + (length * (row + 1)) / rows,
        },
        top,
        ROOF_SLATE.scale(propShade(467, row, tile)),
      );
    }
  }
  addPropTop(data, bounds, base, CHAPEL_STONE.scale(0.65));
}

function addGrave(data: PropGeometry, grave: ArenaObstacle): void {
  const { boundsMeters: bounds, heightMeters: height } = grave;
  const { minX, maxX, minZ, maxZ } = bounds;
  const base = grave.baseElevationMeters ?? 0;
  const top = base + height;
  const seed = Math.round(minX * 100) * 31 + Math.round(minZ * 100) * 53;
  for (const [side, face] of propFaces(bounds).entries()) {
    const color = GRAVE_STONE.scale(propShade(seed, side, 0));
    addPropPanel(data, face, 0, face.span, base, base + height * 0.21, 0, color.scale(0.7));
    addPropPanel(data, face, 0, face.span, base + height * 0.21, base + height * 0.76, 0, color);
    addPropPanel(data, face, 0, face.span, base + height * 0.76, top, 0, color.scale(1.13));
  }

  // A flush crossed incising on the lid reads at close range and never protrudes over the slab.
  const across = [0, 0.08, 0.32, 0.44, 0.56, 0.68, 0.92, 1];
  const along = [0, 0.07, 0.19, 0.27, 0.34, 0.52, 0.93, 1];
  const width = maxX - minX;
  const length = maxZ - minZ;
  const x = (fraction: number) => minX + fraction * width;
  const z = (fraction: number) => minZ + fraction * length;
  const acrossX = width <= length;
  const lidX = acrossX ? across : along;
  const lidZ = acrossX ? along : across;
  for (let row = 0; row < along.length - 1; row += 1) {
    for (let col = 0; col < across.length - 1; col += 1) {
      const cross = (col === 3 && row >= 2 && row <= 4) || (row === 3 && col >= 2 && col <= 4);
      const column = acrossX ? col : row;
      const rank = acrossX ? row : col;
      const border =
        row === 0 || col === 0 || row === along.length - 2 || col === across.length - 2;
      addPropTop(
        data,
        {
          minX: x(lidX[column]),
          maxX: x(lidX[column + 1]),
          minZ: z(lidZ[rank]),
          maxZ: z(lidZ[rank + 1]),
        },
        top,
        cross
          ? GRAVE_CUT
          : GRAVE_STONE.scale((border ? 0.92 : 0.82) + 0.18 * propShade(seed, row, col)),
      );
    }
  }
  addPropTop(data, bounds, base, GRAVE_STONE.scale(0.67));
}

/** The chapel and slabs are closed, with artwork inside each observed collision envelope. */
export function createOldCemeteryArt(
  scene: Scene,
  root: TransformNode,
  chapel: ArenaObstacle | undefined,
  graves: readonly ArenaObstacle[],
  shadows: ShadowGenerator,
): void {
  if (!chapel && graves.length === 0) return;
  const data = propGeometry();
  if (chapel) {
    addChapel(data, chapel);
    createPropCollider(scene, root, chapel);
  }
  for (const grave of graves) {
    addGrave(data, grave);
    createPropCollider(scene, root, grave);
  }
  const visible = createPropMesh(scene, root, 'old-cemetery-stonework', data);
  shadows.addShadowCaster(visible, false);
}
