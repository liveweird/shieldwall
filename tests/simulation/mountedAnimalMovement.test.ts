import { describe, expect, it, vi } from 'vitest';

import type {
  AnimalInitialization,
  ArenaObstacle,
} from '../../packages/contracts/src/generated.js';
import { AnimalSystem, type AnimalRidingInput } from '../../packages/simulation/src/animals.js';
import type { FireFrame } from '../../packages/simulation/src/fire.js';
import type { StaticSpatialFactory } from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

vi.mock('../../packages/contracts/src/index.js', () => ({
  TICK_HZ: 30,
  parseEquipmentCatalog: (value: unknown) => value,
}));

const EMPTY_FIRE: FireFrame = Object.freeze({ tick: 0, patches: Object.freeze([]) });

function flatTerrain(size = 24, cells = 1): TerrainModel {
  return new TerrainModel(
    { minX: -size, maxX: size, minZ: -size, maxZ: size },
    {
      cellsX: cells,
      cellsZ: cells,
      heightsMeters: Array.from({ length: (cells + 1) ** 2 }, () => 0),
      cells: Array.from({ length: cells ** 2 }, () => ({ surface: 'grass' as const })),
    },
  );
}

function horse(values: Partial<AnimalInitialization> = {}): AnimalInitialization {
  return {
    entityId: 'mount',
    profileId: 'horse-v1',
    positionMeters: { x: 0, y: 0, z: -10 },
    facingRadians: 0,
    ...values,
  };
}

function advance(system: AnimalSystem, tick: number, riding: AnimalRidingInput): void {
  system.advance(tick, {
    warriorStarts: new Map(),
    warriorSweeps: new Map(),
    groundWetnessFraction: 0,
    fire: { ...EMPTY_FIRE, tick },
    flames: [],
    riding: new Map([['mount', riding]]),
    canSeePoint: () => false,
  });
}

