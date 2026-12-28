import { describe, expect, it, vi } from 'vitest';

import type {
  AnimalInitialization,
  ArenaObstacle,
} from '../../packages/contracts/src/generated.js';
import { AnimalSystem } from '../../packages/simulation/src/animals.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import type { FireFrame } from '../../packages/simulation/src/fire.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import type {
  StaticSpatialFactory,
  StaticSpatialShape,
} from '../../packages/simulation/src/spatial.js';

// Keep this subsystem unit test independent of contract-validator initialization.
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

function initial(
  entityId: string,
  values: Partial<AnimalInitialization> = {},
): AnimalInitialization {
  return {
    entityId,
    profileId: 'dog-v1',
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    roamGait: 'walk',
    roamWaypointsMeters: [{ x: 8, z: 0 }],
    ...values,
  };
}

function advance(
  system: AnimalSystem,
  tick: number,
  values: Partial<Parameters<AnimalSystem['advance']>[1]> = {},
): void {
  system.advance(tick, {
    warriorStarts: new Map(),
    warriorSweeps: new Map(),
    groundWetnessFraction: 0,
    fire: { ...EMPTY_FIRE, tick },
    flames: [],
    canSeePoint: () => false,
    ...values,
  });
}

it('charges the loaded dromedary more effort per metre at a lower led walk ceiling', () => {
  function sampleWalk(loaded: boolean) {
    const system = new AnimalSystem(
      [initial('camel', { profileId: 'dromedary-v1', roamWaypointsMeters: undefined })],
      flatTerrain(),
      [],
    );
    const control = {
      holding: false,
      loaded,
      handlerEntityId: 'handler',
      destinationMeters: { x: 0, z: 20 },
      coupled: {
        maximumTurnRadiansPerSecond: 0.4,
        canCommit: () => true,
        commit: () => {},
        stop: () => {},
      },
    };
    try {
      for (let tick = 1; tick <= 210; tick += 1)
        advance(system, tick, { leading: new Map([['camel', control]]) });
      const walking = system.states[0];
      const hold = new Map([['camel', { ...control, holding: true }]]);
      for (let tick = 211; tick <= 270; tick += 1) advance(system, tick, { leading: hold });
      const rested = system.states[0];
      expect(rested.gait).toBe('stand');
      expect(rested.speedMetersPerSecond).toBe(0);
      expect(rested.staminaFraction).toBeGreaterThan(walking.staminaFraction);
      return {
        speed: walking.speedMetersPerSecond,
        effortPerMetre: (1 - walking.staminaFraction) / walking.positionMeters.z,
      };
    } finally {
      system.dispose();
    }
  }

  const empty = sampleWalk(false);
  const loaded = sampleWalk(true);
  expect(empty.speed).toBeCloseTo(1.35, 10);
  expect(loaded.speed).toBeCloseTo(1.08, 10);
  expect(loaded.effortPerMetre).toBeCloseTo(empty.effortPerMetre * 1.25, 10);
});

describe('S24 free-animal profiles', () => {
  it('publishes deeply immutable measured bodies and provisional level gaits', () => {
    const horse = animalProfile('horse-v1');
    const dog = animalProfile('dog-v1');

    expect(horse).toMatchObject({
      species: 'horse',
      body: {
        withersHeightMeters: 1.32,
        torsoLengthMeters: 1.39,
        shoulderWidthMeters: 0.35,
        pelvisWidthMeters: 0.47,
        clearanceRadiusMeters: 1.22,
      },
      gait: { walkMetersPerSecond: 1.5, trotMetersPerSecond: 3 },
    });
    expect(dog).toMatchObject({
      species: 'dog',
      body: {
        withersHeightMeters: 0.55,
        torsoLengthMeters: 0.64,
        shoulderWidthMeters: 0.23,
        clearanceRadiusMeters: 0.58,
      },
      gait: { walkMetersPerSecond: 1.05, trotMetersPerSecond: 2.1 },
    });
    expect(Object.isFrozen(horse)).toBe(true);
    expect(Object.isFrozen(horse.body)).toBe(true);
    expect(Object.isFrozen(horse.targetSampleHeightsMeters)).toBe(true);
    expect(Object.isFrozen(horse.traversal.surfaceSpeedFactors)).toBe(true);
    expect(() => animalProfile('unknown' as 'dog-v1')).toThrow(/animal profile/i);
  });
});

