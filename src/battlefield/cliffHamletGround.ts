import { Color3, RawTexture, Texture, type Scene } from '@babylonjs/core';
import type { GroundPointMeters } from '../../packages/contracts/src/index.js';

type Road = readonly [fromX: number, fromZ: number, toX: number, toZ: number, halfWidth: number];

// The main lane follows the established ascent. Short branches lead to the
// inner faces of the four cottages and to the south side of the tower.
const ROADS: readonly Road[] = [
  [-1, -28, 1.3, -23, 1.65],
  [1.3, -23, 0.6, -18.5, 1.6],
  [0.6, -18.5, 0, -14, 1.45],
  [0, -14, 0, 4, 1.35],
  [0, 4, 0.7, 9.5, 1.5],
  [0.7, 9.5, -2.5, 12.5, 1.35],
  [-2.5, 12.5, -9.5, 14.6, 1.25],
  [1.3, -23, -5, -22.6, 0.98],
  [-5, -22.6, -13.1, -21.7, 0.95],
  [1.3, -23, 7.9, -23.6, 0.9],
  [7.9, -23.6, 13.1, -22, 0.92],
  [0.6, -18.5, -4.4, -16.3, 0.9],
  [-4.4, -16.3, -10.2, -14.4, 0.88],
  [0.6, -18.5, 5.2, -17.3, 0.9],
  [5.2, -17.3, 10.1, -13.8, 0.88],
];

const WORN_EARTH = new Color3(0.55, 0.42, 0.29);
const PACKED_GRAVEL = new Color3(0.49, 0.44, 0.35);

export function hamletRoadWear({ x, z }: GroundPointMeters): number {
  const vergeVariation = 0.18 * Math.sin(x * 1.27 + z * 0.79) + 0.12 * Math.cos(z * 1.6 - x);
  let wear = 0;
  for (const [fromX, fromZ, toX, toZ, halfWidth] of ROADS) {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const progress = Math.max(
      0,
      Math.min(1, ((x - fromX) * dx + (z - fromZ) * dz) / (dx * dx + dz * dz)),
    );
    const distance = Math.hypot(x - (fromX + progress * dx), z - (fromZ + progress * dz));
    const edge = Math.max(0, Math.min(1, (distance - halfWidth - vergeVariation) / 0.85));
    wear = Math.max(wear, 1 - edge * edge * (3 - 2 * edge));
  }
  return wear;
}

export function hamletGroundColor(base: Color3, point: GroundPointMeters): Color3 {
  const { x, z } = point;
  const drainage = Math.sin(x * 0.26 + z * 0.2) + 0.55 * Math.cos(z * 0.6 - x * 0.31);
  const fine = Math.sin(x * 1.63 + z * 2.71) * Math.cos(z * 1.34 - x * 0.5);
  const roughness = 0.96 + 0.084 * drainage + 0.045 * fine;
  const soil = z > 4 ? PACKED_GRAVEL : WORN_EARTH;
  const tint = hamletRoadWear(point) * 0.88;
  return Color3.Lerp(base.scale(roughness), soil.scale(0.98 + drainage * 0.052), tint);
}

/** Shared tint keeps the hill edge continuous with the painted backdrop. */
export function hillsideGroundShade({ x, z }: GroundPointMeters): number {
  return (
    0.96 +
    0.065 * Math.sin(x * 0.22 + z * 0.16) +
    0.032 * Math.cos(x * 0.37 - z * 0.28) +
    0.016 * Math.sin(x * 0.83 - z * 0.91)
  );
}

export function createHamletGroundGrain(scene: Scene, repeats = false): RawTexture {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let z = 0; z < size; z += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * 2 * Math.PI;
      const v = (z / size) * 2 * Math.PI;
      const chips = Math.sin(u * 11 + v * 15) * Math.cos(u * 13 - v * 10);
      const grain = Math.sin(u * 37 - v * 41) * Math.cos(u * 31 + v * 33);
      const value = repeats
        ? Math.round(235 + 5 * chips + 3 * grain)
        : Math.round(235 + 9 * Math.sin(3 * u - 5 * v) + 8 * chips + 3 * grain);
      const offset = (z * size + x) * 4;
      pixels.set([value, value, value, 255], offset);
    }
  }
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    size,
    size,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  texture.name = 'cliff-hamlet-ground-grain';
  if (repeats) {
    // World-space terrain UVs extend beyond the raw texture's default clamped tile.
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.WRAP_ADDRESSMODE;
  }
  texture.anisotropicFilteringLevel = 4;
  return texture;
}
