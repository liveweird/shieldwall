import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseCommand,
  parseCommandOutcome,
  parseFactionObservation,
  parseScenario,
  parseWorkerRequest,
  parseWorkerResponse,
  type Command,
  type Scenario,
  type WorkerRequest,
} from '../../packages/contracts/src/index.js';

const scenario: Scenario = {
  schemaVersion: 1,
  scenarioId: 'ford-test',
  rulesetId: 'm1-command-v1',
  seed: 404,
  tickHz: 30,
  arenaBoundsMeters: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
  contactPolicy: 'hidden',
  factionIds: ['reed', 'hill'],
  entities: [
    {
      entityId: 'reed-1',
      factionId: 'reed',
      speciesId: 'human',
      capabilities: ['group-movement'],
      positionMeters: { x: -5, y: 0, z: 0 },
      facingRadians: 0,
    },
    {
      entityId: 'hill-1',
      factionId: 'hill',
      speciesId: 'human',
      capabilities: ['group-movement'],
      positionMeters: { x: 5, y: 0, z: 0 },
      facingRadians: Math.PI,
    },
  ],
  groups: [
    { groupId: 'reed-line', factionId: 'reed', memberIds: ['reed-1'] },
    { groupId: 'hill-line', factionId: 'hill', memberIds: ['hill-1'] },
  ],
};

const command: Command = {
  schemaVersion: 1,
  battleId: 'battle-1',
  commandId: 'move-1',
  issuerFactionId: 'reed',
  groupId: 'reed-line',
  groupRevision: 1,
  order: { kind: 'move', destinationMeters: { x: 5, z: -6 } },
};

describe('versioned battle contracts', () => {
  it('accepts a roster, command, outcome and faction observation with explicit identities and units', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(parseCommand(command)).toEqual(command);
    expect(
      parseCommandOutcome({
        schemaVersion: 1,
        commandId: 'move-1',
        status: 'accepted',
        acceptedTick: 0,
        executeTick: 1,
        sequence: 0,
      }),
    ).toMatchObject({ status: 'accepted', executeTick: 1 });
    expect(
      parseFactionObservation({
        schemaVersion: 1,
        battleId: 'battle-1',
        scenarioId: 'ford-test',
        factionId: 'reed',
        tick: 0,
        tickHz: 30,
        ownEntities: [scenario.entities[0]],
        ownGroups: [],
        enemyContacts: [],
      }),
    ).toMatchObject({ factionId: 'reed', tick: 0 });
  });

  it('rejects unsupported version, unknown fields, invalid discriminants and nonfinite numbers', () => {
    expect(() => parseScenario({ ...scenario, schemaVersion: 2 })).toThrow(ContractError);
    try {
      parseScenario({ ...scenario, schemaVersion: 2 });
    } catch (error) {
      expect(error).toMatchObject({ code: 'unsupported-version' });
    }
    for (const invalid of [
      { ...command, extra: true },
      { ...command, commandId: '' },
      { ...command, groupRevision: 0 },
      { ...command, groupRevision: Number.MAX_SAFE_INTEGER + 1 },
      { ...command, order: { kind: 'teleport' } },
      { ...command, order: { kind: 'hold', destinationMeters: { x: 0, z: 0 } } },
      { ...command, order: { kind: 'move', destinationMeters: { x: Infinity, z: 0 } } },
      { ...command, order: { kind: 'move', destinationMeters: { x: NaN, z: 0 } } },
    ]) {
      expect(() => parseCommand(invalid)).toThrow(ContractError);
    }
    expect(() => parseScenario({ ...scenario, tickHz: 60 })).toThrow(ContractError);
    expect(() => parseScenario({ ...scenario, factionIds: ['reed', 'reed'] })).toThrow(
      ContractError,
    );
  });

  it('validates worker control messages and separates protocol errors from command outcomes', () => {
    const request: WorkerRequest = {
      schemaVersion: 1,
      messageKind: 'request',
      requestId: 'rate-1',
      payload: { kind: 'set-rate', rate: 4 },
    };
    expect(parseWorkerRequest(request)).toEqual(request);
    expect(() =>
      parseWorkerRequest({ ...request, payload: { kind: 'set-rate', rate: 3 } }),
    ).toThrow(ContractError);
    expect(
      parseWorkerResponse({
        schemaVersion: 1,
        messageKind: 'response',
        requestId: 'rate-1',
        payload: {
          kind: 'error',
          code: 'not-initialized',
          message: 'Initialize the battle first.',
        },
      }),
    ).toMatchObject({ payload: { kind: 'error' } });
    expect(() =>
      parseCommandOutcome({
        schemaVersion: 1,
        commandId: 'move-1',
        status: 'executed',
        executeTick: 1,
      }),
    ).toThrow(ContractError);
  });
});