describe('S24 fixed-tick free-animal movement', () => {
  it('validates centered spawns, duplicate identities, overlap, and each authored waypoint', () => {
    const terrain = flatTerrain();
    const obstacle: ArenaObstacle = {
      obstacleId: 'shed',
      boundsMeters: { minX: 5, maxX: 7, minZ: 5, maxZ: 7 },
      heightMeters: 2,
    };

    expect(
      () =>
        new AnimalSystem([initial('dog', { positionMeters: { x: 0, y: 0.1, z: 0 } })], terrain, []),
    ).toThrow(/terrain/i);
    expect(() => new AnimalSystem([initial('dog'), initial('dog')], terrain, [])).toThrow(
      /unique/i,
    );
    expect(
      () =>
        new AnimalSystem(
          [initial('a'), initial('b', { positionMeters: { x: 0.5, y: 0, z: 0 } })],
          terrain,
          [],
        ),
    ).toThrow(/overlap/i);
    expect(
      () =>
        new AnimalSystem([initial('dog', { roamWaypointsMeters: [{ x: 6, z: 6 }] })], terrain, [
          obstacle,
        ]),
    ).toThrow(/waypoint/i);
  });

  it('accepts individually valid waypoints separated by an impassable wall and serializes retry state', () => {
    const terrain = flatTerrain(10);
    const wall: ArenaObstacle = {
      obstacleId: 'wall',
      boundsMeters: { minX: -10, maxX: 10, minZ: -0.5, maxZ: 0.5 },
      heightMeters: 3,
    };
    const system = new AnimalSystem(
      [
        initial('dog', {
          positionMeters: { x: 0, y: 0, z: -5 },
          roamWaypointsMeters: [{ x: 0, z: 5 }],
        }),
      ],
      terrain,
      [wall],
    );
    try {
      advance(system, 1);
      expect(system.states[0]).toMatchObject({
        entityId: 'dog',
        positionMeters: { x: 0, y: 0, z: -5 },
        routeDestinationMeters: { x: 0, z: 5 },
        routeMeters: [],
      });
      expect(system.states[0].replanAfterTick).toBeGreaterThan(1);
    } finally {
      system.dispose();
    }
  });

  it('advances past roaming waypoints already reached at initialization', () => {
    const system = new AnimalSystem(
      [
        initial('dog', {
          facingRadians: Math.PI / 2,
          roamWaypointsMeters: [
            { x: 0, z: 0 },
            { x: 0, z: 0 },
            { x: 4, z: 0 },
          ],
        }),
      ],
      flatTerrain(),
      [],
    );
    try {
      advance(system, 1);
      expect(system.states[0]).toMatchObject({
        nextWaypointIndex: 2,
        routeDestinationMeters: { x: 4, z: 0 },
      });
      expect(system.states[0].positionMeters.x).toBeGreaterThan(0);
    } finally {
      system.dispose();
    }
  });

  it.each([
    ['horse-v1', 'walk'],
    ['horse-v1', 'trot'],
    ['dog-v1', 'walk'],
    ['dog-v1', 'trot'],
  ] as const)('calibrates the %s %s over ten seconds on level ground', (profileId, roamGait) => {
    const profile = animalProfile(profileId);
    const expectedSpeed =
      roamGait === 'walk' ? profile.gait.walkMetersPerSecond : profile.gait.trotMetersPerSecond;
    const system = new AnimalSystem(
      [
        initial('paced-animal', {
          profileId,
          roamGait,
          facingRadians: Math.PI / 2,
          positionMeters: { x: -16, y: 0, z: 0 },
          roamWaypointsMeters: [{ x: 19, z: 0 }],
        }),
      ],
      flatTerrain(),
      [],
    );
    try {
      advance(system, 1);
      expect(system.states[0].speedMetersPerSecond).toBeGreaterThan(0);
      expect(system.states[0].speedMetersPerSecond).toBeLessThan(expectedSpeed);
      for (let tick = 2; tick <= 300; tick += 1) advance(system, tick);
      const state = system.states[0];
      const distance = state.positionMeters.x + 16;
      const accelerationDistanceLoss =
        expectedSpeed ** 2 / (2 * profile.gait.accelerationMetersPerSecondSquared);
      expect(state.speedMetersPerSecond).toBeCloseTo(expectedSpeed, 7);
      expect(distance).toBeGreaterThan(expectedSpeed * 10 - accelerationDistanceLoss - 0.1);
      expect(distance).toBeLessThan(expectedSpeed * 10);
      expect(state.staminaFraction).toBeLessThan(1);
    } finally {
      system.dispose();
    }
  });

  it('lets the dog use the same gap that rejects the wider horse footprint', () => {
    const terrain = flatTerrain(10);
    const walls: ArenaObstacle[] = [
      {
        obstacleId: 'west',
        boundsMeters: { minX: -10, maxX: -0.85, minZ: -0.4, maxZ: 0.4 },
        heightMeters: 2,
      },
      {
        obstacleId: 'east',
        boundsMeters: { minX: 0.85, maxX: 10, minZ: -0.4, maxZ: 0.4 },
        heightMeters: 2,
      },
    ];
    const route = initial('gate-test', {
      positionMeters: { x: 0, y: 0, z: -4 },
      roamWaypointsMeters: [{ x: 0, z: 4 }],
    });
    const dog = new AnimalSystem([route], terrain, walls);
    const horse = new AnimalSystem([{ ...route, profileId: 'horse-v1' }], terrain, walls);
    try {
      for (let tick = 1; tick <= 240; tick += 1) {
        advance(dog, tick);
        advance(horse, tick);
      }
      expect(dog.states[0].positionMeters.z).toBeGreaterThan(2);
      expect(horse.states[0].positionMeters.z).toBe(-4);
    } finally {
      dog.dispose();
      horse.dispose();
    }
  });

  it('uses the profile clearance shape and returns detached states in stable identifier order', () => {
    const shapes: StaticSpatialShape[] = [];
    const factory: StaticSpatialFactory = (_arena, _obstacles, shape) => {
      shapes.push(shape!);
      return {
        sweepIsClear: () => true,
        liftedSweepIsClear: () => true,
        diagnostics: () => ({ backend: 'rapier', shapeCasts: 0, overlapChecks: 0 }),
        dispose: () => undefined,
      };
    };
    const system = new AnimalSystem(
      [
        initial('z-dog', { positionMeters: { x: 5, y: 0, z: 0 } }),
        initial('a-horse', {
          profileId: 'horse-v1',
          positionMeters: { x: -5, y: 0, z: 0 },
        }),
      ],
      flatTerrain(),
      [],
      factory,
    );
    try {
      expect(system.states.map(({ entityId }) => entityId)).toEqual(['a-horse', 'z-dog']);
      expect(shapes.map(({ radiusMeters }) => radiusMeters).sort()).toEqual([0.58, 1.22]);
      expect(Object.isFrozen(system.states)).toBe(true);
      expect(Object.isFrozen(system.states[0].positionMeters)).toBe(true);
    } finally {
      system.dispose();
    }
  });

  it('rejects motion through warrior starts and accepted sweeps using mixed body radii', () => {
    const blockedStart = new AnimalSystem([initial('dog')], flatTerrain(), []);
    const blockedSweep = new AnimalSystem([initial('dog')], flatTerrain(), []);
    try {
      advance(blockedStart, 1, { warriorStarts: new Map([['warrior', { x: 0.8, z: 0 }]]) });
      advance(blockedSweep, 1, {
        warriorStarts: new Map([['warrior', { x: 2, z: -2 }]]),
        warriorSweeps: new Map([['warrior', { from: { x: 2, z: -2 }, to: { x: -2, z: 2 } }]]),
      });
      expect(blockedStart.states[0].positionMeters).toMatchObject({ x: 0, z: 0 });
      expect(blockedSweep.states[0].positionMeters).toMatchObject({ x: 0, z: 0 });
      expect(blockedStart.blocksSweep({ from: { x: -2, z: 0 }, to: { x: 2, z: 0 } }, 0.32)).toBe(
        true,
      );
    } finally {
      blockedStart.dispose();
      blockedSweep.dispose();
    }
  });

  it('samples heat only along the accepted stationary path when a proposed move is blocked', () => {
    const system = new AnimalSystem([initial('dog')], flatTerrain(), []);
    try {
      for (let tick = 1; tick <= 30; tick += 1) advance(system, tick);
      const before = system.states[0];
      const direction = {
        x: Math.sin(before.facingRadians),
        z: Math.cos(before.facingRadians),
      };
      const firePosition = {
        x: before.positionMeters.x + direction.x * 0.02,
        y: before.positionMeters.y,
        z: before.positionMeters.z + direction.z * 0.02,
      };
      const perpendicular = { x: direction.z, z: -direction.x };
      const crossing = {
        from: {
          x: firePosition.x + perpendicular.x * 2,
          z: firePosition.z + perpendicular.z * 2,
        },
        to: {
          x: firePosition.x - perpendicular.x * 2,
          z: firePosition.z - perpendicular.z * 2,
        },
      };
      system.advance(31, {
        warriorStarts: new Map([['warrior', crossing.from]]),
        warriorSweeps: new Map([['warrior', crossing]]),
        groundWetnessFraction: 0,
        fire: {
          tick: 31,
          patches: [
            {
              patchId: 'narrow-heat',
              positionMeters: firePosition,
              radiusMeters: 0.001,
              fuelFraction: 1,
              moistureFraction: 0,
              flameStrengthFraction: 0,
              heatFraction: 0.001,
              flameHeightMeters: 0,
              smokeStrengthFraction: 0,
              smokeCenterMeters: firePosition,
              smokeRadiusMeters: 0,
              smokeHeightMeters: 0,
            },
          ],
        },
        flames: [],
        canSeePoint: () => false,
      });

      expect(system.states[0]).toMatchObject({
        positionMeters: before.positionMeters,
        speedMetersPerSecond: 0,
        gait: 'stand',
        fearFraction: 0,
        injuryFraction: 0,
      });
    } finally {
      system.dispose();
    }
  });

  it('turns visible or felt fire into subsequent flight and keeps heat injury persistent', () => {
    const system = new AnimalSystem([initial('dog')], flatTerrain(), []);
    const fire: FireFrame = {
      tick: 1,
      patches: [
        {
          patchId: 'fire',
          positionMeters: { x: 1, y: 0, z: 0 },
          radiusMeters: 1,
          fuelFraction: 1,
          moistureFraction: 0,
          flameStrengthFraction: 1,
          heatFraction: 1,
          flameHeightMeters: 2,
          smokeStrengthFraction: 0,
          smokeCenterMeters: { x: 1, y: 0, z: 0 },
          smokeRadiusMeters: 0,
          smokeHeightMeters: 0,
        },
      ],
    };
    const flame = {
      sourceId: 'fire:flame',
      kind: 'flame' as const,
      positionMeters: { x: 1, y: 0, z: 0 },
      radiusMeters: 1,
      heightMeters: 2,
      strengthFraction: 1,
    };
    try {
      system.advance(1, {
        warriorStarts: new Map(),
        warriorSweeps: new Map(),
        groundWetnessFraction: 0,
        fire,
        flames: [flame],
        canSeePoint: () => true,
      });
      const exposed = system.states[0];
      expect(exposed.fearFraction).toBeGreaterThan(0);
      expect(exposed.injuryFraction).toBeGreaterThan(0);
      expect(exposed.threatPositionMeters).toEqual({ x: 1, z: 0 });

      advance(system, 2);
      expect(system.states[0].activity).toBe('fleeing');
      expect(system.states[0].injuryFraction).toBe(exposed.injuryFraction);
      const flightDestination = system.states[0].routeDestinationMeters;
      expect(flightDestination).toBeDefined();
      for (let tick = 3; tick <= 40; tick += 1) advance(system, tick);
      expect(system.states[0]).toMatchObject({
        activity: 'fleeing',
        routeThreatPositionMeters: { x: 1, z: 0 },
        routeDestinationMeters: flightDestination,
      });
      expect(system.states[0].positionMeters).not.toEqual(exposed.positionMeters);
    } finally {
      system.dispose();
    }
  });
});
