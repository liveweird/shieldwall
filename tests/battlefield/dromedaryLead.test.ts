import { Matrix, Vector3 } from '@babylonjs/core';
import { expect, it } from 'vitest';
import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import {
  createPackDeliveryScenario,
  PACK_DELIVERY_CAMEL_ID,
  PACK_DELIVERY_CARGO_ID,
  PACK_DELIVERY_HANDLER_ID,
  PACK_DELIVERY_RECEIVING_POINT,
} from '../../packages/simulation/src/packDeliveryScenario.js';
import { dromedaryLeadPaths, observedDromedaryTeam } from '../../src/battlefield/dromedaryLead.js';

const HALTER_RING = new Vector3(0.127, 2.244, 1.389);

it.each([0, -0.75])(
  'routes a trailing handler around the loaded flank at root height %s',
  (bodyHeight) => {
    const root = Matrix.RotationY(-0.74);
    root.setTranslation(new Vector3(0, bodyHeight, 4));
    const transform = (point: Vector3) => Vector3.TransformCoordinates(point, root);
    const inverse = root.clone().invert();
    const grip = transform(new Vector3(0.4, 1.0 - bodyHeight, -2.52));
    const ring = { point: transform(HALTER_RING), root };
    const { line, tail } = dromedaryLeadPaths(grip, Vector3.Right(), ring, () => 0)!;
    expect(line[0]).toEqual(grip);
    expect(line.at(-1)).toEqual(ring.point);
    expect(tail[0]).toEqual(grip);
    expect(tail.at(-1)!.y).toBeCloseTo(grip.y - 0.245);
    const alongside = line
      .map((point) => Vector3.TransformCoordinates(point, inverse))
      .filter(({ z }) => -1.02 <= z && z <= 0.46);
    expect(alongside.length).toBeGreaterThan(5);
    // The loaded flask extends nearly sixty centimetres from the root at rib height.
    expect(Math.min(...alongside.map(({ x }) => x))).toBeGreaterThan(0.65);
  },
);

it('drapes the lead beside the muzzle and clears uneven ground', () => {
  const grip = new Vector3(0.54, 1.05, 2.35);
  const ring = { point: HALTER_RING, root: Matrix.Identity() };
  const floor = ({ z }: { z: number }) => (z > 1.6 && z < 2.15 ? 1.25 : 0);
  const path = dromedaryLeadPaths(grip, Vector3.Right(), ring, floor)!;
  expect(path.line[0]).toEqual(grip);
  expect(path.line.at(-1)).toEqual(ring.point);
  const onSlope = path.line.filter((point) => floor(point) > 0);
  expect(onSlope.length).toBeGreaterThan(3);
  expect(onSlope.every(({ y }) => y >= 1.305)).toBe(true);
  expect(path.line.every(({ z }) => z > 1.35)).toBe(true);
  expect(
    dromedaryLeadPaths(new Vector3(0.4, 1, -8), Vector3.Right(), ring, () => 0),
  ).toBeUndefined();
});

it('uses only the own visible pack team during transport and releases it after delivery', () => {
  const scenario = createPackDeliveryScenario('wide');
  const observation: FactionObservation = {
    schemaVersion: 1,
    scenarioId: scenario.scenarioId,
    factionId: 'reed',
    tick: 74,
    tickHz: 30,
    battleId: 'water',
    ownEntities: scenario.entities.filter(({ entityId }) => entityId === PACK_DELIVERY_HANDLER_ID),
    ownGroups: [],
    enemyContacts: [],
    animalContacts: [
      {
        entityId: PACK_DELIVERY_CAMEL_ID,
        species: 'dromedary',
        profileId: 'dromedary-v1',
        positionMeters: { x: 0, y: 0, z: -9.5 },
        facingRadians: 0,
        body: animalProfile('dromedary-v1').body,
        activity: 'resting',
        gait: 'stand',
        speedMetersPerSecond: 0,
        observedTick: 74,
        visibility: 'visible',
        packGear: { loaded: true, posture: 'kneeling' },
      },
    ],
  };
  const camel = observation.animalContacts![0];
  expect(observedDromedaryTeam(observation)?.showLead).toBe(true);
  const approach = {
    ...observation,
    tick: 0,
    animalContacts: [
      {
        ...camel,
        observedTick: 0,
        packGear: { loaded: false, posture: 'standing' as const },
      },
    ],
    groundPackContacts: [
      {
        cargoId: PACK_DELIVERY_CARGO_ID,
        positionMeters: { y: 0, ...scenario.packDelivery!.source.packPositionMeters },
        observedTick: 0,
        visibility: 'visible' as const,
      },
    ],
  };
  expect(observedDromedaryTeam(approach)?.showLead).toBe(true);
  expect(observedDromedaryTeam({ ...approach, groundPackContacts: [] })?.showLead).toBe(false);
  expect(observedDromedaryTeam({ ...observation, factionId: 'hill' })).toBeUndefined();
  expect(observedDromedaryTeam({ ...observation, ownEntities: [] })).toBeUndefined();
  expect(
    observedDromedaryTeam({ ...observation, scenarioId: 'dromedary-yard-wide' }),
  ).toBeUndefined();
  expect(
    observedDromedaryTeam({
      ...observation,
      animalContacts: [{ ...camel, visibility: 'last-seen' }],
    }),
  ).toBeUndefined();
  expect(
    observedDromedaryTeam({
      ...observation,
      animalContacts: [{ ...camel, activity: 'fleeing' }],
    })?.showLead,
  ).toBe(false);
  const unloaded = { ...camel, packGear: { loaded: false, posture: 'kneeling' as const } };
  expect(observedDromedaryTeam({ ...observation, animalContacts: [unloaded] })?.showLead).toBe(
    true,
  );
  expect(
    observedDromedaryTeam({
      ...observation,
      animalContacts: [unloaded],
      groundPackContacts: [
        {
          cargoId: PACK_DELIVERY_CARGO_ID,
          positionMeters: { y: 0, ...PACK_DELIVERY_RECEIVING_POINT },
          observedTick: observation.tick,
          visibility: 'visible',
        },
      ],
    })?.showLead,
  ).toBe(false);
});
