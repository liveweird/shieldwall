import { describe, expect, it, vi } from 'vitest';
import {
  parseWorkerResponse,
  type Command,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import {
  createDemoScenario,
  createSkirmishScenario,
  createTacticalScenario,
} from '../../packages/simulation/src/demoScenario.js';
import {
  createMountedFordScenario,
  MOUNTED_FORD_FOOT_GROUP_ID,
} from '../../packages/simulation/src/mountedFordScenario.js';
import {
  MOUNTED_GROUP_ID,
  MOUNTED_HORSE_ID,
  MOUNTED_RIDER_ID,
} from '../../packages/simulation/src/mountedScenario.js';
import { createRaisedDeckScenario } from '../../packages/simulation/src/raisedDeckScenario.js';
import { createFordScenario } from '../../packages/simulation/src/terrainScenario.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import {
  createFreshLegWoundScenario,
  FRESH_LEG_WOUND_OPENING_TICK,
} from '../../packages/simulation/src/freshLegWoundScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const move: Command = {
  schemaVersion: 1,
  battleId: 'battle-1',
  commandId: 'first-move',
  issuerFactionId: 'reed',
  groupId: 'reed-line',
  groupRevision: 1,
  order: { kind: 'move', destinationMeters: { x: 5, z: 0 } },
};

function harness(spatialFactory?: ConstructorParameters<typeof WorkerSession>[1]) {
  const responses: WorkerResponse[] = [];
  const worker = new WorkerSession(
    (response) => responses.push(parseWorkerResponse(response)),
    spatialFactory,
  );
  let counter = 0;
  function send(payload: WorkerRequestPayload, now = 0) {
    worker.receive(
      { schemaVersion: 1, messageKind: 'request', requestId: `r-${++counter}`, payload },
      now,
    );
    return responses.filter((response) => response.requestId === `r-${counter}`).at(-1)?.payload;
  }
  return { worker, responses, send };
}

