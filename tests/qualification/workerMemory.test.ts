import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkerMemoryProbe } from '../../scripts/qualification/workerMemory.js';

type Message = {
  id: number;
  method: string;
  params?: Record<string, unknown>;
  sessionId?: string;
};

class FakeWebSocket extends EventTarget {
  static readonly OPEN = 1;
  static instances: FakeWebSocket[] = [];
  static autoOpen = true;
  static respond: (socket: FakeWebSocket, message: Message) => void = () => undefined;

  readonly url: string;
  readonly sent: Message[] = [];
  readyState = 0;

  constructor(url: string | URL) {
    super();
    this.url = String(url);
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => {
      if (!FakeWebSocket.autoOpen) return;
      this.readyState = FakeWebSocket.OPEN;
      this.dispatchEvent(new Event('open'));
    });
  }

  send(data: string) {
    const message = JSON.parse(data) as Message;
    this.sent.push(message);
    FakeWebSocket.respond(this, message);
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.dispatchEvent(new CloseEvent('close'));
  }

  reply(id: number, result: unknown, sessionId?: string) {
    this.dispatchEvent(
      new MessageEvent('message', { data: JSON.stringify({ id, result, sessionId }) }),
    );
  }

  fail(id: number, message: string) {
    this.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ id, error: { code: -32_000, message } }),
      }),
    );
  }

  raw(data: string) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }

  disconnect() {
    this.readyState = 3;
    this.dispatchEvent(new CloseEvent('close'));
  }
}

