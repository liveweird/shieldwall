import { describe, expect, it } from 'vitest';
import type {
  ArenaObstacle,
  FireDefinition,
  ObservedEnvironment,
} from '../../packages/contracts/src/index.js';
import { FireSystem, sampleFireHeat, type FireFrame } from '../../packages/simulation/src/fire.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

const terrain = new TerrainModel(
  { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
  { cellsX: 1, cellsZ: 1, heightsMeters: [0, 0, 0, 0], cells: [{ surface: 'grass' }] },
);

function weather(overrides: Partial<ObservedEnvironment['forcing']> = {}): ObservedEnvironment {
  return {
    forcing: {
      illuminanceLux: 12_000,
      meteorologicalOpticalRangeMeters: 6_000,
      rainMillimetersPerHour: 0,
      relativeHumidityFraction: 0.35,
      windMetersPerSecond: { x: 0, z: 0 },
      ...overrides,
    },
    groundWetnessFraction: 0,
    ambientSightRangeMeters: 80,
  };
}

function definition(overrides: Partial<FireDefinition> = {}): FireDefinition {
  return {
    patches: [
      {
        patchId: 'source',
        positionMeters: { x: 0, z: 0 },
        radiusMeters: 1,
        materialId: 'brush',
        initialFuelFraction: 1,
        initialMoistureFraction: 0.1,
        ignitionTick: 0,
      },
    ],
    ...overrides,
  };
}

function advance(system: FireSystem, throughTick: number, environment = weather()): FireFrame {
  for (let tick = system.current.tick + 1; tick <= throughTick; tick += 1)
    system.advance(tick, environment);
  return system.current;
}

describe('S19a fictional fire domain', () => {
  it('keeps large smoke columns inside the observation geometry limits even in strong winds', () => {
    const forcing = weather({ windMetersPerSecond: { x: 40, z: 40 } });
    const patch = {
      ...definition().patches[0],
      radiusMeters: 6,
      materialId: 'timber' as const,
      initialMoistureFraction: 0,
    };
    const system = new FireSystem({ patches: [patch] }, terrain, [], 41, 5_000, forcing);
    expect(system.current.patches[0].smokeHeightMeters).toBe(18);
    expect(system.current.patches[0].smokeRadiusMeters).toBeLessThanOrEqual(18);
  });

  it('grounds tick-zero ignition and returns detached deeply frozen snapshots', () => {
    const authored = definition();
    const system = new FireSystem(authored, terrain, [], 41, 5_000, weather());
    const first = system.current;
    expect(first.tick).toBe(0);
    expect(first.patches[0]).toMatchObject({
      patchId: 'source',
      positionMeters: { x: 0, y: 0, z: 0 },
      fuelFraction: 1,
    });
    expect(first.patches[0].flameStrengthFraction).toBeGreaterThan(0);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.patches)).toBe(true);
    expect(Object.isFrozen(first.patches[0].positionMeters)).toBe(true);
    authored.patches[0].positionMeters.x = 9;
    expect(system.current.patches[0].positionMeters.x).toBe(0);
    system.advance(1, weather());
    expect(first.tick).toBe(0);
    expect(first.patches[0].fuelFraction).toBe(1);
    expect(() => system.advance(3, weather())).toThrow(/consecutive/);
  });

  it('validates unique ordered geometry and bounded authored ignition', () => {
    const patch = definition().patches[0];
    expect(
      () =>
        new FireSystem(
          definition({ patches: [patch, { ...patch }] }),
          terrain,
          [],
          1,
          10,
          weather(),
        ),
    ).toThrow(/unique/);
    expect(
      () =>
        new FireSystem(
          definition({ patches: [{ ...patch, positionMeters: { x: 11.5, z: 0 } }] }),
          terrain,
          [],
          1,
          10,
          weather(),
        ),
    ).toThrow(/circle/);
    expect(
      () =>
        new FireSystem(
          definition({ patches: [{ ...patch, ignitionTick: 11 }] }),
          terrain,
          [],
          1,
          10,
          weather(),
        ),
    ).toThrow(/ignition/);
  });

  it('uses prior-tick state and stable identifier ordering for simultaneous spread', () => {
    const patches: FireDefinition['patches'] = [
      {
        ...definition().patches[0],
        patchId: 'middle',
        radiusMeters: 0.6,
      },
      {
        ...definition().patches[0],
        patchId: 'near',
        positionMeters: { x: 4, z: 0 },
        radiusMeters: 0.6,
        ignitionTick: undefined,
      },
      {
        ...definition().patches[0],
        patchId: 'far',
        positionMeters: { x: 8, z: 0 },
        radiusMeters: 0.6,
        ignitionTick: undefined,
      },
    ];
    const forward = new FireSystem({ patches }, terrain, [], 7, 2_000, weather());
    const reversed = new FireSystem(
      { patches: [...patches].reverse() },
      terrain,
      [],
      7,
      2_000,
      weather(),
    );
    for (let tick = 1; tick <= 900; tick += 1) {
      forward.advance(tick, weather());
      reversed.advance(tick, weather());
      expect(reversed.current).toEqual(forward.current);
      const near = forward.current.patches.find(({ patchId }) => patchId === 'near')!;
      const far = forward.current.patches.find(({ patchId }) => patchId === 'far')!;
      if (near.flameStrengthFraction > 0) {
        expect(far.flameStrengthFraction).toBe(0);
        for (let laterTick = tick + 1; laterTick <= 1_500; laterTick += 1) {
          forward.advance(laterTick, weather());
          reversed.advance(laterTick, weather());
          expect(reversed.current).toEqual(forward.current);
          if (
            forward.current.patches.find(({ patchId }) => patchId === 'far')!
              .flameStrengthFraction > 0
          )
            return;
        }
        throw new Error('far patch did not ignite from the prior-tick neighbor');
      }
    }
    throw new Error('near patch did not ignite');
  });

  it('dries and spreads downwind while rain and wet ground extinguish flame with residuals', () => {
    const downwind = {
      ...definition().patches[0],
      patchId: 'downwind',
      positionMeters: { x: 3, z: 0 },
      ignitionTick: undefined,
    };
    const upwind = { ...downwind, patchId: 'upwind', positionMeters: { x: -3, z: 0 } };
    const dry = new FireSystem(
      { patches: [definition().patches[0], downwind, upwind] },
      terrain,
      [],
      19,
      2_000,
      weather({ windMetersPerSecond: { x: 7, z: 0 } }),
    );
    advance(dry, 600, weather({ windMetersPerSecond: { x: 7, z: 0 } }));
    const dryById = new Map(dry.current.patches.map((patch) => [patch.patchId, patch]));
    expect(dryById.get('downwind')!.flameStrengthFraction).toBeGreaterThan(0);
    expect(dryById.get('upwind')!.flameStrengthFraction).toBe(0);

    const wetWeather = {
      ...weather({ rainMillimetersPerHour: 80, relativeHumidityFraction: 1 }),
      groundWetnessFraction: 1,
    };
    const wet = new FireSystem(definition(), terrain, [], 19, 2_000, wetWeather);
    for (let tick = 1; tick <= 180 && wet.current.patches[0].flameStrengthFraction > 0; tick++)
      wet.advance(tick, wetWeather);
    expect(wet.current.patches[0].flameStrengthFraction).toBe(0);
    expect(wet.current.patches[0].fuelFraction).toBeGreaterThan(0);
    expect(wet.current.patches[0].smokeStrengthFraction).toBeGreaterThan(0);
    expect(wet.current.patches[0].heatFraction).toBeGreaterThan(0);
    advance(wet, 1_000, wetWeather);
    expect(wet.current.patches[0].smokeStrengthFraction).toBe(0);
    expect(wet.current.patches[0].heatFraction).toBe(0);
  });

  it('burns fuel out and samples the strongest closest unshielded path including stationary points', () => {
    const system = new FireSystem(definition(), terrain, [], 3, 20_000, weather());
    advance(system, 5_000);
    expect(system.current.patches[0]).toMatchObject({
      fuelFraction: 0,
      flameStrengthFraction: 0,
    });

    const frame: FireFrame = {
      tick: 1,
      patches: [
        {
          patchId: 'hot',
          positionMeters: { x: 0, y: 0, z: 0 },
          radiusMeters: 1,
          fuelFraction: 0.5,
          moistureFraction: 0,
          flameStrengthFraction: 1,
          heatFraction: 1,
          flameHeightMeters: 2,
          smokeStrengthFraction: 0.5,
          smokeCenterMeters: { x: 0, y: 2, z: 0 },
          smokeRadiusMeters: 2,
          smokeHeightMeters: 3,
        },
      ],
    };
    expect(sampleFireHeat(frame, { x: 2, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, [])).toMatchObject({
      strengthFraction: expect.any(Number),
      sourcePositionMeters: { x: 0 },
    });
    const wall: ArenaObstacle = {
      obstacleId: 'wall',
      boundsMeters: { minX: 0.5, maxX: 0.7, minZ: -1, maxZ: 1 },
      heightMeters: 3,
    };
    expect(sampleFireHeat(frame, { x: 2, y: 1, z: 0 }, { x: 3, y: 1, z: 0 }, [wall])).toEqual({
      strengthFraction: 0,
    });
  });
});
