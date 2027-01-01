import {
  Color3,
  type Mesh,
  type Scene,
  type ShadowGenerator,
  type TransformNode,
} from '@babylonjs/core';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';
import {
  CROSSROADS_INN_BUILDING_ID,
  CROSSROADS_INN_STABLE_ID,
} from '../../packages/simulation/src/crossroadsInnScenario.js';
import { INHABITED_VILLAGE_BUILDING_PREFIX } from '../../packages/simulation/src/inhabitedVillageScenario.js';
import { KNIGHTS_TOWER_STOREHOUSE_ID } from '../../packages/simulation/src/knightsTowerScenario.js';
import {
  RIVERBANK_PORT_NORTH_WAREHOUSE_ID,
  RIVERBANK_PORT_SOUTH_WAREHOUSE_ID,
} from '../../packages/simulation/src/riverbankPortScenario.js';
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

const ESTATE_BUILDINGS: ReadonlyMap<string, EstateBuilding> = new Map([
  [
    'estate-hall',
    { entry: 3, plaster: true, doorWidth: 1.25, thatch: new Color3(0.61, 0.47, 0.25), seed: 11 },
  ],
  [
    'estate-barn',
    { entry: 1, plaster: false, doorWidth: 2.45, thatch: new Color3(0.53, 0.4, 0.23), seed: 32 },
  ],
  [
    'estate-storehouse',
    { entry: 1, plaster: false, doorWidth: 1.05, thatch: new Color3(0.47, 0.37, 0.23), seed: 76 },
  ],
]);

export const FRANKISH_ESTATE_OBSTACLE_IDS = new Set(ESTATE_BUILDINGS.keys());

const INN_BUILDINGS: ReadonlyMap<string, EstateBuilding> = new Map([
  [
    CROSSROADS_INN_BUILDING_ID,
    {
      entry: 3,
      plaster: true,
      doorWidth: 1.33,
      thatch: new Color3(0.58, 0.41, 0.19),
      seed: 104,
      innSign: true,
    },
  ],
  [
    CROSSROADS_INN_STABLE_ID,
    { entry: 3, plaster: false, doorWidth: 2.6, thatch: new Color3(0.49, 0.37, 0.22), seed: 122 },
  ],
]);

const TOWER_BUILDINGS: ReadonlyMap<string, EstateBuilding> = new Map([
  [
    KNIGHTS_TOWER_STOREHOUSE_ID,
    {
      entry: 1,
      plaster: false,
      doorWidth: 1.65,
      thatch: new Color3(0.5, 0.39, 0.26),
      seed: 163,
      flatRoof: true,
    },
  ],
]);

const PORT_WAREHOUSES: ReadonlyMap<string, EstateBuilding> = new Map([
  [
    RIVERBANK_PORT_NORTH_WAREHOUSE_ID,
    {
      entry: 1,
      plaster: false,
      doorWidth: 2,
      thatch: new Color3(0.44, 0.34, 0.24),
      seed: 181,
      flatRoof: true,
    },
  ],
  [
    RIVERBANK_PORT_SOUTH_WAREHOUSE_ID,
    {
      entry: 3,
      plaster: false,
      doorWidth: 2.2,
      thatch: new Color3(0.5, 0.37, 0.25),
      seed: 197,
      flatRoof: true,
    },
  ],
]);

const VILLAGE_BUILDINGS: ReadonlyMap<string, EstateBuilding> = new Map([
  [
    `${INHABITED_VILLAGE_BUILDING_PREFIX}south-home`,
    {
      entry: 1,
      plaster: true,
      plasterColor: new Color3(0.74, 0.65, 0.48),
      shutterColor: new Color3(0.24, 0.34, 0.37),
      thatch: new Color3(0.56, 0.42, 0.23),
      flatRoof: true,
      doorWidth: 1.15,
      seed: 208,
    },
  ],
  [
    `${INHABITED_VILLAGE_BUILDING_PREFIX}north-home`,
    {
      entry: 0,
      plaster: true,
      plasterColor: new Color3(0.62, 0.49, 0.37),
      shutterColor: new Color3(0.46, 0.27, 0.17),
      thatch: new Color3(0.42, 0.34, 0.22),
      flatRoof: true,
      doorWidth: 1.45,
      seed: 247,
    },
  ],
  [
    `${INHABITED_VILLAGE_BUILDING_PREFIX}storehouse`,
    {
      entry: 3,
      plaster: false,
      sidingColor: new Color3(0.43, 0.33, 0.22),
      thatch: new Color3(0.38, 0.33, 0.28),
      flatRoof: true,
      doorWidth: 2.45,
      seed: 266,
    },
  ],
  [
    `${INHABITED_VILLAGE_BUILDING_PREFIX}barn`,
    {
      entry: 3,
      plaster: false,
      sidingColor: new Color3(0.35, 0.23, 0.15),
      thatch: new Color3(0.52, 0.37, 0.2),
      flatRoof: true,
      doorWidth: 3.2,
      seed: 304,
    },
  ],
]);