function installFakeSocket(respond: typeof FakeWebSocket.respond) {
  FakeWebSocket.instances = [];
  FakeWebSocket.autoOpen = true;
  FakeWebSocket.respond = respond;
  vi.stubGlobal('WebSocket', FakeWebSocket);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WorkerMemoryProbe', () => {
  it('accepts only absolute WebSocket endpoints', async () => {
    installFakeSocket(() => undefined);

    await expect(WorkerMemoryProbe.connect('http://127.0.0.1:9222')).rejects.toThrow(
      'Worker memory probe endpoint must be an absolute ws:// or wss:// URL.',
    );
    await expect(WorkerMemoryProbe.connect('/devtools/browser/private')).rejects.toThrow(
      'Worker memory probe endpoint must be an absolute ws:// or wss:// URL.',
    );
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it('bounds connection setup and closes a socket that never opens', async () => {
    vi.useFakeTimers();
    installFakeSocket(() => undefined);
    FakeWebSocket.autoOpen = false;

    const connection = WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');
    const rejection = expect(connection).rejects.toThrow('Worker memory probe could not connect.');
    await vi.advanceTimersByTimeAsync(5_001);

    await rejection;
    expect(FakeWebSocket.instances[0]!.readyState).toBe(3);
  });

  it('selects the uniquely owned worker and routes heap commands through its session', async () => {
    installFakeSocket((socket, message) => {
      switch (message.method) {
        case 'Target.getTargets':
          socket.reply(message.id, {
            targetInfos: [
              {
                targetId: 'wrong-context',
                type: 'worker',
                url: 'https://game.test/worker.js',
                browserContextId: 'other-context',
                parentId: 'page-target',
              },
              {
                targetId: 'wrong-parent',
                type: 'worker',
                url: 'https://game.test/worker.js',
                browserContextId: 'context-1',
                parentId: 'other-page',
              },
              {
                targetId: 'worker-1',
                type: 'worker',
                url: 'https://game.test/worker.js',
                browserContextId: 'context-1',
                parentId: 'page-target',
                parentFrameId: 'page-frame',
              },
            ],
          });
          break;
        case 'Target.attachToTarget':
          socket.reply(message.id, { sessionId: 'worker-session' });
          break;
        case 'HeapProfiler.collectGarbage':
          socket.reply(message.id, {}, 'worker-session');
          break;
        case 'Runtime.getHeapUsage':
          socket.reply(
            message.id,
            {
              usedSize: 12,
              totalSize: 34,
              embedderHeapUsedSize: 5,
              backingStorageSize: 6,
            },
            'worker-session',
          );
          break;
        case 'Target.detachFromTarget':
          socket.reply(message.id, {});
          break;
      }
    });
    const probe = await WorkerMemoryProbe.connect('ws://127.0.0.1/devtools/browser/private');

    await expect(
      probe.sample({
        expectedScriptURL: 'https://game.test/worker.js',
        contextId: 'context-1',
        pageTargetId: 'page-target',
        pageFrameId: 'page-frame',
      }),
    ).resolves.toEqual({
      workerId: 'worker-1',
      heap: {
        usedSize: 12,
        totalSize: 34,
        embedderHeapUsedSize: 5,
        backingStorageSize: 6,
      },
    });

    const socket = FakeWebSocket.instances[0]!;
    expect(socket.sent.map(({ method }) => method)).toEqual([
      'Target.getTargets',
      'Target.attachToTarget',
      'HeapProfiler.collectGarbage',
      'Runtime.getHeapUsage',
      'Target.detachFromTarget',
    ]);
    expect(socket.sent[1]?.params).toEqual({ targetId: 'worker-1', flatten: true });
    expect(socket.sent[2]?.sessionId).toBe('worker-session');
    expect(socket.sent[3]?.sessionId).toBe('worker-session');
    expect(socket.sent[4]?.sessionId).toBeUndefined();
    expect(socket.sent[4]?.params).toEqual({ sessionId: 'worker-session' });
    probe.close();
  });

  it('requires a positive parent match when the worker omits its context', async () => {
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') {
        socket.reply(message.id, {
          targetInfos: [
            {
              targetId: 'unowned-worker',
              type: 'worker',
              url: 'https://game.test/worker.js',
            },
          ],
        });
      }
    });
    const probe = await WorkerMemoryProbe.connect('wss://chrome.test/devtools/browser/private');

    await expect(
      probe.sample({
        expectedScriptURL: 'https://game.test/worker.js',
        contextId: 'context-1',
        pageTargetId: 'page-target',
      }),
    ).rejects.toThrow('Expected worker target was not found.');
    expect(FakeWebSocket.instances[0]!.sent).toHaveLength(1);
    probe.close();
  });

  it('uses the parent frame as the positive fallback when worker context is omitted', async () => {
    installFakeSocket((socket, message) => {
      switch (message.method) {
        case 'Target.getTargets':
          socket.reply(message.id, {
            targetInfos: [
              {
                targetId: 'worker-from-frame',
                type: 'worker',
                url: 'https://game.test/worker.js',
                parentFrameId: 'page-frame',
              },
            ],
          });
          break;
        case 'Target.attachToTarget':
          socket.reply(message.id, { sessionId: 'worker-session' });
          break;
        case 'HeapProfiler.collectGarbage':
          socket.reply(message.id, {}, 'worker-session');
          break;
        case 'Runtime.getHeapUsage':
          socket.reply(message.id, { usedSize: 1, totalSize: 2 }, 'worker-session');
          break;
        case 'Target.detachFromTarget':
          socket.reply(message.id, {});
          break;
      }
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(
      probe.sample({
        expectedScriptURL: 'https://game.test/worker.js',
        contextId: 'context-1',
        pageTargetId: 'page-target',
        pageFrameId: 'page-frame',
      }),
    ).resolves.toEqual({
      workerId: 'worker-from-frame',
      heap: { usedSize: 1, totalSize: 2 },
    });
    probe.close();
  });

  it('rejects ownership collisions without attaching to an arbitrary worker', async () => {
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') {
        socket.reply(message.id, {
          targetInfos: ['worker-a', 'worker-b'].map((targetId) => ({
            targetId,
            type: 'worker',
            url: 'https://game.test/worker.js',
            browserContextId: 'context-1',
            parentId: 'page-target',
          })),
        });
      }
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(
      probe.sample({
        expectedScriptURL: 'https://game.test/worker.js',
        contextId: 'context-1',
        pageTargetId: 'page-target',
      }),
    ).rejects.toThrow('Worker target ownership was ambiguous.');
    expect(FakeWebSocket.instances[0]!.sent.map(({ method }) => method)).toEqual([
      'Target.getTargets',
    ]);
    probe.close();
  });

  const ownership = {
    expectedScriptURL: 'https://game.test/worker.js',
    contextId: 'context-1',
    pageTargetId: 'page-target',
  };
  const ownedTargets = {
    targetInfos: [
      {
        targetId: 'worker-1',
        type: 'worker',
        url: ownership.expectedScriptURL,
        browserContextId: ownership.contextId,
      },
    ],
  };

  it('closes the dedicated socket when an attachment reply times out', async () => {
    vi.useFakeTimers();
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') socket.reply(message.id, ownedTargets);
      if (message.method === 'Target.attachToTarget') {
        setTimeout(() => socket.reply(message.id, { sessionId: 'late-session' }), 6_000);
      }
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    const rejection = expect(probe.sample(ownership)).rejects.toThrow(
      'Worker memory probe command timed out.',
    );
    await vi.advanceTimersByTimeAsync(5_001);

    await rejection;
    const socket = FakeWebSocket.instances[0]!;
    expect(socket.readyState).toBe(3);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(socket.sent.map(({ method }) => method)).toEqual([
      'Target.getTargets',
      'Target.attachToTarget',
    ]);
  });

  it('closes the dedicated socket when attachment returns no usable session ID', async () => {
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') socket.reply(message.id, ownedTargets);
      if (message.method === 'Target.attachToTarget') socket.reply(message.id, { sessionId: '' });
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(probe.sample(ownership)).rejects.toThrow('Worker memory probe command failed.');
    expect(FakeWebSocket.instances[0]!.readyState).toBe(3);
  });

  it('closes the dedicated socket when detach fails', async () => {
    installFakeSocket((socket, message) => {
      switch (message.method) {
        case 'Target.getTargets':
          socket.reply(message.id, ownedTargets);
          break;
        case 'Target.attachToTarget':
          socket.reply(message.id, { sessionId: 'worker-session' });
          break;
        case 'HeapProfiler.collectGarbage':
          socket.reply(message.id, {}, message.sessionId);
          break;
        case 'Runtime.getHeapUsage':
          socket.reply(message.id, { usedSize: 1, totalSize: 2 }, message.sessionId);
          break;
        case 'Target.detachFromTarget':
          socket.fail(message.id, 'private session identifier');
          break;
      }
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(probe.sample(ownership)).rejects.toThrow('Worker memory probe command failed.');
    expect(FakeWebSocket.instances[0]!.readyState).toBe(3);
  });

  it.each([
    ['absent', undefined],
    ['null', null],
    ['array', []],
  ])('rejects a collection reply with an invalid result (%s) and detaches', async (_, result) => {
    installFakeSocket((socket, message) => {
      switch (message.method) {
        case 'Target.getTargets':
          socket.reply(message.id, ownedTargets);
          break;
        case 'Target.attachToTarget':
          socket.reply(message.id, { sessionId: 'worker-session' });
          break;
        case 'HeapProfiler.collectGarbage':
          socket.reply(message.id, result, message.sessionId);
          break;
        case 'Runtime.getHeapUsage':
          socket.reply(message.id, { usedSize: 1, totalSize: 2 }, message.sessionId);
          break;
        case 'Target.detachFromTarget':
          socket.reply(message.id, {});
          break;
      }
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(probe.sample(ownership)).rejects.toThrow('Worker memory probe command failed.');
    const socket = FakeWebSocket.instances[0]!;
    expect(socket.sent.map(({ method }) => method)).toEqual([
      'Target.getTargets',
      'Target.attachToTarget',
      'HeapProfiler.collectGarbage',
      'Target.detachFromTarget',
    ]);
    expect(socket.sent.at(-1)?.params).toEqual({ sessionId: 'worker-session' });
    probe.close();
  });

  it('detaches after a heap collection timeout and exposes no protocol details', async () => {
    vi.useFakeTimers();
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') {
        socket.reply(message.id, {
          targetInfos: [
            {
              targetId: 'worker-private-id',
              type: 'worker',
              url: 'https://user:secret@game.test/worker.js',
              browserContextId: 'context-1',
            },
          ],
        });
      } else if (message.method === 'Target.attachToTarget') {
        socket.reply(message.id, { sessionId: 'private-session' });
      } else if (message.method === 'Target.detachFromTarget') {
        socket.reply(message.id, {});
      }
    });
    const probePromise = WorkerMemoryProbe.connect(
      'ws://user:secret@chrome.test/devtools/browser/private',
    );
    await vi.runAllTicks();
    const probe = await probePromise;
    const sample = probe.sample({
      expectedScriptURL: 'https://user:secret@game.test/worker.js',
      contextId: 'context-1',
      pageTargetId: 'page-target',
    });
    const rejection = expect(sample).rejects.toThrow('Worker memory probe command timed out.');
    await vi.advanceTimersByTimeAsync(5_001);

    await rejection;
    expect(FakeWebSocket.instances[0]!.sent.at(-1)?.method).toBe('Target.detachFromTarget');
    probe.close();
  });

  it('cleans up pending requests on disconnect with a fixed failure', async () => {
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') socket.disconnect();
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(
      probe.sample({
        expectedScriptURL: 'https://game.test/private-worker.js',
        contextId: 'context-private',
        pageTargetId: 'page-private',
      }),
    ).rejects.toThrow('Worker memory probe disconnected.');
    probe.close();
  });

  it('turns a JSON null protocol message into a fixed failure', async () => {
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') socket.raw('null');
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(
      probe.sample({
        expectedScriptURL: 'https://game.test/private-worker.js',
        contextId: 'context-private',
        pageTargetId: 'page-private',
      }),
    ).rejects.toThrow('Worker memory probe command failed.');
    probe.close();
  });

  it('polls until all requested worker IDs retire', async () => {
    let poll = 0;
    installFakeSocket((socket, message) => {
      if (message.method !== 'Target.getTargets') return;
      poll++;
      socket.reply(message.id, {
        targetInfos:
          poll === 1
            ? [
                { targetId: 'worker-a', type: 'worker', url: 'https://game.test/a.js' },
                { targetId: 'unrelated', type: 'worker', url: 'https://game.test/b.js' },
              ]
            : [{ targetId: 'unrelated', type: 'worker', url: 'https://game.test/b.js' }],
      });
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(probe.waitForRetirement(['worker-a'])).resolves.toBeUndefined();
    expect(poll).toBe(2);
    probe.close();
  });

  it('bounds retirement polling with a fixed failure', async () => {
    vi.useFakeTimers();
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') {
        socket.reply(message.id, {
          targetInfos: [{ targetId: 'worker-a', type: 'worker', url: 'private' }],
        });
      }
    });
    const probePromise = WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');
    await vi.runAllTicks();
    const probe = await probePromise;
    const retirement = probe.waitForRetirement(['worker-a']);
    const rejection = expect(retirement).rejects.toThrow('Worker targets did not retire in time.');
    await vi.advanceTimersByTimeAsync(5_001);

    await rejection;
    probe.close();
  });

  it('rejects malformed heap numbers and still detaches', async () => {
    installFakeSocket((socket, message) => {
      if (message.method === 'Target.getTargets') {
        socket.reply(message.id, {
          targetInfos: [
            {
              targetId: 'worker-1',
              type: 'worker',
              url: 'https://game.test/worker.js',
              browserContextId: 'context-1',
            },
          ],
        });
      } else if (message.method === 'Target.attachToTarget') {
        socket.reply(message.id, { sessionId: 'worker-session' });
      } else if (message.method === 'HeapProfiler.collectGarbage') {
        socket.reply(message.id, {}, message.sessionId);
      } else if (message.method === 'Runtime.getHeapUsage') {
        socket.reply(message.id, { usedSize: -1, totalSize: Number.NaN }, message.sessionId);
      } else if (message.method === 'Target.detachFromTarget') {
        socket.reply(message.id, {});
      }
    });
    const probe = await WorkerMemoryProbe.connect('ws://chrome.test/devtools/browser/private');

    await expect(
      probe.sample({
        expectedScriptURL: 'https://game.test/worker.js',
        contextId: 'context-1',
        pageTargetId: 'page-target',
      }),
    ).rejects.toThrow('Worker memory probe returned invalid heap usage.');
    expect(FakeWebSocket.instances[0]!.sent.at(-1)?.method).toBe('Target.detachFromTarget');
    probe.close();
  });
});
