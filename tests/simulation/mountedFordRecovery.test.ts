import { expect, it, vi } from 'vitest';

import type { AnimalInitialization, Terrain } from '../../packages/contracts/src/generated.js';
import { AnimalSystem, type AnimalRidingInput } from '../../packages/simulation/src/animals.js';
import type { FireFrame } from '../../packages/simulation/src/fire.js';
import { mountedFordTraversalProfile } from '../../packages/simulation/src/mountedFordTraversal.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

vi.mock('../../packages/contracts/src/index.js', () => ({
  TICK_HZ: 30,
  parseEquipmentCatalog: (value: unknown) => value,
}));

const EMPTY_FIRE: FireFrame = Object.freeze({ tick: 0, patches: Object.freeze([]) });
const BOUNDS = { minX: -8, maxX: 8, minZ: -14, maxZ: 14 } as const;

function bedHeight(z: number): number {
  if (z <= -8 || z >= 8) return 0;
  if (z < -4) return -0.83 * ((z + 8) / 4);
  if (z <= -1) return -0.83;
  if (z < 1) return -0.83 - 0.02 * ((z + 1) / 2);
  if (z <= 4) return -0.85;
  return -0.85 * ((8 - z) / 4);
}

function fordTerrain(flowing: boolean, depthScale = 1): TerrainModel {
  const cellsX = 16;
  const cellsZ = 28;
  const heightsMeters: number[] = [];
  const cells: Terrain['cells'] = [];
  for (let z = 0; z <= cellsZ; z += 1) {
    const worldZ = BOUNDS.minZ + z;
    for (let x = 0; x <= cellsX; x += 1) {
      heightsMeters.push(bedHeight(worldZ) * depthScale);
      if (x < cellsX && z < cellsZ) {
        const centerZ = worldZ + 0.5;
        cells.push({
          surface: 'stone',
          ...(Math.abs(centerZ) < 8 ? { waterSurfaceMeters: 0 } : {}),
          ...(flowing && Math.abs(centerZ) < 8
            ? { waterCurrentMetersPerSecond: { x: 0.35, z: 0 } }
            : {}),
        });
      }
    }
  }
  return new TerrainModel(BOUNDS, { cellsX, cellsZ, heightsMeters, cells });
}

function advance(
  system: AnimalSystem,
  tick: number,
  riding: AnimalRidingInput,
  warriorStarts = new Map<string, { x: number; z: number }>(),
): void {
  system.advance(tick, {
    warriorStarts,
    warriorSweeps: new Map(),
    groundWetnessFraction: 0,
    fire: { ...EMPTY_FIRE, tick },
    flames: [],
    riding: new Map([['mount', riding]]),
    canSeePoint: () => false,
  });
}

it.each([false, true])(
  'retreats to a footprint-safe point after a midstream downgrade (current=%s)',
  (flowing) => {
    const terrain = fordTerrain(flowing, flowing ? 0.9 : 1);
    const stillWater = flowing ? fordTerrain(false, 0.9) : terrain;
    const initial: AnimalInitialization = {
      entityId: 'mount',
      profileId: 'horse-v1',
      positionMeters: { x: 0, y: 0, z: -10 },
      facingRadians: 0,
    };
    const system = new AnimalSystem([initial], terrain, []);
    const destinationMeters = { x: 0, z: 10 } as const;
    const lightProfile = mountedFordTraversalProfile('horse-v1', 90, 0);
    const heavyProfile = mountedFordTraversalProfile('horse-v1', 115, 0);
    expect(lightProfile.maxWadingDepthMeters).toBe(0.9);
    expect(heavyProfile.maxWadingDepthMeters).toBe(0.84);

    let downgradeTick = 0;
    let downgradeZ = 0;
    try {
      for (let tick = 1; tick <= 420; tick += 1) {
        advance(system, tick, {
          destinationMeters,
          gait: 'walk',
          riderLoadKg: 90,
          traversalProfile: lightProfile,
        });
        const state = system.states[0];
        const point = { x: state.positionMeters.x, z: state.positionMeters.z };
        const footprint = { from: point, to: point };
        if (
          terrain.inspectSweep(footprint, lightProfile).traversable &&
          !terrain.inspectSweep(footprint, heavyProfile).traversable
        ) {
          if (flowing)
            expect(stillWater.inspectSweep(footprint, heavyProfile).traversable).toBe(true);
          downgradeTick = tick;
          downgradeZ = point.z;
          break;
        }
      }

      expect(downgradeTick).toBeGreaterThan(0);
      let maximumZAfterDowngrade = downgradeZ;
      const blockingWarriors = new Map(
        Array.from({ length: 15 }, (_, index) => [
          `warrior-${index}`,
          { x: index - 7, z: downgradeZ - 1.55 },
        ]),
      );
      for (let tick = downgradeTick + 1; tick <= downgradeTick + 360; tick += 1) {
        advance(
          system,
          tick,
          {
            destinationMeters,
            gait: 'walk',
            riderLoadKg: 115,
            traversalProfile: heavyProfile,
          },
          flowing && tick <= downgradeTick + 75 ? blockingWarriors : undefined,
        );
        if (flowing && tick === downgradeTick + 75) {
          expect(system.states[0].positionMeters.z).toBeGreaterThan(downgradeZ - 0.1);
        }
        maximumZAfterDowngrade = Math.max(
          maximumZAfterDowngrade,
          system.states[0].positionMeters.z,
        );
      }

      const recovered = system.states[0];
      const recoveredPoint = {
        x: recovered.positionMeters.x,
        z: recovered.positionMeters.z,
      };
      expect(
        terrain.inspectSweep({ from: recoveredPoint, to: recoveredPoint }, heavyProfile)
          .traversable,
      ).toBe(true);
      expect(recovered.positionMeters.z).toBeLessThan(downgradeZ);
      expect(maximumZAfterDowngrade).toBeLessThan(2);
      expect(recovered.positionMeters.z).toBeLessThan(0);
    } finally {
      system.dispose();
    }
  },
);
