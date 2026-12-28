import { describe, expect, it, vi } from 'vitest';

import type {
  AnimalInitialization,
  ArenaObstacle,
} from '../../packages/contracts/src/generated.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { AnimalSystem } from '../../packages/simulation/src/animals.js';
import type { FireFrame } from '../../packages/simulation/src/fire.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

// Keep this profile test independent of contract-validator initialization.
vi.mock('../../packages/contracts/src/index.js', () => ({
  TICK_HZ: 30,
  parseEquipmentCatalog: (value: unknown) => value,
}));

const EMPTY_FIRE: FireFrame = Object.freeze({ tick: 0, patches: Object.freeze([]) });

function flatTerrain(size = 24): TerrainModel {
  return new TerrainModel(
    { minX: -size, maxX: size, minZ: -size, maxZ: size },
    {
      cellsX: 1,
      cellsZ: 1,
      heightsMeters: [0, 0, 0, 0],
      cells: [{ surface: 'grass' }],
    },
  );
}

function dromedary(
  roamGait: 'walk' | 'trot' | 'pace' = 'walk',
  values: Partial<AnimalInitialization> = {},
): AnimalInitialization {
  return {
    entityId: 'test-dromedary',
    profileId: 'dromedary-v1',
    positionMeters: { x: -18, y: 0, z: 0 },
    facingRadians: Math.PI / 2,
    roamGait,
    roamWaypointsMeters: [{ x: 18, z: 0 }],
    ...values,
  };
}

function advance(system: AnimalSystem, tick: number): void {
  system.advance(tick, {
    warriorStarts: new Map(),
    warriorSweeps: new Map(),
    groundWetnessFraction: 0,
    fire: { ...EMPTY_FIRE, tick },
    flames: [],
    canSeePoint: () => false,
  });
}

function gate(openingMeters: number): ArenaObstacle[] {
  const halfOpening = openingMeters / 2;
  return [
    {
      obstacleId: 'gate-west',
      boundsMeters: { minX: -24, maxX: -halfOpening, minZ: -0.4, maxZ: 0.4 },
      heightMeters: 3,
    },
    {
      obstacleId: 'gate-east',
      boundsMeters: { minX: halfOpening, maxX: 24, minZ: -0.4, maxZ: 0.4 },
      heightMeters: 3,
    },
  ];
}

