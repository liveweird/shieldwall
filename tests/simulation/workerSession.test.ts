import { describe, expect, it, vi } from 'vitest';
import {
  parseWorkerResponse,
  type Command,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import { createDemoScenario } from '../../packages/simulation/src/demoScenario.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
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

function harness() {
  const responses: WorkerResponse[] = [];
  const worker = new WorkerSession((response) => responses.push(parseWorkerResponse(response)));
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