const OAK = new Color3(0.33, 0.23, 0.14);
const DARK_OAK = new Color3(0.21, 0.145, 0.09);
const DAUB = new Color3(0.66, 0.56, 0.4);
const STONE = new Color3(0.45, 0.42, 0.36);
const IRON = new Color3(0.12, 0.12, 0.105);

interface EstateBuilding {
  readonly entry: number;
  readonly plaster: boolean;
  readonly plasterColor?: Color3;
  readonly shutterColor?: Color3;
  readonly sidingColor?: Color3;
  readonly doorWidth: number;
  readonly thatch: Color3;
  readonly seed: number;
  readonly innSign?: boolean;
  readonly flatRoof?: boolean;
}

export function isFrankishEstateObstacle(
  scenarioId: string | undefined,
  obstacleId: string,
): boolean {
  return scenarioId === 'frankish-estate' && FRANKISH_ESTATE_OBSTACLE_IDS.has(obstacleId);
}

function addPlanks(
  data: PropGeometry,
  face: PropFace,
  left: number,
  right: number,
  base: number,
  top: number,
  inset: number,
  seed: number,
  color = OAK,
): void {
  const count = Math.ceil((right - left) / 0.29);
  for (let index = 0; index < count; index += 1) {
    const start = left + ((right - left) * index) / count;
    const end = left + ((right - left) * (index + 1)) / count;
    const joint = (end - start) * 0.06;
    const shade = propShade(seed, 0, index);
    addPropPanel(data, face, start, start + joint, base, top, inset, DARK_OAK.scale(shade));
    addPropPanel(data, face, start + joint, end, base, top, inset, color.scale(shade));
  }
}

function addDoor(
  data: PropGeometry,
  face: PropFace,
  base: number,
  height: number,
  width: number,
  seed: number,
): void {
  const center = face.span / 2;
  const left = center - width / 2;
  const right = center + width / 2;
  addPropPanel(data, face, left - 0.08, right + 0.08, base, base + height + 0.09, 0.009, DARK_OAK);
  addPlanks(data, face, left, right, base, base + height, 0.007, seed);
  for (const fraction of [0.24, 0.71]) {
    const elevation = base + height * fraction;
    addPropPanel(
      data,
      face,
      left + 0.04,
      right - 0.04,
      elevation,
      elevation + 0.068,
      0.004,
      DARK_OAK,
    );
    addPropPanel(
      data,
      face,
      left + 0.04,
      left + 0.25,
      elevation + 0.015,
      elevation + 0.044,
      0.001,
      IRON,
    );
  }
  if (width > 1.6) {
    addPropPanel(data, face, center - 0.016, center + 0.016, base, base + height, 0.005, DARK_OAK);
  }
  addPropPanel(
    data,
    face,
    center + 0.1,
    center + 0.19,
    base + height * 0.48,
    base + height * 0.48 + 0.055,
    0.001,
    IRON,
  );
}

function addHallShutter(
  data: PropGeometry,
  face: PropFace,
  x: number,
  y: number,
  seed: number,
  color?: Color3,
): void {
  addPropPanel(data, face, x - 0.35, x + 0.35, y, y + 0.56, 0.02, DARK_OAK);
  addPlanks(data, face, x - 0.26, x + 0.26, y + 0.07, y + 0.48, 0.012, seed, color);
  addPropPanel(data, face, x - 0.031, x + 0.031, y + 0.07, y + 0.48, 0.007, DARK_OAK);
  addPropPanel(data, face, x - 0.3, x + 0.3, y + 0.22, y + 0.272, 0.007, DARK_OAK);
}