describe('shared worker session adapter', () => {
  it('pauses exactly on the wound despite a batched pulse and resumes at the normal rate', async () => {
    await initializeRapier();
    const { worker, send, responses } = harness(createRapierSpatialQueries);
    try {
      expect(
        send({
          kind: 'initialize',
          battleId: 'battle-1',
          scenario: createFreshLegWoundScenario(),
          playerFactionId: 'reed',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'ready' });
      expect(
        send({ kind: 'set-rate', rate: 4, pauseAtTick: FRESH_LEG_WOUND_OPENING_TICK }),
      ).toMatchObject({ kind: 'frame', observation: { tick: 0 }, clock: { requestedRate: 4 } });
      worker.pulse(50);
      expect(responses.at(-1)?.payload).toMatchObject({
        kind: 'frame',
        observation: { tick: 6 },
        clock: { requestedRate: 4, steps: 6 },
      });
      worker.pulse(100);
      expect(responses.at(-1)?.payload).toMatchObject({
        kind: 'frame',
        observation: {
          tick: FRESH_LEG_WOUND_OPENING_TICK,
          meleeEvents: [expect.objectContaining({ result: 'hit', region: 'left-leg' })],
        },
        clock: { requestedRate: 0, steps: 3 },
      });
      worker.pulse(175);
      expect(send({ kind: 'observe' }, 175)).toMatchObject({
        observation: { tick: FRESH_LEG_WOUND_OPENING_TICK },
        clock: { requestedRate: 0, steps: 0 },
      });
      expect(send({ kind: 'set-rate', rate: 1 }, 175)).toMatchObject({
        clock: { requestedRate: 1 },
      });
      worker.pulse(275);
      expect(responses.at(-1)?.payload).toMatchObject({
        observation: { tick: FRESH_LEG_WOUND_OPENING_TICK + 3 },
        clock: { requestedRate: 1, steps: 3 },
      });
    } finally {
      worker.dispose();
    }
  });

  it('preserves a replaced pause target through suspend and clears it on a later rate control', () => {
    const { worker, send } = harness();
    try {
      expect(
        send({
          kind: 'initialize',
          battleId: 'battle-1',
          scenario: createTacticalScenario(),
          playerFactionId: 'reed',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'ready' });
      send({ kind: 'set-rate', rate: 4, pauseAtTick: 7 });
      send({ kind: 'set-rate', rate: 4, pauseAtTick: 10 });
      worker.pulse(50);
      send({ kind: 'set-suspended', suspended: true }, 50);
      worker.pulse(100);
      expect(send({ kind: 'observe' }, 100)).toMatchObject({
        observation: { tick: 6 },
        clock: { requestedRate: 4, suspended: true },
      });
      send({ kind: 'set-suspended', suspended: false }, 100);
      worker.pulse(150);
      expect(send({ kind: 'observe' }, 150)).toMatchObject({
        observation: { tick: 10 },
        clock: { requestedRate: 0, suspended: false },
      });
      expect(send({ kind: 'set-rate', rate: 4, pauseAtTick: 8 }, 150)).toMatchObject({
        observation: { tick: 10 },
        clock: { requestedRate: 0 },
      });
      send({ kind: 'set-rate', rate: 4, pauseAtTick: 11 }, 150);
      send({ kind: 'set-rate', rate: 0 }, 150);
      worker.pulse(200);
      expect(send({ kind: 'observe' }, 200)).toMatchObject({
        observation: { tick: 10 },
        clock: { requestedRate: 0 },
      });
      send({ kind: 'set-rate', rate: 4 }, 200);
      worker.pulse(250);
      expect(send({ kind: 'observe' }, 250)).toMatchObject({
        observation: { tick: 16 },
        clock: { requestedRate: 4 },
      });
      send({ kind: 'set-rate', rate: 4, pauseAtTick: 17 }, 250);
      send({ kind: 'set-rate', rate: 4 }, 250);
      worker.pulse(300);
      expect(send({ kind: 'observe' }, 300)).toMatchObject({
        observation: { tick: 22 },
        clock: { requestedRate: 4 },
      });
    } finally {
      worker.dispose();
    }
  });

  it('stops at a terminal battle outcome before a pending pause target', async () => {
    await initializeRapier();
    const scenario = createSkirmishScenario();
    scenario.skirmish!.timeLimitTicks = 30;
    scenario.skirmish!.breakGraceTicks = 10;
    const { worker, send } = harness(createRapierSpatialQueries);
    try {
      expect(
        send({
          kind: 'initialize',
          battleId: 'battle-1',
          scenario,
          playerFactionId: 'reed',
          initialRate: 0,
        }),
      ).toMatchObject({ kind: 'ready' });
      send({ kind: 'set-rate', rate: 4, pauseAtTick: 60 });
      for (let now = 55; now <= 330; now += 55) worker.pulse(now);
      expect(send({ kind: 'observe' }, 330)).toMatchObject({
        observation: { tick: 30, battleOutcome: { resolvedTick: 30 } },
        clock: { requestedRate: 0 },
      });
      expect(send({ kind: 'set-rate', rate: 4, pauseAtTick: 90 }, 330)).toMatchObject({
        observation: { tick: 30 },
        clock: { requestedRate: 0 },
      });
    } finally {
      worker.dispose();
    }
  });

  it('projects exact authored player footprints only on opted-in paused Ford views', async () => {
    await initializeRapier();
    const { worker, send } = harness(createRapierSpatialQueries);
    try {
      const initialization = {
        kind: 'initialize',
        battleId: 'battle-1',
        scenario: createFordScenario(),
        playerFactionId: 'reed',
        initialRate: 0,
      } as const;
      const legacy = send(initialization);
      expect(legacy?.kind).toBe('ready');
      if (legacy?.kind !== 'ready') throw new Error('Expected legacy Ford observation.');
      expect(legacy.observation).not.toHaveProperty('includesMoveDestinationOffsets');
      for (const group of legacy.observation.ownGroups) {
        expect(group).not.toHaveProperty('moveDestinationOffsetsMeters');
      }
      worker.dispose();

      const ready = send({ ...initialization, includeMoveDestinationOffsets: true });
      expect(ready?.kind).toBe('ready');
      if (ready?.kind !== 'ready') throw new Error('Expected opted-in Ford observation.');
      expect(ready.observation).toMatchObject({ includesMoveDestinationOffsets: true, tick: 0 });
      const groups = ready.observation.ownGroups;
      const wallOffsets = [-2.625, -1.875, -1.125, -0.375, 0.375, 1.125, 1.875, 2.625].map((x) => ({
        x,
        z: 0,
      }));
      const reserveOffsets = [-1.5, -0.5, 0.5, 1.5].map((x) => ({ x, z: 0 }));
      expect(
        groups.map(({ groupId, moveDestinationOffsetsMeters }) => [
          groupId,
          moveDestinationOffsetsMeters,
        ]),
      ).toEqual([
        ['reed-wall', wallOffsets],
        ['reed-reserve', reserveOffsets],
      ]);
      groups[0].moveDestinationOffsetsMeters![0].x = -20;
      const fordEdge = { kind: 'move', destinationMeters: { x: 5, z: 0 } } as const;
      expect(
        send({
          kind: 'submit-command',
          command: { ...move, commandId: 'wide-ford-edge', groupId: 'reed-wall', order: fordEdge },
        }),
      ).toMatchObject({
        kind: 'command-outcome',
        outcome: { status: 'rejected', reason: 'impassable-terrain' },
      });
      expect(
        send({
          kind: 'submit-command',
          command: {
            ...move,
            commandId: 'narrow-ford-edge',
            groupId: 'reed-reserve',
            order: fordEdge,
          },
        }),
      ).toMatchObject({
        kind: 'command-outcome',
        outcome: { status: 'accepted' },
      });
      expect(send({ kind: 'observe' })).toMatchObject({
        kind: 'frame',
        observation: {
          includesMoveDestinationOffsets: true,
          tick: 0,
          ownGroups: [
            { groupId: 'reed-wall', moveDestinationOffsetsMeters: wallOffsets },
            { groupId: 'reed-reserve', moveDestinationOffsetsMeters: reserveOffsets },
          ],
        },
      });
    } finally {
      worker.dispose();
    }
  });

  it('does not expose the ordinary footprint capability on walkable supports', async () => {
    await initializeRapier();
    const { worker, send } = harness(createRapierSpatialQueries);
    try {
      const ready = send({
        kind: 'initialize',
        battleId: 'battle-1',
        scenario: createRaisedDeckScenario(),
        playerFactionId: 'reed',
        initialRate: 0,
        includeMoveDestinationOffsets: true,
      });
      expect(ready?.kind).toBe('ready');
      if (ready?.kind !== 'ready') throw new Error('Expected raised deck observation.');
      expect(ready.observation).toHaveProperty('walkableStructure');
      expect(ready.observation).not.toHaveProperty('includesMoveDestinationOffsets');
      for (const group of ready.observation.ownGroups) {
        expect(group).not.toHaveProperty('moveDestinationOffsetsMeters');
      }
    } finally {
      worker.dispose();
    }
  });

  it('omits a newly seated Mounted Ford group and retains an ordinary foot group', async () => {
    await initializeRapier();
    const battle = new BattleSession(
      'battle-1',
      createMountedFordScenario(),
      createRapierSpatialQueries,
    );
    try {
      const group = battle
        .observe('reed')
        .ownGroups.find(({ groupId }) => groupId === MOUNTED_GROUP_ID)!;
      const before = battle.observe('reed', false, false, false, true);
      expect(before.ownGroups.find(({ groupId }) => groupId === MOUNTED_GROUP_ID)).toHaveProperty(
        'moveDestinationOffsetsMeters',
        [{ x: 0, z: 0 }],
      );
      expect(
        battle.submit('reed', {
          ...move,
          commandId: 'mount-for-preview',
          groupId: MOUNTED_GROUP_ID,
          groupRevision: group.revision,
          order: {
            kind: 'mount',
            riderEntityId: MOUNTED_RIDER_ID,
            horseEntityId: MOUNTED_HORSE_ID,
          },
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(30);
      const after = battle.observe('reed', false, false, false, true);
      expect(after).toHaveProperty('includesMoveDestinationOffsets', true);
      expect(
        after.ownGroups.find(({ groupId }) => groupId === MOUNTED_GROUP_ID),
      ).not.toHaveProperty('moveDestinationOffsetsMeters');
      expect(
        after.ownGroups.find(({ groupId }) => groupId === MOUNTED_FORD_FOOT_GROUP_ID),
      ).toHaveProperty('moveDestinationOffsetsMeters', [{ x: 0, z: 0 }]);
    } finally {
      battle.dispose();
    }
  });

  it('exposes an opted-in formation frame without substituting a warrior’s travel heading', () => {
    const { worker, send } = harness();
    try {
      const initialization = {
        kind: 'initialize',
        battleId: 'battle-1',
        scenario: createTacticalScenario(),
        playerFactionId: 'reed',
        initialRate: 0,
      } as const;
      const legacy = send(initialization);
      expect(legacy?.kind).toBe('ready');
      if (legacy?.kind === 'ready')
        expect(legacy.observation.ownGroups[0]).not.toHaveProperty('moveFrameFacingRadians');
      worker.dispose();

      const ready = send({ ...initialization, includeMoveFrameFacing: true });
      expect(ready).toMatchObject({
        kind: 'ready',
        observation: {
          ownGroups: expect.arrayContaining([
            expect.objectContaining({ groupId: 'reed-line', moveFrameFacingRadians: Math.PI }),
          ]),
        },
      });
      send({
        kind: 'submit-command',
        command: { ...move, order: { kind: 'move', destinationMeters: { x: -3, z: 8 } } },
      });
      send({ kind: 'set-rate', rate: 1 });
      worker.pulse(100);
      expect(send({ kind: 'observe' }, 100)).toMatchObject({
        kind: 'frame',
        observation: {
          ownGroups: expect.arrayContaining([
            expect.objectContaining({ groupId: 'reed-line', moveFrameFacingRadians: Math.PI }),
          ]),
          ownEntities: expect.arrayContaining([
            expect.objectContaining({ entityId: 'reed-1', facingRadians: Math.PI / 2 }),
          ]),
        },
      });
    } finally {
      worker.dispose();
    }
  });

  it('disposes the failed battle and accepts a retry when sending ready throws', () => {
    const responses: WorkerResponse[] = [];
    const dispose = vi.spyOn(BattleSession.prototype, 'dispose');
    let failReady = true;
    const worker = new WorkerSession((response) => {
      if (failReady && response.payload.kind === 'ready') {
        failReady = false;
        throw new DOMException('Ready message could not be serialized.', 'DataCloneError');
      }
      responses.push(response);
    });
    const scenario = createDemoScenario();

    function initialize(requestId: string): void {
      worker.receive(
        {
          schemaVersion: 1,
          messageKind: 'request',
          requestId,
          payload: {
            kind: 'initialize',
            battleId: 'battle-1',
            scenario,
            playerFactionId: 'reed',
            initialRate: 0,
          },
        },
        0,
      );
    }

    try {
      initialize('failed-ready');
      expect(responses.at(-1)).toMatchObject({
        requestId: 'failed-ready',
        payload: { kind: 'error', code: 'internal-error' },
      });
      expect(dispose).toHaveBeenCalledTimes(1);

      initialize('retried-ready');
      expect(responses.at(-1)).toMatchObject({
        requestId: 'retried-ready',
        payload: { kind: 'ready', observation: { tick: 0 } },
      });
      expect(dispose).toHaveBeenCalledTimes(1);
      worker.dispose();
      expect(dispose).toHaveBeenCalledTimes(2);
    } finally {
      worker.dispose();
      dispose.mockRestore();
    }
  });

  it.each([1, 2, 4] as const)('keeps the same tick-stamped command trace at %i×', (rate) => {
    const scenario = createDemoScenario();
    const scheduled = new BattleSession('battle-1', scenario);
    const headless = new BattleSession('battle-1', scenario);
    const hold: Command = { ...move, commandId: 'hold-1', order: { kind: 'hold' } };
    const clock = new FixedTickScheduler(0, rate);

    headless.submit('reed', move);
    headless.advanceTicks(15);
    headless.submit('reed', hold);
    headless.advanceTicks(15);

    scheduled.submit('reed', move);
    let wallMs = 0;
    while (scheduled.tick < 30) {
      wallMs += 5;
      const { steps } = clock.pulse(wallMs);
      if (steps === 0) continue;
      scheduled.advanceTicks(steps);
      if (scheduled.tick === 15) scheduled.submit('reed', hold);
    }

    expect(scheduled.exportTrace()).toEqual(headless.exportTrace());
    expect(scheduled.observe('reed')).toEqual(headless.observe('reed'));
  });

  it('initializes paused, queues and supersedes orders, then matches the headless state at the same tick', () => {
    const scenario = createDemoScenario();
    const { worker, responses, send } = harness();
    const ready = send({
      kind: 'initialize',
      battleId: 'battle-1',
      scenario,
      playerFactionId: 'reed',
      initialRate: 0,
    });
    expect(ready).toMatchObject({
      kind: 'ready',
      observation: { tick: 0 },
      clock: { requestedRate: 0 },
    });

    expect(send({ kind: 'submit-command', command: move })).toMatchObject({
      kind: 'command-outcome',
      outcome: { status: 'accepted', executeTick: 1 },
    });
    const replacement: Command = {
      ...move,
      commandId: 'second-move',
      order: { kind: 'move', destinationMeters: { x: 8, z: 2 } },
    };
    expect(send({ kind: 'submit-command', command: replacement })).toMatchObject({
      kind: 'command-outcome',
      outcome: { status: 'accepted' },
    });
    expect(responses).toContainEqual(
      expect.objectContaining({
        requestId: null,
        payload: expect.objectContaining({
          kind: 'command-outcome',
          outcome: expect.objectContaining({
            commandId: 'first-move',
            status: 'cancelled',
            reason: 'superseded',
          }),
        }),
      }),
    );

    worker.pulse(120);
    expect(send({ kind: 'observe' }, 120)).toMatchObject({
      kind: 'frame',
      observation: { tick: 0 },
    });
    expect(send({ kind: 'set-rate', rate: 4 }, 5_000)).toMatchObject({
      kind: 'frame',
      observation: { tick: 0 },
      clock: { requestedRate: 4 },
    });
    worker.pulse(5_009);
    const frame = send({ kind: 'observe' }, 5_009);
    expect(frame?.kind).toBe('frame');

    const headless = new BattleSession('battle-1', scenario);
    headless.submit('reed', move);
    headless.submit('reed', replacement);
    headless.advanceTicks(1);
    if (frame?.kind !== 'frame') throw new Error('Expected the worker frame.');
    expect(frame.observation).toEqual(headless.observe('reed'));
    expect(responses).toContainEqual(
      expect.objectContaining({
        requestId: null,
        payload: expect.objectContaining({
          kind: 'command-outcome',
          outcome: expect.objectContaining({
            commandId: 'second-move',
            status: 'executed',
            executeTick: 1,
          }),
        }),
      }),
    );

    expect(send({ kind: 'set-suspended', suspended: true }, 5_010)).toMatchObject({
      clock: { suspended: true },
    });
    worker.pulse(100_000);
    expect(send({ kind: 'set-suspended', suspended: false }, 100_001)).toMatchObject({
      observation: { tick: 1 },
    });
    worker.pulse(100_010);
    expect(send({ kind: 'observe' }, 100_010)).toMatchObject({ observation: { tick: 2 } });
  });

  it.each([1, 3])(
    'executes %i paused waypoint clicks in sequence on the first resumed tick',
    (count) => {
      const scenario = createTacticalScenario();
      const { worker, responses, send } = harness();
      try {
        const ready = send({
          kind: 'initialize',
          battleId: 'battle-1',
          scenario,
          playerFactionId: 'reed',
          initialRate: 0,
        });
        if (ready?.kind !== 'ready') throw new Error('Expected the initial observation.');
        const waypoints = [
          { x: 1, z: 8 },
          { x: 1, z: 10, facingRadians: 0 },
          { x: 2, z: 10 },
        ].slice(0, count);
        for (const [index, waypoint] of waypoints.entries()) {
          expect(
            send({
              kind: 'submit-command',
              command: {
                ...move,
                commandId: `stop-${index}`,
                order: { kind: 'queue-waypoint', waypoint },
              },
            }),
          ).toMatchObject({
            kind: 'command-outcome',
            outcome: { status: 'accepted', executeTick: 1, sequence: index },
          });
        }
        worker.pulse(120);
        const paused = send({ kind: 'observe' }, 120);
        expect(paused).toMatchObject({ kind: 'frame', observation: ready.observation });
        expect(send({ kind: 'set-rate', rate: 1 }, 5000)).toMatchObject({
          observation: { tick: 0 },
        });
        worker.pulse(5034);
        expect(send({ kind: 'observe' }, 5034)).toMatchObject({
          observation: {
            tick: 1,
            ownGroups: expect.arrayContaining([
              expect.objectContaining({
                groupId: 'reed-line',
                activeOrder: {
                  kind: 'move',
                  destinationMeters: waypoints[0],
                  ...(count > 1 ? { remainingWaypointsMeters: waypoints.slice(1) } : {}),
                },
                movement: { status: 'moving', commandId: 'stop-0', changedTick: 1 },
              }),
            ]),
          },
        });
        expect(
          responses.flatMap(({ payload }) =>
            payload.kind === 'command-outcome' && payload.outcome.status === 'executed'
              ? [payload.outcome.commandId]
              : [],
          ),
        ).toEqual(waypoints.map((_waypoint, index) => `stop-${index}`));
      } finally {
        worker.dispose();
      }
    },
  );

  it('executes paused removals by reference and publishes the remaining route on resume', () => {
    const { worker, send } = harness();
    try {
      expect(
        send({
          kind: 'initialize',
          battleId: 'battle-1',
          scenario: createTacticalScenario(),
          playerFactionId: 'reed',
          initialRate: 1,
          includeMoveWaypointRefs: true,
        }),
      ).toMatchObject({ kind: 'ready' });
      expect(
        send({
          kind: 'submit-command',
          command: {
            ...move,
            order: {
              kind: 'move',
              destinationMeters: { x: 1, z: 8 },
              remainingWaypointsMeters: [
                { x: 1, z: 10 },
                { x: 2, z: 10 },
              ],
            },
          },
        }),
      ).toMatchObject({ outcome: { status: 'accepted' } });
      worker.pulse(34);
      const paused = send({ kind: 'set-rate', rate: 0 }, 34);
      expect(paused).toMatchObject({
        observation: {
          tick: 1,
          ownGroups: expect.arrayContaining([
            expect.objectContaining({
              groupId: 'reed-line',
              moveWaypointRefs: [0, 1, 2].map((index) => ({ commandId: move.commandId, index })),
            }),
          ]),
        },
      });
      if (paused?.kind !== 'frame') throw new Error('Expected the paused observation.');
      const remove = (index: number) =>
        send(
          {
            kind: 'submit-command',
            command: {
              ...move,
              commandId: `remove-${index}`,
              order: { kind: 'remove-waypoint', target: { commandId: move.commandId, index } },
            },
          },
          34,
        );
      expect(remove(1)).toMatchObject({ outcome: { status: 'accepted', executeTick: 2 } });
      expect(remove(0)).toMatchObject({ outcome: { status: 'accepted', executeTick: 2 } });
      worker.pulse(1000);
      expect(send({ kind: 'observe' }, 1000)).toMatchObject({ observation: paused.observation });
      send({ kind: 'set-rate', rate: 1 }, 1000);
      worker.pulse(1034);
      expect(send({ kind: 'observe' }, 1034)).toMatchObject({
        observation: {
          tick: 2,
          ownGroups: expect.arrayContaining([
            expect.objectContaining({
              groupId: 'reed-line',
              activeOrder: { kind: 'move', destinationMeters: { x: 2, z: 10 } },
              movement: { commandId: move.commandId, changedTick: 2, status: 'moving' },
              moveWaypointRefs: [{ commandId: move.commandId, index: 2 }],
            }),
          ]),
        },
      });
    } finally {
      worker.dispose();
    }
  });

  it('contains malformed and unauthorized requests at the controller boundary', () => {
    const { worker, send, responses } = harness();
    expect(send({ kind: 'observe' })).toMatchObject({ kind: 'error', code: 'not-initialized' });
    worker.receive({ schemaVersion: 99, requestId: 'bad-version' }, 0);
    expect(responses.at(-1)).toMatchObject({
      requestId: 'bad-version',
      payload: { kind: 'error', code: 'unsupported-version' },
    });
    const scenario = { ...createDemoScenario(), contactPolicy: 'hidden' as const };
    expect(
      send({
        kind: 'initialize',
        battleId: 'battle-1',
        scenario,
        playerFactionId: 'absent',
        initialRate: 0,
      }),
    ).toMatchObject({ kind: 'error', code: 'invalid-faction' });
    expect(
      send({
        kind: 'initialize',
        battleId: 'battle-1',
        scenario,
        playerFactionId: 'reed',
        initialRate: 0,
      }),
    ).toMatchObject({ kind: 'ready', observation: { enemyContacts: [] } });
    expect(
      send({
        kind: 'submit-command',
        command: { ...move, issuerFactionId: 'hill', groupId: 'hill-line' },
      }),
    ).toMatchObject({
      kind: 'command-outcome',
      outcome: { status: 'rejected', reason: 'issuer-mismatch' },
    });
    expect(send({ kind: 'observe' })).toMatchObject({
      kind: 'frame',
      observation: { tick: 0, enemyContacts: [] },
    });
  });
});
