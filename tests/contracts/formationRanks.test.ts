import { expect, it } from 'vitest';
import { ContractError, parseCommand } from '../../packages/contracts/src/index.js';

const commandWithFormation = (formation: unknown) => ({
  schemaVersion: 1,
  battleId: 'rank-orders',
  commandId: 'form-ranks',
  issuerFactionId: 'blue',
  groupId: 'blue-line',
  groupRevision: 1,
  order: { kind: 'form', formation },
});

it.each([
  { filesPerRank: 4, facingRadians: 0 },
  { filesPerRank: 2, rankCount: 5, facingRadians: 0 },
  { filesPerRank: 4, rankCount: 3, shape: 'wedge', facingRadians: 0 },
])('preserves accepted formation fields %j', (formation) => {
  const command = commandWithFormation(formation);
  expect(parseCommand(command)).toEqual(command);
});

it.each([
  { rankCount: 0 },
  { rankCount: 201 },
  { rankCount: 1.5 },
  { rankCount: '3' },
  { shape: 'line' },
  { shape: null },
])('rejects malformed formation fields %j', (fields) => {
  expect(() =>
    parseCommand(commandWithFormation({ filesPerRank: 4, facingRadians: 0, ...fields })),
  ).toThrow(ContractError);
});