describe('S25 mounted horse movement', () => {
  it('holds a reserved horse and rejects riding a non-horse animal', () => {
    const held = new AnimalSystem([horse()], flatTerrain(), []);
    const dog = new AnimalSystem(
      [horse({ entityId: 'mount', profileId: 'dog-v1' })],
      flatTerrain(),
      [],
    );
    try {
      advance(held, 1, {
        destinationMeters: { x: 0, z: 10 },
        gait: 'canter',
        riderLoadKg: 90,
        holding: true,
      });
      expect(held.states[0]).toMatchObject({
        activity: 'resting',
        gait: 'stand',
        speedMetersPerSecond: 0,
        positionMeters: { x: 0, z: -10 },
      });
      expect(() =>
        advance(dog, 1, {
          destinationMeters: { x: 0, z: 10 },
          gait: 'walk',
          riderLoadKg: 70,
        }),
      ).toThrow(/not eligible/i);
    } finally {
      held.dispose();
      dog.dispose();
    }
  });

  it('accounts for rider load, gait fatigue, approach braking and destination arrival', () => {
    const light = new AnimalSystem([horse()], flatTerrain(), []);
    const heavy = new AnimalSystem([horse()], flatTerrain(), []);
    let lightProgress = 0;
    let heavyProgress = 0;
    try {
      for (let tick = 1; tick <= 240; tick += 1) {
        advance(light, tick, {
          destinationMeters: { x: 0, z: 10 },
          gait: 'canter',
          riderLoadKg: 60,
        });
        advance(heavy, tick, {
          destinationMeters: { x: 0, z: 10 },
          gait: 'canter',
          riderLoadKg: 180,
        });
        if (tick === 90) {
          lightProgress = light.states[0].positionMeters.z;
          heavyProgress = heavy.states[0].positionMeters.z;
        }
      }

      expect(lightProgress).toBeGreaterThan(heavyProgress);
      expect(light.states[0].staminaFraction).toBeLessThan(1);
      expect(Math.abs(light.states[0].positionMeters.z - 10)).toBeLessThanOrEqual(0.08);
      expect(light.states[0]).toMatchObject({
        activity: 'ridden',
        gait: 'stand',
        speedMetersPerSecond: 0,
      });
      expect(light.states[0].routeDestinationMeters).toBeUndefined();

      const faceOrder = {
        gait: 'walk',
        riderLoadKg: 60,
        facingRadians: Math.PI / 2,
      } as const;
      advance(light, 241, faceOrder);
      expect(light.states[0].facingRadians).toBeGreaterThan(0);
      expect(light.states[0].facingRadians).toBeLessThan(0.06);
      for (let tick = 242; tick <= 280; tick++) advance(light, tick, faceOrder);
      expect(light.states[0].facingRadians).toBeCloseTo(Math.PI / 2, 8);
    } finally {
      light.dispose();
      heavy.dispose();
    }
  });

  it('uses stopping room when a running pair receives hold', () => {
    const system = new AnimalSystem([horse()], flatTerrain(), []);
    try {
      for (let tick = 1; tick <= 100; tick++)
        advance(system, tick, {
          gait: 'canter',
          riderLoadKg: 74,
          destinationMeters: { x: 0, z: 20 },
        });
      const before = system.states[0];
      expect(before.speedMetersPerSecond).toBeGreaterThan(4);
      for (let tick = 101; tick <= 175; tick++)
        advance(system, tick, { gait: 'walk', riderLoadKg: 74, holding: true });
      const after = system.states[0];
      expect(after.speedMetersPerSecond).toBe(0);
      expect(after.positionMeters.z - before.positionMeters.z).toBeGreaterThan(2);
      expect(after.positionMeters.z - before.positionMeters.z).toBeLessThan(5);
    } finally {
      system.dispose();
    }
  });

  it('plans around a barricade using the horse footprint', () => {
    const barricade: ArenaObstacle = {
      obstacleId: 'barricade',
      boundsMeters: { minX: -3, maxX: 3, minZ: -0.5, maxZ: 0.5 },
      heightMeters: 2,
    };
    const system = new AnimalSystem([horse()], flatTerrain(16, 16), [barricade]);
    let lateralDetour = 0;
    try {
      for (let tick = 1; tick <= 360; tick += 1) {
        advance(system, tick, {
          destinationMeters: { x: 0, z: 10 },
          gait: 'trot',
          riderLoadKg: 85,
        });
        lateralDetour = Math.max(lateralDetour, Math.abs(system.states[0].positionMeters.x));
      }
      expect(lateralDetour).toBeGreaterThan(4);
      expect(system.states[0].positionMeters.z).toBeGreaterThan(5);
    } finally {
      system.dispose();
    }
  });

  it('stops without crossing a barrier that becomes authoritative at speed', () => {
    let barrierEnabled = false;
    const factory: StaticSpatialFactory = () => ({
      sweepIsClear: (sweep) => !barrierEnabled || sweep.to.z < -4,
      diagnostics: () => ({ backend: 'rapier', shapeCasts: 0, overlapChecks: 0 }),
      dispose: () => undefined,
    });
    const system = new AnimalSystem([horse()], flatTerrain(), [], factory);
    try {
      for (let tick = 1; tick <= 50; tick += 1)
        advance(system, tick, {
          destinationMeters: { x: 0, z: 10 },
          gait: 'canter',
          riderLoadKg: 85,
        });
      expect(system.states[0].speedMetersPerSecond).toBeGreaterThan(1);
      barrierEnabled = true;
      for (let tick = 51; tick <= 150; tick += 1)
        advance(system, tick, {
          destinationMeters: { x: 0, z: 10 },
          gait: 'canter',
          riderLoadKg: 85,
        });
      expect(system.states[0].positionMeters.z).toBeLessThan(-4);
      expect(system.states[0]).toMatchObject({ gait: 'stand', speedMetersPerSecond: 0 });
    } finally {
      system.dispose();
    }
  });

  it('commits separate horse injury immediately and turns a surviving mount to flight', () => {
    const system = new AnimalSystem([horse()], flatTerrain(), []);
    try {
      system.injure('mount', 0.2, { x: 2, z: -10 });
      expect(system.states[0]).toMatchObject({
        injuryFraction: 0.2,
        activity: 'resting',
        threatPositionMeters: { x: 2, z: -10 },
      });
      expect(system.states[0].fearFraction).toBeGreaterThan(0);

      advance(system, 1, {
        destinationMeters: { x: 0, z: 10 },
        gait: 'canter',
        riderLoadKg: 85,
      });
      expect(system.states[0].activity).toBe('fleeing');

      system.injure('mount', 1, { x: 2, z: -10 });
      expect(system.states[0]).toMatchObject({
        injuryFraction: 1,
        activity: 'incapacitated',
        gait: 'stand',
        speedMetersPerSecond: 0,
      });
      expect(() => system.injure('unknown', 0.1, { x: 0, z: 0 })).toThrow(/unknown animal/i);
    } finally {
      system.dispose();
    }
  });

  it('can ignore the intended mount while retaining clearance against other animals', () => {
    const system = new AnimalSystem(
      [horse(), horse({ entityId: 'other', positionMeters: { x: 4, y: 0, z: -10 } })],
      flatTerrain(),
      [],
    );
    try {
      expect(system.blocksSweep({ from: { x: 0, z: -10 }, to: { x: 0, z: -10 } }, 0.32)).toBe(true);
      expect(
        system.blocksSweep({ from: { x: 0, z: -10 }, to: { x: 0, z: -10 } }, 0.32, 'mount'),
      ).toBe(false);
      expect(
        system.blocksSweep({ from: { x: 4, z: -10 }, to: { x: 4, z: -10 } }, 0.32, 'mount'),
      ).toBe(true);
    } finally {
      system.dispose();
    }
  });
});
