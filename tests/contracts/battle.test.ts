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

  it('allows interrupted recovery only in the wound interruption ruleset and without a resolved strike', () => {
    const observation = {
      schemaVersion: 1,
      battleId: 'battle-1',
      scenarioId: 'wound-interruption',
      rulesetId: 'l19-wound-interruption-v1',
      factionId: 'reed',
      tick: 9,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [],
    };
    const contact = {
      entityId: 'hill-1',
      observedTick: 9,
      visibility: 'visible',
      positionMeters: { x: 0, y: 0, z: 1 },
    };
    const recovery = { phase: 'recovery', phaseStartedTick: 9, phaseEndsTick: 27 };
    const interrupted = { ...recovery, attackInterrupted: true };
    const resolved = { ...recovery, strikeResolved: true };
    const conflicting = { ...interrupted, strikeResolved: true };
    const perspectives = [
      { ownEntities: [{ ...scenario.entities[0], meleeState: interrupted }] },
      { enemyContacts: [{ ...contact, meleeState: interrupted }] },
    ];
    for (const perspective of perspectives) {
      const current = { ...observation, ...perspective };
      expect(parseFactionObservation(current)).toEqual(current);
      for (const rulesetId of [undefined, 'l13-engagement-stance-v1']) {
        expect(() => parseFactionObservation({ ...current, rulesetId })).toThrow(ContractError);
      }
    }
    const conflicts = [
      { ownEntities: [{ ...scenario.entities[0], meleeState: conflicting }] },
      { enemyContacts: [{ ...contact, meleeState: conflicting }] },
    ];
    for (const perspective of conflicts) {
      expect(() => parseFactionObservation({ ...observation, ...perspective })).toThrow(
        ContractError,
      );
    }
    expect(
      parseFactionObservation({
        ...observation,
        rulesetId: 'l17-melee-cadence-v2',
        ownEntities: [{ ...scenario.entities[0], meleeState: resolved }],
      }),
    ).toMatchObject({ ownEntities: [{ meleeState: resolved }] });
  });

  it('requires an engagement stance only when the observation identifies a supporting ruleset', () => {
    const group = {
      groupId: 'reed-line',
      revision: 1,
      memberIds: ['reed-1'],
      activeOrder: { kind: 'hold' },
    };
    const observation = {
      schemaVersion: 1,
      battleId: 'battle-1',
      scenarioId: scenario.scenarioId,
      factionId: 'reed',
      tick: 0,
      tickHz: 30,
      ownEntities: [scenario.entities[0]],
      ownGroups: [group],
      enemyContacts: [],
    };
    const groupWithStance = { ...group, engagementStance: 'attack-when-engaged' };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() => parseFactionObservation({ ...observation, ownGroups: [groupWithStance] })).toThrow(
      ContractError,
    );
    for (const rulesetId of ['l13-engagement-stance-v1', 'l13-local-guard-v1']) {
      const explicit = { ...observation, rulesetId };
      expect(() => parseFactionObservation(explicit)).toThrow(ContractError);
      expect(parseFactionObservation({ ...explicit, ownGroups: [groupWithStance] })).toMatchObject({
        ownGroups: [groupWithStance],
      });
    }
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

  it('accepts a bounded current vector only in cells with authored water', () => {
    const cells = [
      { surface: 'stone', waterSurfaceMeters: 0, waterCurrentMetersPerSecond: { x: 0.25, z: 0 } },
    ];
    const withCurrent = {
      ...scenario,
      rulesetId: 'l01-mounted-ford-v2',
      contactPolicy: 'line-of-sight',
      animals: [],
      terrain: { cellsX: 1, cellsZ: 1, heightsMeters: [-0.5, -0.5, -0.5, -0.5], cells },
    };
    expect(parseScenario(withCurrent)).toEqual(withCurrent);
    for (const cell of [
      { surface: 'stone', waterCurrentMetersPerSecond: { x: 0.25, z: 0 } },
      { ...cells[0], waterCurrentMetersPerSecond: { x: 3.01, z: 0 } },
      { ...cells[0], waterCurrentMetersPerSecond: { x: 0, z: Infinity } },
      { ...cells[0], waterCurrentMetersPerSecond: { x: 0.25 } },
      { ...cells[0], waterCurrentMetersPerSecond: { x: 0.25, z: 0, y: 1 } },
    ]) {
      expect(() =>
        parseScenario({ ...withCurrent, terrain: { ...withCurrent.terrain, cells: [cell] } }),
      ).toThrow(ContractError);
    }
  });

  it('validates worker control messages and separates protocol errors from command outcomes', () => {
    const request: WorkerRequest = {
      schemaVersion: 1,
      messageKind: 'request',
      requestId: 'rate-1',
      payload: { kind: 'set-rate', rate: 4 },
    };
    expect(parseWorkerRequest(request)).toEqual(request);
    const boundedRate = { ...request, payload: { kind: 'set-rate', rate: 4, pauseAtTick: 9 } };
    expect(parseWorkerRequest(boundedRate)).toEqual(boundedRate);
    for (const payload of [
      { kind: 'set-rate', rate: 0, pauseAtTick: 9 },
      { kind: 'set-rate', rate: 1, pauseAtTick: -1 },
      { kind: 'set-rate', rate: 1, pauseAtTick: 1.5 },
      { kind: 'set-rate', rate: 1, pauseAtTick: Number.MAX_SAFE_INTEGER + 1 },
      { kind: 'observe', pauseAtTick: 9 },
    ]) {
      expect(() => parseWorkerRequest({ ...request, payload })).toThrow(ContractError);
    }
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

  it('accepts versioned regroup commands and rejects malformed membership or source references', () => {
    const split = {
      ...command,
      order: { kind: 'split', memberIds: ['reed-1'], newGroupId: 'detachment-0-scouts' },
    };
    const merge = {
      ...command,
      order: { kind: 'merge', sourceGroupId: 'reed-reserve', sourceGroupRevision: 1 },
    };
    expect(parseCommand(split)).toEqual(split);
    expect(parseCommand(merge)).toEqual(merge);
    for (const order of [
      { ...split.order, memberIds: [] },
      { ...split.order, memberIds: ['reed-1', 'reed-1'] },
      { ...split.order, newGroupId: 'invalid id' },
      { ...merge.order, sourceGroupRevision: 0 },
      { kind: 'merge', sourceGroupId: 'reed-reserve' },
      { ...merge.order, newGroupId: 'extra' },
    ]) {
      expect(() => parseCommand({ ...command, order })).toThrow(ContractError);
    }
    const observation = {
      schemaVersion: 1,
      battleId: 'battle-1',
      scenarioId: scenario.scenarioId,
      factionId: 'reed',
      tick: 0,
      tickHz: 30,
      ownEntities: [scenario.entities[0]],
      ownGroups: [
        { groupId: 'reed-line', revision: 1, memberIds: ['reed-1'], activeOrder: { kind: 'hold' } },
      ],
      enemyContacts: [],
      groupCreationPrefix: 'detachment-0-',
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() => parseFactionObservation({ ...observation, groupCreationPrefix: 'red-' })).toThrow(
      ContractError,
    );
    expect(() =>
      parseFactionObservation({
        ...observation,
        ownGroups: [{ ...observation.ownGroups[0], activeOrder: split.order }],
      }),
    ).toThrow(ContractError);
  });

  it('accepts explicit formation orders and validates files per rank and facing', () => {
    const form = {
      ...command,
      order: { kind: 'form', formation: { filesPerRank: 4, facingRadians: Math.PI / 2 } },
    };
    expect(parseCommand(form)).toEqual(form);
    for (const formation of [
      { filesPerRank: 0, facingRadians: 0 },
      { filesPerRank: 201, facingRadians: 0 },
      { filesPerRank: 1.5, facingRadians: 0 },
      { filesPerRank: 1, facingRadians: -1 },
      { filesPerRank: 1, facingRadians: 2 * Math.PI },
      { filesPerRank: 1, facingRadians: NaN },
      { filesPerRank: 1, facingRadians: 0, unknown: true },
    ])
      expect(() => parseCommand({ ...form, order: { kind: 'form', formation } })).toThrow(
        ContractError,
      );

    expect(() => parseCommand({ ...form, order: { kind: 'form' } })).toThrow(ContractError);
  });

  it('accepts additive arena geometry and movement observations while preserving legacy scenarios', () => {
    const obstacle = {
      obstacleId: 'stone-wall',
      boundsMeters: { minX: -1, maxX: 1, minZ: -3, maxZ: 3 },
      heightMeters: 1.2,
    };
    const tacticalScenario = {
      ...scenario,
      rulesetId: 'm1-flat-movement-v1',
      obstacles: [obstacle],
    };
    expect(parseScenario(tacticalScenario)).toEqual(tacticalScenario);
    expect(parseScenario(scenario)).not.toHaveProperty('obstacles');
    expect(() =>
      parseScenario({ ...tacticalScenario, obstacles: [{ ...obstacle, heightMeters: 0 }] }),
    ).toThrow(ContractError);
    const observation = {
      schemaVersion: 1,
      battleId: 'battle-1',
      scenarioId: scenario.scenarioId,
      factionId: 'reed',
      tick: 20,
      tickHz: 30,
      arenaBoundsMeters: scenario.arenaBoundsMeters,
      obstacles: [obstacle],
      ownEntities: [scenario.entities[0]],
      ownGroups: [
        {
          groupId: 'reed-line',
          revision: 1,
          memberIds: ['reed-1'],
          activeOrder: command.order,
          movement: {
            status: 'blocked',
            changedTick: 15,
            commandId: command.commandId,
            reason: 'occupied',
          },
        },
      ],
      enemyContacts: [],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    const traversing = {
      ...observation,
      ownGroups: [
        {
          ...observation.ownGroups[0],
          movement: { status: 'moving', changedTick: 20, phase: 'traversing' },
        },
      ],
    };
    expect(parseFactionObservation(traversing)).toEqual(traversing);
    for (const movement of [
      { status: 'holding', changedTick: 20, phase: 'traversing' },
      { status: 'arrived', changedTick: 20, phase: 'reforming' },
      { status: 'moving', changedTick: 20, reason: 'occupied' },
      { status: 'blocked', changedTick: 20 },
      { status: 'blocked', changedTick: 20, reason: 'no-route', phase: 'compressing' },
    ]) {
      expect(() =>
        parseFactionObservation({
          ...observation,
          ownGroups: [{ ...observation.ownGroups[0], movement }],
        }),
      ).toThrow(ContractError);
    }
    expect(() =>
      parseFactionObservation({
        ...traversing,
        ownGroups: [
          {
            ...traversing.ownGroups[0],
            movement: { ...traversing.ownGroups[0].movement, phase: 'teleporting' },
          },
        ],
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...observation,
        ownGroups: [
          { ...observation.ownGroups[0], movement: { status: 'teleporting', changedTick: 15 } },
        ],
      }),
    ).toThrow(ContractError);
  });
});

describe('S16 ranged contracts', () => {
  it('validates Shoot, public weapon phases, projectile coordinates and distinct release/impact events', () => {
    expect(parseCommand({ ...command, order: { kind: 'shoot' } })).toMatchObject({
      order: { kind: 'shoot' },
    });
    const observation = {
      schemaVersion: 1,
      battleId: 'battle-1',
      scenarioId: 'ford-test',
      factionId: 'reed',
      tick: 20,
      tickHz: 30,
      ownEntities: [
        {
          ...scenario.entities[0],
          ammunition: { arrowsRemaining: 3 },
          weaponState: { mode: 'bow', changedTick: 10 },
          rangedState: { phase: 'recovery', phaseStartedTick: 20, phaseEndsTick: 50 },
        },
      ],
      ownGroups: [],
      enemyContacts: [
        {
          entityId: 'hill-1',
          observedTick: 20,
          visibility: 'visible',
          positionMeters: scenario.entities[1].positionMeters,
          weaponState: {
            mode: 'switching',
            from: 'melee',
            to: 'bow',
            phaseStartedTick: 10,
            phaseEndsTick: 40,
          },
        },
      ],
      projectiles: [
        {
          projectileId: 'arrow-0-1',
          arrowProfileId: 'norse-iron-arrow',
          releasedTick: 20,
          positionMeters: { x: 0, y: 1.2, z: 0 },
          velocityMetersPerSecond: { x: 0, y: 1, z: 45 },
        },
      ],
      rangedEvents: [
        {
          kind: 'release',
          eventId: 'arrow-0-1-release',
          projectileId: 'arrow-0-1',
          tick: 20,
          positionMeters: { x: 0, y: 1.2, z: 0 },
          shooterId: 'reed-1',
        },
      ],
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() =>
      parseFactionObservation({
        ...observation,
        enemyContacts: [{ ...observation.enemyContacts[0], ammunition: { arrowsRemaining: 3 } }],
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...observation,
        ownEntities: [{ ...observation.ownEntities[0], ammunition: { arrowsRemaining: -1 } }],
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...observation,
        projectiles: [
          { ...observation.projectiles[0], velocityMetersPerSecond: { x: 0, y: NaN, z: 45 } },
        ],
      }),
    ).toThrow(ContractError);
  });
});

describe('S17 perception contracts', () => {
  it('accepts a sighted arrow without inferring the release and rejects missing provenance', () => {
    const projectile = {
      projectileId: 'sighted-arrow-1',
      arrowProfileId: 'norse-iron-arrow',
      positionMeters: { x: 2, y: 1.4, z: 3 },
      velocityMetersPerSecond: { x: 0, y: 3, z: 44 },
      firstObservedTick: 17,
      observedTick: 20,
    };
    const observation = {
      schemaVersion: 1,
      battleId: 'sight-battle',
      scenarioId: 'ford-test',
      rulesetId: 'm3-perception-v1',
      factionId: 'reed',
      tick: 20,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [
        {
          entityId: 'previous-contact',
          observedTick: 12,
          visibility: 'last-seen',
          positionMeters: { x: 4, y: 0, z: 3 },
        },
      ],
      projectiles: [projectile],
    };
    expect(parseScenario({ ...scenario, contactPolicy: 'line-of-sight' })).toMatchObject({
      contactPolicy: 'line-of-sight',
    });
    expect(parseFactionObservation(observation)).toEqual(observation);
    const incomplete: Partial<typeof projectile> = { ...projectile };
    delete incomplete.observedTick;
    expect(() => parseFactionObservation({ ...observation, projectiles: [incomplete] })).toThrow(
      ContractError,
    );
    expect(() =>
      parseFactionObservation({
        ...observation,
        projectiles: [{ ...incomplete, releasedTick: 12 }],
      }),
    ).toThrow(ContractError);
    const missingFirst: Partial<typeof projectile> = { ...projectile };
    delete missingFirst.firstObservedTick;
    expect(() =>
      parseFactionObservation({
        ...observation,
        projectiles: [{ ...missingFirst, releasedTick: 12 }],
      }),
    ).toThrow(ContractError);
    expect(
      parseFactionObservation({
        ...observation,
        projectiles: [{ ...projectile, releasedTick: 17 }],
      }),
    ).toMatchObject({ projectiles: [{ releasedTick: 17 }] });
  });
});
