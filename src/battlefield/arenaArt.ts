import { Color3 } from '@babylonjs/core';
import type { TerrainCell } from '../../packages/contracts/src/index.js';

export type ArenaArtKind =
  | 'meadow'
  | 'ford'
  | 'marsh'
  | 'abandoned-village'
  | 'riverbank-port'
  | 'old-cemetery'
  | 'inhabited-village'
  | 'timber'
  | 'cliff-hamlet'
  | 'cliff-hamlet-hillside'
  | 'barricade-trial'
  | 'frankish-estate'
  | 'wooded-gorge';

/** Per-arena caps keep decorative silhouettes small on maximum-size terrain grids. */
export const ARENA_ART_DETAIL_BUDGET = {
  organicClusters: 96,
  mineralClusters: 64,
  groundMarks: 80,
} as const;

export interface ArenaAppearance {
  readonly ground: Readonly<Record<TerrainCell['surface'], Color3>>;
  readonly groundEmissive: Color3;
  readonly shallowWater: Color3;
  readonly deepWater: Color3;
  readonly waterEmissive: Color3;
  readonly bark: Color3;
  readonly canopy: Color3;
  readonly scrub: Color3;
  readonly detail: Color3;
  readonly stoneDetail: Color3;
}

/** Original arena palettes tuned to remain separable in fog and moonlight. */
export const ARENA_APPEARANCES: Readonly<Record<ArenaArtKind, ArenaAppearance>> = {
  meadow: {
    ground: {
      grass: new Color3(0.42, 0.46, 0.2),
      earth: new Color3(0.5, 0.37, 0.2),
      mud: new Color3(0.3, 0.22, 0.14),
      stone: new Color3(0.5, 0.47, 0.36),
    },
    groundEmissive: new Color3(0.014, 0.016, 0.007),
    shallowWater: new Color3(0.35, 0.56, 0.49),
    deepWater: new Color3(0.12, 0.32, 0.37),
    waterEmissive: new Color3(0.025, 0.05, 0.05),
    bark: new Color3(0.34, 0.24, 0.13),
    canopy: new Color3(0.22, 0.32, 0.15),
    scrub: new Color3(0.36, 0.41, 0.18),
    detail: new Color3(0.5, 0.49, 0.2),
    stoneDetail: new Color3(0.48, 0.45, 0.35),
  },
  ford: {
    ground: {
      grass: new Color3(0.25, 0.34, 0.2),
      earth: new Color3(0.31, 0.29, 0.22),
      mud: new Color3(0.2, 0.2, 0.16),
      stone: new Color3(0.4, 0.43, 0.4),
    },
    groundEmissive: new Color3(0.008, 0.012, 0.01),
    shallowWater: new Color3(0.3, 0.58, 0.57),
    deepWater: new Color3(0.08, 0.29, 0.38),
    waterEmissive: new Color3(0.018, 0.055, 0.065),
    bark: new Color3(0.23, 0.2, 0.14),
    canopy: new Color3(0.12, 0.25, 0.17),
    scrub: new Color3(0.22, 0.34, 0.2),
    detail: new Color3(0.43, 0.48, 0.23),
    stoneDetail: new Color3(0.46, 0.49, 0.46),
  },
  marsh: {
    ground: {
      grass: new Color3(0.35, 0.41, 0.18),
      earth: new Color3(0.52, 0.43, 0.24),
      mud: new Color3(0.3, 0.24, 0.15),
      stone: new Color3(0.42, 0.44, 0.31),
    },
    groundEmissive: new Color3(0.012, 0.015, 0.007),
    shallowWater: new Color3(0.41, 0.52, 0.31),
    deepWater: new Color3(0.105, 0.27, 0.27),
    waterEmissive: new Color3(0.02, 0.04, 0.035),
    bark: new Color3(0.29, 0.24, 0.14),
    canopy: new Color3(0.22, 0.32, 0.15),
    scrub: new Color3(0.32, 0.39, 0.17),
    detail: new Color3(0.57, 0.53, 0.25),
    stoneDetail: new Color3(0.5, 0.49, 0.35),
  },
  'abandoned-village': {
    ground: {
      grass: new Color3(0.37, 0.41, 0.23),
      earth: new Color3(0.49, 0.41, 0.31),
      mud: new Color3(0.34, 0.27, 0.2),
      stone: new Color3(0.48, 0.47, 0.4),
    },
    groundEmissive: new Color3(0.012, 0.014, 0.009),
    shallowWater: new Color3(0.38, 0.51, 0.44),
    deepWater: new Color3(0.12, 0.28, 0.33),
    waterEmissive: new Color3(0.02, 0.04, 0.042),
    bark: new Color3(0.32, 0.23, 0.15),
    canopy: new Color3(0.23, 0.31, 0.17),
    scrub: new Color3(0.32, 0.38, 0.21),
    detail: new Color3(0.49, 0.48, 0.26),
    stoneDetail: new Color3(0.51, 0.49, 0.43),
  },
  'riverbank-port': {
    ground: {
      grass: new Color3(0.35, 0.41, 0.25),
      earth: new Color3(0.62, 0.52, 0.35),
      mud: new Color3(0.31, 0.25, 0.19),
      stone: new Color3(0.45, 0.44, 0.39),
    },
    groundEmissive: new Color3(0.014, 0.015, 0.011),
    shallowWater: new Color3(0.37, 0.57, 0.49),
    deepWater: new Color3(0.09, 0.29, 0.34),
    waterEmissive: new Color3(0.02, 0.045, 0.047),
    bark: new Color3(0.3, 0.23, 0.16),
    canopy: new Color3(0.24, 0.34, 0.21),
    scrub: new Color3(0.33, 0.4, 0.24),
    detail: new Color3(0.52, 0.47, 0.29),
    stoneDetail: new Color3(0.47, 0.46, 0.4),
  },
  'old-cemetery': {
    ground: {
      grass: new Color3(0.35, 0.39, 0.27),
      earth: new Color3(0.57, 0.5, 0.37),
      mud: new Color3(0.3, 0.24, 0.18),
      stone: new Color3(0.48, 0.46, 0.43),
    },
    groundEmissive: new Color3(0.011, 0.013, 0.009),
    shallowWater: new Color3(0.34, 0.5, 0.4),
    deepWater: new Color3(0.11, 0.26, 0.32),
    waterEmissive: new Color3(0.02, 0.035, 0.041),
    bark: new Color3(0.29, 0.22, 0.16),
    canopy: new Color3(0.24, 0.32, 0.2),
    scrub: new Color3(0.33, 0.39, 0.26),
    detail: new Color3(0.49, 0.48, 0.32),
    stoneDetail: new Color3(0.51, 0.48, 0.42),
  },
  'inhabited-village': {
    ground: {
      grass: new Color3(0.39, 0.43, 0.22),
      earth: new Color3(0.57, 0.45, 0.29),
      mud: new Color3(0.33, 0.24, 0.17),
      stone: new Color3(0.52, 0.48, 0.42),
    },
    groundEmissive: new Color3(0.014, 0.014, 0.01),
    shallowWater: new Color3(0.36, 0.53, 0.44),
    deepWater: new Color3(0.11, 0.28, 0.33),
    waterEmissive: new Color3(0.02, 0.041, 0.045),
    bark: new Color3(0.31, 0.23, 0.15),
    canopy: new Color3(0.23, 0.33, 0.17),
    scrub: new Color3(0.34, 0.39, 0.24),
    detail: new Color3(0.51, 0.48, 0.27),
    stoneDetail: new Color3(0.55, 0.47, 0.4),
  },
  timber: {
    ground: {
      grass: new Color3(0.39, 0.39, 0.18),
      earth: new Color3(0.55, 0.35, 0.18),
      mud: new Color3(0.34, 0.22, 0.14),
      stone: new Color3(0.51, 0.45, 0.35),
    },
    groundEmissive: new Color3(0.015, 0.011, 0.006),
    shallowWater: new Color3(0.34, 0.5, 0.43),
    deepWater: new Color3(0.12, 0.3, 0.34),
    waterEmissive: new Color3(0.02, 0.04, 0.04),
    bark: new Color3(0.38, 0.23, 0.12),
    canopy: new Color3(0.24, 0.3, 0.14),
    scrub: new Color3(0.38, 0.38, 0.16),
    detail: new Color3(0.24, 0.14, 0.075),
    stoneDetail: new Color3(0.49, 0.43, 0.34),
  },
  'cliff-hamlet': {
    ground: {
      grass: new Color3(0.31, 0.39, 0.19),
      earth: new Color3(0.46, 0.31, 0.17),
      mud: new Color3(0.27, 0.2, 0.13),
      stone: new Color3(0.46, 0.47, 0.43),
    },
    groundEmissive: new Color3(0.009, 0.011, 0.007),
    shallowWater: new Color3(0.29, 0.48, 0.47),
    deepWater: new Color3(0.09, 0.27, 0.34),
    waterEmissive: new Color3(0.016, 0.038, 0.042),
    bark: new Color3(0.24, 0.17, 0.1),
    canopy: new Color3(0.15, 0.27, 0.14),
    scrub: new Color3(0.25, 0.34, 0.16),
    detail: new Color3(0.56, 0.39, 0.19),
    stoneDetail: new Color3(0.49, 0.5, 0.47),
  },
  'cliff-hamlet-hillside': {
    ground: {
      grass: new Color3(0.35, 0.43, 0.22),
      earth: new Color3(0.57, 0.44, 0.28),
      mud: new Color3(0.28, 0.22, 0.15),
      stone: new Color3(0.49, 0.46, 0.37),
    },
    groundEmissive: new Color3(0.011, 0.015, 0.007),
    shallowWater: new Color3(0.29, 0.48, 0.47),
    deepWater: new Color3(0.09, 0.27, 0.34),
    waterEmissive: new Color3(0.016, 0.038, 0.042),
    bark: new Color3(0.24, 0.17, 0.1),
    canopy: new Color3(0.15, 0.27, 0.14),
    scrub: new Color3(0.25, 0.34, 0.16),
    detail: new Color3(0.53, 0.47, 0.24),
    stoneDetail: new Color3(0.48, 0.45, 0.39),
  },
  'barricade-trial': {
    ground: {
      grass: new Color3(0.35, 0.41, 0.2),
      earth: new Color3(0.49, 0.33, 0.18),
      mud: new Color3(0.29, 0.21, 0.13),
      stone: new Color3(0.46, 0.45, 0.38),
    },
    groundEmissive: new Color3(0.012, 0.013, 0.007),
    shallowWater: new Color3(0.35, 0.56, 0.49),
    deepWater: new Color3(0.12, 0.32, 0.37),
    waterEmissive: new Color3(0.025, 0.05, 0.05),
    bark: new Color3(0.31, 0.22, 0.12),
    canopy: new Color3(0.2, 0.3, 0.14),
    scrub: new Color3(0.3, 0.37, 0.16),
    detail: new Color3(0.48, 0.47, 0.2),
    stoneDetail: new Color3(0.47, 0.46, 0.39),
  },
  'wooded-gorge': {
    ground: {
      grass: new Color3(0.35, 0.43, 0.25),
      earth: new Color3(0.55, 0.4, 0.24),
      mud: new Color3(0.29, 0.21, 0.14),
      stone: new Color3(0.42, 0.44, 0.46),
    },
    groundEmissive: new Color3(0.015, 0.015, 0.013),
    shallowWater: new Color3(0.34, 0.52, 0.45),
    deepWater: new Color3(0.12, 0.3, 0.34),
    waterEmissive: new Color3(0.02, 0.04, 0.04),
    bark: new Color3(0.27, 0.18, 0.11),
    canopy: new Color3(0.15, 0.3, 0.19),
    scrub: new Color3(0.27, 0.39, 0.22),
    detail: new Color3(0.53, 0.44, 0.27),
    stoneDetail: new Color3(0.52, 0.53, 0.55),
  },
  'frankish-estate': {
    ground: {
      grass: new Color3(0.34, 0.4, 0.19),
      earth: new Color3(0.5, 0.35, 0.19),
      mud: new Color3(0.29, 0.22, 0.14),
      stone: new Color3(0.5, 0.46, 0.34),
    },
    groundEmissive: new Color3(0.012, 0.013, 0.006),
    shallowWater: new Color3(0.34, 0.52, 0.45),
    deepWater: new Color3(0.12, 0.3, 0.34),
    waterEmissive: new Color3(0.02, 0.04, 0.04),
    bark: new Color3(0.31, 0.2, 0.1),
    canopy: new Color3(0.19, 0.3, 0.13),
    scrub: new Color3(0.31, 0.38, 0.16),
    detail: new Color3(0.55, 0.43, 0.2),
    stoneDetail: new Color3(0.53, 0.47, 0.36),
  },
};

export function arenaAppearance(kind: ArenaArtKind = 'meadow'): ArenaAppearance {
  return ARENA_APPEARANCES[kind];
}
