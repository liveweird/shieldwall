import { expect, it } from 'vitest';
import { ContractError, parseFactionObservation } from '../../packages/contracts/src/index.js';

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

it('allows omitted, empty and bounded X/Z endpoint offsets in an own group', () => {
  const maximumOffsets = Array.from({ length: 200 }, (_, x) => ({ x: x - 100, z: 0.25 }));
  for (const ownGroup of [
    group,
    { ...group, moveDestinationOffsetsMeters: [] },
    { ...group, moveDestinationOffsetsMeters: maximumOffsets },
  ]) {
    const input = { ...v2Observation, ownGroups: [ownGroup] };
    expect(parseFactionObservation(input)).toEqual(input);
  }
});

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

it('keeps endpoint offsets exclusive to v2 faction observations', () => {
  const ownGroups = [{ ...group, moveDestinationOffsetsMeters: [{ x: 0, z: 0 }] }];
  expect(() => parseFactionObservation({ ...observation, ownGroups })).toThrow(ContractError);
  expect(() =>
    parseFactionObservation({ ...observation, rulesetId: 'm3-weather-v1', ownGroups }),
  ).toThrow(ContractError);
  expect(
    parseFactionObservation({ ...observation, rulesetId: 'm3-weather-v1', ownGroups: [group] }),
  ).toHaveProperty('ownGroups', [group]);
});
