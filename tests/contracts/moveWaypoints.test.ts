import { expect, it } from 'vitest';
import {
  ContractError,
  MAX_MOVE_WAYPOINTS,
  parseCommand,
  parseCommandOutcome,
} from '../../packages/contracts/src/index.js';

const command = {
  schemaVersion: 1,
  battleId: 'waypoint-test',
  issuerFactionId: 'blue',
  groupId: 'blue-line',
  groupRevision: 1,
  commandId: 'advance',
  order: { kind: 'move', destinationMeters: { x: 0, z: 0 } },
};

const withSuffix = (remainingWaypointsMeters: unknown) => ({
  ...command,
  order: { ...command.order, remainingWaypointsMeters },
});

it('accepts a legacy move and preserves a full eight-stop plan in submitted order', () => {
  expect(MAX_MOVE_WAYPOINTS).toBe(8);
  expect(parseCommand(command)).toEqual(command);
  const maximum = withSuffix(Array.from({ length: 7 }, (_, index) => ({ x: index + 1, z: 4 })));
  expect(parseCommand(maximum)).toEqual(maximum);
});

it('preserves independent, optional facings on the current stop and waypoint suffix', () => {
  const plan = {
    ...command,
    order: {
      ...command.order,
      destinationFacingRadians: 0,
      remainingWaypointsMeters: [
        { x: 1, z: 2, facingRadians: Math.PI },
        { x: 3, z: 4 },
      ],
    },
  };
  expect(parseCommand(plan)).toEqual(plan);
});

it.each([-0.01, Math.PI * 2, Infinity, '0', null])(
  'rejects invalid facing %s on any stop',
  (facing) => {
    expect(() =>
      parseCommand({ ...command, order: { ...command.order, destinationFacingRadians: facing } }),
    ).toThrow(ContractError);
    expect(() => parseCommand(withSuffix([{ x: 1, z: 2, facingRadians: facing }]))).toThrow(
      ContractError,
    );
  },
);

it('rejects empty or oversized suffixes and malformed ground points', () => {
  for (const suffix of [
    [],
    Array.from({ length: 8 }, () => ({ x: 1, z: 1 })),
    [{ x: 0 }],
    [{ x: 0, y: 1, z: 0 }],
    [{ x: Infinity, z: 1 }],
  ]) {
    expect(() => parseCommand(withSuffix(suffix))).toThrow(ContractError);
  }
  expect(() =>
    parseCommand({
      ...command,
      order: { kind: 'hold', remainingWaypointsMeters: [{ x: 1, z: 1 }] },
    }),
  ).toThrow(ContractError);
});

it('accepts a single queued stop with an optional facing and disallows courier delivery', () => {
  const append = {
    ...command,
    order: { kind: 'queue-waypoint', waypoint: { x: 2, z: 3, facingRadians: 0 } },
  };
  expect(parseCommand(append)).toEqual(append);
  expect(() => parseCommand({ ...append, delivery: 'courier' })).toThrow(ContractError);
  expect(() =>
    parseCommand({ ...append, order: { ...append.order, waypoint: { x: 2, z: 3, y: 1 } } }),
  ).toThrow(ContractError);
  const rejected = {
    schemaVersion: 1,
    commandId: append.commandId,
    status: 'rejected',
    rejectedTick: 0,
    reason: 'waypoint-queue-full',
  };
  expect(parseCommandOutcome(rejected)).toEqual(rejected);
});

it('accepts exact route references and validates an unavailable-stop outcome', () => {
  const remove = {
    ...command,
    order: { kind: 'remove-waypoint', target: { commandId: 'original', index: 7 } },
  };
  expect(parseCommand(remove)).toEqual(remove);
  expect(() => parseCommand({ ...remove, delivery: 'courier' })).toThrow(ContractError);
  for (const index of [-1, 0.1, 8, '0', undefined]) {
    expect(() =>
      parseCommand({
        ...remove,
        order: { ...remove.order, target: { commandId: 'original', index } },
      }),
    ).toThrow(ContractError);
  }
  const rejected = {
    schemaVersion: 1,
    commandId: remove.commandId,
    status: 'rejected',
    rejectedTick: 0,
    reason: 'waypoint-unavailable',
  };
  expect(parseCommandOutcome(rejected)).toEqual(rejected);
  const cancelled = {
    schemaVersion: 1,
    commandId: remove.commandId,
    status: 'cancelled',
    acceptedTick: 0,
    cancelledTick: 1,
    sequence: 0,
    reason: 'waypoint-unavailable',
  };
  expect(parseCommandOutcome(cancelled)).toEqual(cancelled);
});

it('accepts direct targeted stops and both outcomes for an unavailable target', () => {
  const attack = { ...command, order: { kind: 'queue-attack', targetEntityId: 'opponent' } };
  expect(parseCommand(attack)).toEqual(attack);
  expect(() => parseCommand({ ...attack, delivery: 'courier' })).toThrow(ContractError);
  expect(() => parseCommand({ ...attack, order: { kind: 'queue-attack' } })).toThrow(ContractError);
  expect(() => parseCommand({ ...attack, order: { ...attack.order, x: 2, z: 3 } })).toThrow(
    ContractError,
  );
  const rejected = {
    schemaVersion: 1,
    commandId: attack.commandId,
    status: 'rejected',
    rejectedTick: 0,
    reason: 'target-unavailable',
  };
  const cancelled = {
    schemaVersion: 1,
    commandId: attack.commandId,
    status: 'cancelled',
    acceptedTick: 0,
    cancelledTick: 1,
    sequence: 0,
    reason: 'target-unavailable',
  };
  expect(parseCommandOutcome(rejected)).toEqual(rejected);
  expect(parseCommandOutcome(cancelled)).toEqual(cancelled);
});