function addRoof(data: PropGeometry, obstacle: ArenaObstacle, profile: EstateBuilding): void {
  const { boundsMeters: bounds, heightMeters: height } = obstacle;
  const top = (obstacle.baseElevationMeters ?? 0) + height;
  if (profile.flatRoof) {
    const plankCount = Math.ceil((bounds.maxZ - bounds.minZ) / 0.32);
    for (let index = 0; index < plankCount; index += 1) {
      const pitch = (bounds.maxZ - bounds.minZ) / plankCount;
      addPropTop(
        data,
        {
          ...bounds,
          minZ: bounds.minZ + index * pitch,
          maxZ: index + 1 === plankCount ? bounds.maxZ : bounds.minZ + (index + 1) * pitch,
        },
        top,
        profile.thatch.scale(propShade(profile.seed, 8, index)),
      );
    }
    return;
  }
  const eaves = top - height * 0.27;
  const acrossX = bounds.maxX - bounds.minX < bounds.maxZ - bounds.minZ;
  const across = acrossX ? bounds.maxX - bounds.minX : bounds.maxZ - bounds.minZ;
  const length = acrossX ? bounds.maxZ - bounds.minZ : bounds.maxX - bounds.minX;
  const ridge = across / 2;
  const slopeHeight = (u: number) => top - ((top - eaves) * Math.abs(u - ridge)) / ridge;
  const roofPoint = (u: number, v: number): readonly [number, number, number] =>
    acrossX
      ? [bounds.minX + u, slopeHeight(u), bounds.minZ + v]
      : [bounds.minX + v, slopeHeight(u), bounds.minZ + u];
  const courses = Math.ceil(ridge / 0.45) * 2;
  const bundles = Math.ceil(length / 0.36);
  for (let course = 0; course < courses; course += 1) {
    const rowStart = (across * course) / courses;
    const rowEnd = (across * (course + 1)) / courses;
    const ridgeDistance = Math.abs((course + 0.5) / courses - 0.5);
    const courseShade = 1.16 - ridgeDistance * 0.58;
    const stagger = (course % 2) * 0.48 - 0.48;
    for (let bundle = 0; bundle <= bundles; bundle += 1) {
      const start = Math.max(0, (length * (bundle + stagger)) / bundles);
      const end = Math.min(length, (length * (bundle + stagger + 1)) / bundles);
      if (end <= start) continue;
      const straw = profile.thatch.scale(
        courseShade * (0.44 + 0.56 * propShade(profile.seed, course + 8, bundle)),
      );
      const a = roofPoint(rowStart, start);
      const b = roofPoint(rowEnd, start);
      const c = roofPoint(rowEnd, end);
      const d = roofPoint(rowStart, end);
      if (acrossX) addPropQuad(data, a, b, c, d, straw);
      else addPropQuad(data, a, d, c, b, straw);
    }
  }
  const gableSides = acrossX ? [0, 2] : [1, 3];
  const faces = propFaces(bounds);
  const halfColumns = Math.ceil(ridge / 0.28);
  for (const side of gableSides) {
    const face = faces[side];
    for (let column = 0; column < 2 * halfColumns; column += 1) {
      const left = (across * column) / (2 * halfColumns);
      const right = (across * (column + 1)) / (2 * halfColumns);
      const wood = OAK.scale(propShade(profile.seed + side, 7, column));
      addPropQuad(
        data,
        face.point(left, eaves, 0),
        face.point(right, eaves, 0),
        face.point(right, slopeHeight(right), 0),
        face.point(left, slopeHeight(left), 0),
        wood,
      );
    }
  }
}

