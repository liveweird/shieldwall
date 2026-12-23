import { expect, it } from 'vitest';

import { ContractError } from '../../packages/contracts/src/index.js';
import { runHeadless } from '../../packages/simulation/src/headless.js';

import { BattleSession } from '../../packages/simulation/src/session.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';

const scenario = {
  schemaVersion: 1 as const,
  scenarioId: 'replay-skirmish',
  rulesetId: 'm1-command-v1',
  seed: 7,
  tickHz: 30 as const,
  arenaBoundsMeters: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
  factionIds: ['blue', 'red'],
  entities: [
    {
      entityId: 'b',
      factionId: 'blue',
      speciesId: 'human',
      capabilities: ['group-movement' as const],
      positionMeters: { x: -1, y: 0, z: 0 },
      facingRadians: 0,
    },
    {
      entityId: 'r',
      factionId: 'red',
      speciesId: 'human',
      capabilities: ['group-movement' as const],
      positionMeters: { x: 1, y: 0, z: 0 },
      facingRadians: 3,
    },
  ],
  groups: [
    { groupId: 'bg', factionId: 'blue', memberIds: ['b'] },
    { groupId: 'rg', factionId: 'red', memberIds: ['r'] },
  ],
  contactPolicy: 'hidden' as const,
};

function command(commandId: string, groupRevision = 1) {
  return {
    schemaVersion: 1 as const,
    battleId: 'replay-battle',
    commandId,
    issuerFactionId: 'blue',
    groupId: 'bg',
    groupRevision,
    order: { kind: 'hold' as const },
  };
}

it('replays accepted, rejected, duplicate, and conflicting ingress deterministically', () => {
  const session = new BattleSession('replay-battle', scenario);
  session.submit('blue', command('hold'));
  session.submit('blue', command('stale', 2));
  session.advanceTicks(1);
  session.submit('blue', command('hold'));
  session.submit('blue', {
    ...command('hold'),
    order: { kind: 'move', destinationMeters: { x: 2, z: 2 } },
  });
  session.advanceTicks(3);

  const trace = session.exportTrace();
  const replayed = replayTrace(trace);
  expect(replayed.exportTrace()).toEqual(trace);
  expect(replayed.observe('blue')).toEqual(session.observe('blue'));
});

it('rejects traces whose recorded final outcomes do not match replay', () => {
  const session = new BattleSession('replay-battle', scenario);
  session.submit('blue', command('hold'));
  session.advanceTicks(1);
  const trace = session.exportTrace();
  trace.commands[0].outcome = {
    schemaVersion: 1,
    commandId: 'hold',
    status: 'rejected',
    rejectedTick: 0,
    reason: 'stale-group',
  };

  expect(() => replayTrace(trace)).toThrowError(
    expect.objectContaining<Partial<ContractError>>({ code: 'invalid-payload' }),
  );
});

it('rejects replay metadata drift and malformed headless input at ingress', () => {
  const session = new BattleSession('replay-battle', scenario);
  const trace = session.exportTrace();
  trace.build = 'other-build';
  expect(() => replayTrace(trace)).toThrow(ContractError);

  expect(() => runHeadless({ schemaVersion: 1, battleId: 'missing-fields' })).toThrowError(
    expect.objectContaining<Partial<ContractError>>({ code: 'invalid-payload' }),
  );
  expect(() =>
    runHeadless({
      schemaVersion: 1,
      battleId: 'replay-battle',
      scenario,
      commands: [
        {
          receivedTick: 2,
          boundFactionId: 'blue',
          command: command('late'),
        },
      ],
      finalTick: 1,
    }),
  ).toThrowError(expect.objectContaining<Partial<ContractError>>({ code: 'invalid-payload' }));
});
