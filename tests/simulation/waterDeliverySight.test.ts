import { expect, it } from 'vitest';
import type { AnimalReplayState, PackGear } from '../../packages/contracts/src/index.js';
import {
  AnimalContactMemory,
  animalSeesPoint,
} from '../../packages/simulation/src/animalPerception.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { createPackDeliveryScenario } from '../../packages/simulation/src/packDeliveryScenario.js';
import {
  createObstacleVisibilityGeometry,
  createVisualFrame,
} from '../../packages/simulation/src/perception.js';

it('freezes the standing contact when the loaded camel kneels behind a wall', () => {
  const scenario = createPackDeliveryScenario('wide');
  const observer = {
    ...scenario.entities[0],
    positionMeters: { x: 0, y: 0, z: -5 },
    facingRadians: 0,
  };
  const camel: AnimalReplayState = {
    ...scenario.animals![0],
    positionMeters: { x: 0, y: 0, z: 5 },
    facingRadians: Math.PI,
    activity: 'resting',
    gait: 'stand',
    speedMetersPerSecond: 0,
    staminaFraction: 1,
    injuryFraction: 0,
    fearFraction: 0,
    nextWaypointIndex: 0,
    restUntilTick: 0,
  };
  const geometry = createObstacleVisibilityGeometry([
    {
      obstacleId: 'service-yard-wall',
      boundsMeters: { minX: -4, maxX: 4, minZ: 3.8, maxZ: 4.2 },
      heightMeters: 1.9,
    },
  ]);
  const memory = new AnimalContactMemory();
  const capture = (tick: number, posture: PackGear['posture'], loaded: boolean) =>
    memory.capture(
      ['reed'],
      createVisualFrame(tick, [observer], geometry),
      [camel],
      undefined,
      new Map([[camel.entityId, { posture, loaded }]]),
    );

  capture(1, 'standing', true);
  expect(memory.contactsForFaction('reed')).toMatchObject([
    {
      observedTick: 1,
      visibility: 'visible',
      body: { clearanceRadiusMeters: 1.95 },
      packGear: { posture: 'standing', loaded: true },
    },
  ]);
  capture(2, 'kneeling', false);
  expect(memory.contactsForFaction('reed')).toMatchObject([
    {
      observedTick: 1,
      visibility: 'last-seen',
      packGear: { posture: 'standing', loaded: true },
    },
  ]);
  capture(3, 'standing', false);
  expect(memory.contactsForFaction('reed')).toMatchObject([
    {
      observedTick: 3,
      visibility: 'visible',
      packGear: { posture: 'standing', loaded: false },
    },
  ]);

  const profile = animalProfile(camel.profileId);
  const point = { ...observer.positionMeters, y: 1.62 };
  expect(animalSeesPoint(camel, profile, point, geometry, 80)).toBe(true);
  expect(
    animalSeesPoint(camel, profile, point, geometry, 80, undefined, undefined, 'kneeling'),
  ).toBe(false);
});
