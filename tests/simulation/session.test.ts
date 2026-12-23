import { describe, expect, it } from 'vitest';

import { ContractError, parseCommand, parseScenario } from '../../packages/contracts/src/index.js';
import { createDemoScenario } from '../../packages/simulation/src/demoScenario.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

function scenario(contactPolicy: 'hidden' | 'all-visible-sandbox' = 'hidden') {
  return {
    schemaVersion: 1 as const,
    scenarioId: 'test-skirmish',
    rulesetId: 'm1-command-v1',
    seed: 42,
    tickHz: 30 as const,
    arenaBoundsMeters: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
    factionIds: ['blue', 'red'],
    entities: [
      {
        entityId: 'blue-1',
        factionId: 'blue',
        speciesId: 'human',
        capabilities: ['group-movement' as const],
        positionMeters: { x: -5, y: 0, z: 0 },
        facingRadians: 0,
      },
      {
        entityId: 'red-1',
        factionId: 'red',
        speciesId: 'human',
        capabilities: ['group-movement' as const],
        positionMeters: { x: 5, y: 0, z: 0 },
        facingRadians: Math.PI,
      },
    ],
    groups: [
      { groupId: 'blue-group', factionId: 'blue', memberIds: ['blue-1'] },
      { groupId: 'red-group', factionId: 'red', memberIds: ['red-1'] },
    ],
    contactPolicy,
  };
}

function command(commandId = 'move-1') {
  return {
    schemaVersion: 1 as const,
    battleId: 'battle-1',
    commandId,
    issuerFactionId: 'blue',
    groupId: 'blue-group',
    groupRevision: 1,
    order: { kind: 'move' as const, destinationMeters: { x: 2, z: 3 } },
  };
}

describe('battle session ingress', () => {
  it('distinguishes unsupported versions from malformed payloads', () => {
    expect(() => parseScenario({ ...scenario(), schemaVersion: 2 })).toThrowError(
      expect.objectContaining({ code: 'unsupported-version' }),
    );
    expect(() => parseCommand({ ...command(), unexpected: true })).toThrowError(
      expect.objectContaining({ code: 'invalid-payload' }),
    );
  });

  it('validates references atomically and isolates mutable scenario input', () => {
    const invalid = scenario();
    invalid.groups[1] = { ...invalid.groups[1], memberIds: ['blue-1'] };
    expect(() => new BattleSession('battle-1', invalid)).toThrow(ContractError);

    const input = scenario();
    const session = new BattleSession('battle-1', input);
    input.entities[0].positionMeters.x = 999;
    input.groups[0].memberIds[0] = 'red-1';
    expect(session.observe('blue').ownEntities[0].positionMeters.x).toBe(-5);
    expect(session.observe('blue').ownGroups[0].memberIds).toEqual(['blue-1']);
  });

  it('does not disclose whether an unavailable recipient is absent or enemy-owned', () => {
    const session = new BattleSession('battle-1', scenario());
    const missing = session.submit('blue', { ...command('missing'), groupId: 'absent' });
    const enemy = session.submit('blue', { ...command('enemy'), groupId: 'red-group' });
    expect(missing).toMatchObject({ status: 'rejected', reason: 'recipient-unavailable' });
    expect(enemy).toMatchObject({ status: 'rejected', reason: 'recipient-unavailable' });
  });

  it('caches duplicates by authority and rejects normalized-key conflicts without overwriting', () => {
    const session = new BattleSession('battle-1', scenario());
    const accepted = session.submit('blue', command());
    const reordered = {
      order: { destinationMeters: { z: 3, x: 2 }, kind: 'move' },
      groupRevision: 1,
      groupId: 'blue-group',
      issuerFactionId: 'blue',
      commandId: 'move-1',
      battleId: 'battle-1',
      schemaVersion: 1,
    };
    expect(session.submit('blue', reordered)).toEqual(accepted);
    expect(session.submit('blue', { ...command(), order: { kind: 'hold' } })).toMatchObject({
      status: 'rejected',
      reason: 'id-conflict',
    });

    session.advanceTicks(1);
    expect(session.submit('blue', command())).toMatchObject({ status: 'executed', executeTick: 1 });
  });

  it('executes sequentially at tick + 1 and supersedes an earlier valid pending order', () => {
    const session = new BattleSession('battle-1', scenario());
    session.submit('blue', command('first'));
    session.submit('blue', { ...command('second'), order: { kind: 'hold' } });
    expect(session.commandOutcomes('blue')).toEqual([
      expect.objectContaining({ commandId: 'first', status: 'cancelled', reason: 'superseded' }),
      expect.objectContaining({ commandId: 'second', status: 'accepted' }),
    ]);
    expect(session.advanceTicks(1)).toEqual([
      expect.objectContaining({ commandId: 'second', status: 'executed', executeTick: 1 }),
    ]);

    const trace = session.exportTrace();
    expect(trace.commands[0].outcome).toMatchObject({ status: 'cancelled', reason: 'superseded' });
    expect(trace.commands[1].outcome).toMatchObject({ status: 'executed', executeTick: 1 });
    expect(session.observe('blue').ownGroups[0].activeOrder).toEqual({ kind: 'hold' });
  });

  it('creates detached 12v12 demo scenarios with stable group IDs', () => {
    const first = createDemoScenario();
    first.entities[0].positionMeters.x = 999;
    const second = createDemoScenario();
    expect(second.entities).toHaveLength(24);
    expect(second.entities[0].positionMeters.x).not.toBe(999);
    expect(second.groups.map((group) => group.groupId)).toEqual([
      'reed-line',
      'reed-reserve',
      'hill-line',
    ]);
  });

  it('returns detached observations and exposes only contact-safe enemy fields', () => {
    const hidden = new BattleSession('battle-1', scenario());
    expect(hidden.observe('blue').enemyContacts).toEqual([]);

    const visible = new BattleSession('battle-1', scenario('all-visible-sandbox'));
    const observation = visible.observe('blue');
    expect(observation.enemyContacts).toEqual([
      {
        entityId: 'red-1',
        observedTick: 0,
        visibility: 'visible',
        positionMeters: { x: 5, y: 0, z: 0 },
      },
    ]);
    expect(observation.enemyContacts[0]).not.toHaveProperty('factionId');
    observation.ownEntities[0].positionMeters.x = 123;
    expect(visible.observe('blue').ownEntities[0].positionMeters.x).toBe(-5);
  });
});