describe('L03 neutral dromedary profile', () => {
  it('publishes the provisional silhouette, clearance and distinct walk/pace rates', () => {
    const profile = animalProfile('dromedary-v1');

    expect(profile).toMatchObject({
      species: 'dromedary',
      body: {
        withersHeightMeters: 1.82,
        clearanceRadiusMeters: 1.65,
      },
      eyeHeightMeters: 2.42,
      freeMovementFastGait: 'pace',
      gait: {
        walkMetersPerSecond: 1.35,
        paceMetersPerSecond: 4.2,
      },
    });
    expect(Math.max(...profile.targetSampleHeightsMeters)).toBeLessThanOrEqual(2.55);
    expect(Object.isFrozen(profile)).toBe(true);
    expect(Object.isFrozen(profile.body)).toBe(true);
  });

  it.each([
    ['walk', 1.35],
    ['pace', 4.2],
  ] as const)('uses the authored %s gait for free movement', (gait, expectedSpeed) => {
    const system = new AnimalSystem([dromedary(gait)], flatTerrain(), []);
    try {
      for (let tick = 1; tick <= 150; tick += 1) advance(system, tick);
      expect(system.states[0]).toMatchObject({ activity: 'roaming', gait });
      expect(system.states[0].speedMetersPerSecond).toBeCloseTo(expectedSpeed, 7);
      expect(system.states[0].staminaFraction).toBeLessThan(1);
    } finally {
      system.dispose();
    }
  });

  it('paces in fear while retaining neutral condition authority', () => {
    const system = new AnimalSystem([dromedary()], flatTerrain(), []);
    try {
      system.injure('test-dromedary', 0.05, { x: -19, z: 0 });
      advance(system, 1);

      expect(system.states[0]).toMatchObject({
        activity: 'fleeing',
        gait: 'pace',
        injuryFraction: 0.05,
        threatPositionMeters: { x: -19, z: 0 },
      });
      expect(system.states[0].fearFraction).toBeGreaterThan(0);
    } finally {
      system.dispose();
    }
  });

  it('charges fast-gait fatigue for pace over the same travel distance', () => {
    const walking = new AnimalSystem([dromedary('walk')], flatTerrain(), []);
    const pacing = new AnimalSystem([dromedary('pace')], flatTerrain(), []);
    const staminaAfterFiveMeters = (system: AnimalSystem): number => {
      for (let tick = 1; tick <= 300; tick += 1) {
        advance(system, tick);
        if (system.states[0].positionMeters.x >= -13) return system.states[0].staminaFraction;
      }
      throw new Error('Dromedary did not travel five meters.');
    };
    try {
      const walkingStamina = staminaAfterFiveMeters(walking);
      const pacingStamina = staminaAfterFiveMeters(pacing);
      expect(pacingStamina).toBeLessThan(walkingStamina - 0.01);
    } finally {
      walking.dispose();
      pacing.dispose();
    }
  });

  it('rejects cross-profile roaming gaits and any dromedary riding input', () => {
    expect(() => new AnimalSystem([dromedary('trot')], flatTerrain(), [])).toThrow(
      /roam gait trot.*dromedary-v1/i,
    );
    expect(
      () =>
        new AnimalSystem(
          [
            {
              ...dromedary('pace'),
              profileId: 'horse-v1',
              entityId: 'horse',
            },
          ],
          flatTerrain(),
          [],
        ),
    ).toThrow(/roam gait pace.*horse-v1/i);

    const system = new AnimalSystem([dromedary()], flatTerrain(), []);
    try {
      expect(() =>
        system.advance(1, {
          warriorStarts: new Map(),
          warriorSweeps: new Map(),
          groundWetnessFraction: 0,
          fire: { ...EMPTY_FIRE, tick: 1 },
          flames: [],
          riding: new Map([
            [
              'test-dromedary',
              {
                destinationMeters: { x: 0, z: 0 },
                gait: 'walk',
                riderLoadKg: 80,
              },
            ],
          ]),
          canSeePoint: () => false,
        }),
      ).toThrow(/does not support riding or draft/i);
    } finally {
      system.dispose();
    }
  });

  it('keeps the existing horse gate while requiring the wider gate for a dromedary', () => {
    const terrain = flatTerrain();
    const route: Partial<AnimalInitialization> = {
      positionMeters: { x: 0, y: 0, z: -6 },
      facingRadians: 0,
      roamWaypointsMeters: [{ x: 0, z: 6 }],
    };
    const horse = new AnimalSystem(
      [
        {
          entityId: 'horse',
          profileId: 'horse-v1',
          positionMeters: { x: 0, y: 0, z: -6 },
          facingRadians: 0,
          roamGait: 'walk',
          roamWaypointsMeters: [{ x: 0, z: 6 }],
        },
      ],
      terrain,
      gate(2.8),
    );
    const narrowDromedary = new AnimalSystem(
      [dromedary('walk', { ...route, entityId: 'narrow-dromedary' })],
      terrain,
      gate(2.8),
    );
    const wideDromedary = new AnimalSystem(
      [dromedary('walk', { ...route, entityId: 'wide-dromedary' })],
      terrain,
      gate(3.8),
    );
    try {
      for (let tick = 1; tick <= 360; tick += 1) {
        advance(horse, tick);
        advance(narrowDromedary, tick);
        advance(wideDromedary, tick);
      }
      expect(horse.states[0].positionMeters.z).toBeGreaterThan(1);
      expect(narrowDromedary.states[0].positionMeters.z).toBe(-6);
      expect(wideDromedary.states[0].positionMeters.z).toBeGreaterThan(1);
    } finally {
      horse.dispose();
      narrowDromedary.dispose();
      wideDromedary.dispose();
    }
  });

  it('preserves legacy horse and dog profile and fear gait values', () => {
    expect(animalProfile('horse-v1')).toMatchObject({
      species: 'horse',
      body: { clearanceRadiusMeters: 1.22 },
      gait: { walkMetersPerSecond: 1.5, trotMetersPerSecond: 3 },
    });
    expect(animalProfile('dog-v1')).toMatchObject({
      species: 'dog',
      body: { clearanceRadiusMeters: 0.58 },
      gait: { walkMetersPerSecond: 1.05, trotMetersPerSecond: 2.1 },
    });

    const dog = new AnimalSystem(
      [
        {
          entityId: 'dog',
          profileId: 'dog-v1',
          positionMeters: { x: 0, y: 0, z: 0 },
          facingRadians: 0,
        },
      ],
      flatTerrain(),
      [],
    );
    try {
      dog.injure('dog', 0, { x: 0, z: -1 });
      advance(dog, 1);
      expect(dog.states[0]).toMatchObject({ activity: 'fleeing', gait: 'trot' });
    } finally {
      dog.dispose();
    }
  });
});
