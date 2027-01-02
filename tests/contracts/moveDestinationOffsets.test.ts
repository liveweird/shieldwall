import { expect, it } from 'vitest';
import {
  ContractError,
  parseFactionObservation,
  parseWorkerRequest,
} from '../../packages/contracts/src/index.js';
import { createFordScenario } from '../../packages/simulation/src/terrainScenario.js';

const observation = {
  schemaVersion: 1,
  battleId: 'endpoint-contract',
  scenarioId: 'endpoint-contract',
  factionId: 'reed',
  tick: 0,
  tickHz: 30,
  ownEntities: [],
  enemyContacts: [],
};
const group = {
  groupId: 'reed-line',
  revision: 1,
  memberIds: ['reed-1'],
  activeOrder: { kind: 'hold' },
};
const v2Observation = { ...observation, rulesetId: 'm3-weather-v2' };

it.each(['m3-weather-v2', 'm4-cover-routing-v1'])(
  'allows own endpoint offsets for %s',
  (rulesetId) => {
    const maximumOffsets = Array.from({ length: 200 }, (_, x) => ({ x: x - 100, z: 0.25 }));
    for (const ownGroup of [
      group,
      { ...group, moveDestinationOffsetsMeters: [] },
      { ...group, moveDestinationOffsetsMeters: maximumOffsets },
    ]) {
      const input = { ...observation, rulesetId, ownGroups: [ownGroup] };
      expect(parseFactionObservation(input)).toEqual(input);
    }
  },
);

it('rejects malformed or oversized offsets and offsets on enemy contacts', () => {
  for (const moveDestinationOffsetsMeters of [
    [{ x: 0 }],
    [{ x: 0, y: 0, z: 0 }],
    [{ x: Infinity, z: 0 }],
    Array.from({ length: 201 }, (_, x) => ({ x, z: 0 })),
  ]) {
    expect(() =>
      parseFactionObservation({
        ...v2Observation,
        ownGroups: [{ ...group, moveDestinationOffsetsMeters }],
      }),
    ).toThrow(ContractError);
  }
  expect(() =>
    parseFactionObservation({
      ...v2Observation,
      ownGroups: [group],
      enemyContacts: [
        {
          entityId: 'hill-1',
          observedTick: 0,
          visibility: 'visible',
          positionMeters: { x: 0, y: 0, z: 0 },
          moveDestinationOffsetsMeters: [{ x: 0, z: 0 }],
        },
      ],
    }),
  ).toThrow(ContractError);
});

it('rejects endpoint offsets for rulesets without the preflight capability', () => {
  const ownGroups = [{ ...group, moveDestinationOffsetsMeters: [{ x: 0, z: 0 }] }];
  expect(() => parseFactionObservation({ ...observation, ownGroups })).toThrow(ContractError);
  expect(() =>
    parseFactionObservation({ ...observation, rulesetId: 'm3-weather-v1', ownGroups }),
  ).toThrow(ContractError);
  expect(
    parseFactionObservation({ ...observation, rulesetId: 'm3-weather-v1', ownGroups: [group] }),
  ).toHaveProperty('ownGroups', [group]);
});

it('allows endpoint offsets on a marked ordinary terrain observation', () => {
  const input = {
    ...observation,
    rulesetId: 'm3-terrain-v1',
    includesMoveDestinationOffsets: true,
    ownGroups: [{ ...group, moveDestinationOffsetsMeters: [{ x: 0.75, z: 0 }] }],
  };
  expect(parseFactionObservation(input)).toEqual(input);
  expect(() =>
    parseFactionObservation({ ...input, includesMoveDestinationOffsets: false }),
  ).toThrow(ContractError);
});

it('accepts only a true opt-in on player initialization', () => {
  const request = {
    schemaVersion: 1,
    messageKind: 'request',
    requestId: 'ford-preview',
    payload: {
      kind: 'initialize',
      battleId: 'endpoint-contract',
      scenario: createFordScenario(),
      playerFactionId: 'reed',
      initialRate: 0,
      includeMoveDestinationOffsets: true,
    },
  };
  expect(parseWorkerRequest(request)).toEqual(request);
  expect(() =>
    parseWorkerRequest({
      ...request,
      payload: { ...request.payload, includeMoveDestinationOffsets: false },
    }),
  ).toThrow(ContractError);

  const { playerFactionId, ...payload } = request.payload;
  expect(() =>
    parseWorkerRequest({
      ...request,
      payload: { ...payload, kind: 'initialize-spectator', viewFactionId: playerFactionId },
    }),
  ).toThrow(ContractError);
});