function addBuilding(data: PropGeometry, obstacle: ArenaObstacle, profile: EstateBuilding): void {
  const base = obstacle.baseElevationMeters ?? 0;
  const height = obstacle.heightMeters;
  const eaves = base + height * (profile.flatRoof ? 1 : 0.73);
  const footing = Math.min(0.57, height * 0.14);
  for (const [side, face] of propFaces(obstacle.boundsMeters).entries()) {
    const seed = profile.seed + side * 19;
    const span = face.span;
    addStoneCourses(data, face, base, footing, 3, 0.01, STONE, seed);
    if (profile.plaster) {
      addPropPanel(
        data,
        face,
        0,
        span,
        base + footing,
        eaves,
        0.035,
        (profile.plasterColor ?? DAUB).scale(propShade(seed, 0, 0)),
      );
      for (const point of [span * 0.18, span * 0.5, span * 0.82]) {
        addPropPanel(
          data,
          face,
          point - 0.061,
          point + 0.061,
          base + footing,
          eaves,
          0.025,
          DARK_OAK,
        );
      }
      const rise = (eaves - base - footing) * 0.44;
      const sill = base + footing + 0.18;
      addPropQuad(
        data,
        face.point(0.13, sill, 0.024),
        face.point(0.25, sill, 0.024),
        face.point(span * 0.19, sill + rise, 0.024),
        face.point(span * 0.19 - 0.12, sill + rise, 0.024),
        DARK_OAK,
      );
      for (const ratio of [0.29, 0.71]) {
        addHallShutter(data, face, span * ratio, base + height * 0.39, seed, profile.shutterColor);
      }
    } else {
      addPlanks(data, face, 0, span, base + footing, eaves, 0.034, seed, profile.sidingColor);
      const ventCenter = span * (side === profile.entry ? 0.79 : 0.5);
      const ventBottom = eaves - 0.61;
      addPropPanel(
        data,
        face,
        ventCenter - 0.22,
        ventCenter + 0.22,
        ventBottom,
        ventBottom + 0.31,
        0.018,
        DARK_OAK,
      );
      addPropPanel(
        data,
        face,
        ventCenter - 0.16,
        ventCenter + 0.16,
        ventBottom + 0.073,
        ventBottom + 0.22,
        0.012,
        IRON,
      );
    }
    for (const left of [0, span - 0.13]) {
      addPropPanel(data, face, left, left + 0.13, base + footing, eaves, 0, DARK_OAK);
    }
    for (const y of [base + footing, eaves - 0.14]) {
      addPropPanel(data, face, 0.13, span - 0.13, y, y + 0.14, 0, DARK_OAK);
    }
    if (side === profile.entry) {
      addDoor(data, face, base + 0.015, Math.min(2.1, eaves - base - 0.2), profile.doorWidth, seed);
      if (profile.innSign) {
        const center = span * 0.5;
        const height = base + 2.52;
        addPropPanel(
          data,
          face,
          center - 0.38,
          center + 0.38,
          height - 0.25,
          height + 0.21,
          0.006,
          DARK_OAK,
        );
        addPropQuad(
          data,
          face.point(center - 0.18, height, 0.003),
          face.point(center, height - 0.13, 0.003),
          face.point(center + 0.18, height, 0.003),
          face.point(center, height + 0.13, 0.003),
          new Color3(0.76, 0.55, 0.22),
        );
      }
    }
  }
  addRoof(data, obstacle, profile);
}

/** Use the observed obstacle solids for picking and collision and batch the dressed surfaces. */
export function createFrankishEstateArt(
  scene: Scene,
  root: TransformNode,
  obstacles: readonly ArenaObstacle[],
  shadows: ShadowGenerator,
): readonly Mesh[] {
  return createBuildingsArt(
    scene,
    root,
    obstacles,
    shadows,
    ESTATE_BUILDINGS,
    'estate-dressed-buildings',
  );
}

export function createCrossroadsInnArt(
  scene: Scene,
  root: TransformNode,
  obstacles: readonly ArenaObstacle[],
  shadows: ShadowGenerator,
): readonly Mesh[] {
  return createBuildingsArt(
    scene,
    root,
    obstacles,
    shadows,
    INN_BUILDINGS,
    'crossroads-inn-buildings',
  );
}

export function createKnightsTowerStorehouseArt(
  scene: Scene,
  root: TransformNode,
  obstacle: ArenaObstacle,
  shadows: ShadowGenerator,
): readonly Mesh[] {
  return createBuildingsArt(
    scene,
    root,
    [obstacle],
    shadows,
    TOWER_BUILDINGS,
    'knights-tower-storehouse',
  );
}

export function createRiverbankWarehouseArt(
  scene: Scene,
  root: TransformNode,
  obstacles: readonly ArenaObstacle[],
  shadows: ShadowGenerator,
): readonly Mesh[] {
  return createBuildingsArt(
    scene,
    root,
    obstacles,
    shadows,
    PORT_WAREHOUSES,
    'riverbank-warehouses',
  );
}

export function createInhabitedVillageArt(
  scene: Scene,
  root: TransformNode,
  obstacles: readonly ArenaObstacle[],
  shadows: ShadowGenerator,
): readonly Mesh[] {
  return createBuildingsArt(
    scene,
    root,
    obstacles,
    shadows,
    VILLAGE_BUILDINGS,
    'inhabited-village-buildings',
  );
}

function createBuildingsArt(
  scene: Scene,
  root: TransformNode,
  obstacles: readonly ArenaObstacle[],
  shadows: ShadowGenerator,
  profiles: ReadonlyMap<string, EstateBuilding>,
  name: string,
): readonly Mesh[] {
  const data = propGeometry();
  const colliders: Mesh[] = [];
  for (const obstacle of obstacles) {
    const profile = profiles.get(obstacle.obstacleId);
    if (!profile) continue;
    addBuilding(data, obstacle, profile);
    colliders.push(createPropCollider(scene, root, obstacle));
  }
  if (colliders.length === 0) return colliders;
  const decoration = createPropMesh(scene, root, name, data);
  shadows.addShadowCaster(decoration, false);
  return [...colliders, decoration];
}
