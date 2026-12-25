const CONNECTION_TIMEOUT_MS = 5_000;
const COMMAND_TIMEOUT_MS = 5_000;
const RETIREMENT_TIMEOUT_MS = 5_000;
const RETIREMENT_POLL_MS = 50;

const failures = {
  endpoint: 'Worker memory probe endpoint must be an absolute ws:// or wss:// URL.',
  connection: 'Worker memory probe could not connect.',
  disconnected: 'Worker memory probe disconnected.',
  command: 'Worker memory probe command failed.',
  commandTimeout: 'Worker memory probe command timed out.',
  missingWorker: 'Expected worker target was not found.',
  ambiguousWorker: 'Worker target ownership was ambiguous.',
  heap: 'Worker memory probe returned invalid heap usage.',
  retirement: 'Worker targets did not retire in time.',
} as const;

type HeapUsage = {
  usedSize: number;
  totalSize: number;
  embedderHeapUsedSize?: number;
  backingStorageSize?: number;
};

type TargetInfo = {
  targetId: string;
  type: string;
  url: string;
  browserContextId?: string;
  parentId?: string;
  parentFrameId?: string;
};

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  sessionId?: string;
};

type ProtocolResponse = {
  id?: unknown;
  result?: unknown;
  error?: unknown;
  sessionId?: unknown;
};

function fixedError(message: string): Error {
  return new Error(message);
}

function validEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return (url.protocol === 'ws:' || url.protocol === 'wss:') && url.host.length > 0;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTargets(value: unknown): readonly TargetInfo[] {
  if (!isRecord(value) || !Array.isArray(value.targetInfos)) {
    throw fixedError(failures.command);
  }
  return value.targetInfos.map((target): TargetInfo => {
    if (
      !isRecord(target) ||
      typeof target.targetId !== 'string' ||
      typeof target.type !== 'string' ||
      typeof target.url !== 'string' ||
      (target.browserContextId !== undefined && typeof target.browserContextId !== 'string') ||
      (target.parentId !== undefined && typeof target.parentId !== 'string') ||
      (target.parentFrameId !== undefined && typeof target.parentFrameId !== 'string')
    ) {
      throw fixedError(failures.command);
    }
    return {
      targetId: target.targetId,
      type: target.type,
      url: target.url,
      ...(target.browserContextId === undefined
        ? {}
        : { browserContextId: target.browserContextId }),
      ...(target.parentId === undefined ? {} : { parentId: target.parentId }),
      ...(target.parentFrameId === undefined ? {} : { parentFrameId: target.parentFrameId }),
    };
  });
}

function parseHeap(value: unknown): HeapUsage {
  if (!isRecord(value)) throw fixedError(failures.heap);
  const required = [value.usedSize, value.totalSize];
  const optional = [value.embedderHeapUsedSize, value.backingStorageSize];
  if (
    required.some((item) => typeof item !== 'number' || !Number.isFinite(item) || item < 0) ||
    optional.some(
      (item) =>
        item !== undefined && (typeof item !== 'number' || !Number.isFinite(item) || item < 0),
    ) ||
    (value.usedSize as number) > (value.totalSize as number)
  ) {
    throw fixedError(failures.heap);
  }
  return {
    usedSize: value.usedSize as number,
    totalSize: value.totalSize as number,
    ...(value.embedderHeapUsedSize === undefined
      ? {}
      : { embedderHeapUsedSize: value.embedderHeapUsedSize as number }),
    ...(value.backingStorageSize === undefined
      ? {}
      : { backingStorageSize: value.backingStorageSize as number }),
  };
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class WorkerMemoryProbe {
  private nextId = 1;
  private disconnected = false;
  private closeRequested = false;
  private readonly pending = new Map<number, PendingRequest>();

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', this.onMessage);
    socket.addEventListener('close', this.onDisconnect);
    socket.addEventListener('error', this.onSocketError);
  }

  static async connect(endpoint: string): Promise<WorkerMemoryProbe> {
    if (!validEndpoint(endpoint)) throw fixedError(failures.endpoint);

    let socket: WebSocket;
    try {
      socket = new WebSocket(endpoint);
    } catch {
      throw fixedError(failures.connection);
    }
    const probe = new WorkerMemoryProbe(socket);
    try {
      await probe.waitForConnection();
      return probe;
    } catch {
      probe.close();
      throw fixedError(failures.connection);
    }
  }

  async sample(ownership: {
    expectedScriptURL: string;
    contextId: string;
    pageTargetId: string;
    pageFrameId?: string;
  }): Promise<{ workerId: string; heap: HeapUsage }> {
    const targets = await this.targets();
    const candidates = targets.filter((target) => this.ownsTarget(target, ownership));
    if (candidates.length === 0) throw fixedError(failures.missingWorker);
    if (candidates.length !== 1) throw fixedError(failures.ambiguousWorker);

    const worker = candidates[0]!;
    const sessionId = await this.attach(worker.targetId);
    let result: { workerId: string; heap: HeapUsage } | undefined;
    let failure: unknown;
    try {
      await this.request('HeapProfiler.collectGarbage', undefined, sessionId);
      const heap = parseHeap(await this.request('Runtime.getHeapUsage', undefined, sessionId));
      result = { workerId: worker.targetId, heap };
    } catch (error) {
      failure = error;
    } finally {
      try {
        await this.request('Target.detachFromTarget', { sessionId });
      } catch (error) {
        this.close();
        failure ??= error;
      }
    }
    if (failure) throw failure;
    return result!;
  }

  async waitForRetirement(ids: readonly string[]): Promise<void> {
    const remaining = new Set(ids);
    if (remaining.size === 0) return;
    const deadline = Date.now() + RETIREMENT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const targets = await this.targets(Math.max(1, deadline - Date.now()));
      const liveIds = new Set(targets.map(({ targetId }) => targetId));
      for (const id of remaining) if (!liveIds.has(id)) remaining.delete(id);
      if (remaining.size === 0) return;
      await delay(Math.min(RETIREMENT_POLL_MS, Math.max(1, deadline - Date.now())));
    }
    throw fixedError(failures.retirement);
  }

  close(): void {
    if (this.closeRequested) return;
    this.closeRequested = true;
    this.disconnectPending();
    try {
      this.socket.close();
    } catch {
      // Pending work was already rejected with the fixed disconnect failure.
    }
  }

  private readonly onMessage = (event: MessageEvent) => {
    let response: ProtocolResponse;
    try {
      if (typeof event.data !== 'string') throw new Error();
      const parsed: unknown = JSON.parse(event.data);
      if (!isRecord(parsed)) throw new Error();
      response = parsed;
    } catch {
      this.rejectAll(fixedError(failures.command));
      return;
    }
    if (typeof response.id !== 'number' || !Number.isSafeInteger(response.id)) return;
    const pending = this.pending.get(response.id);
    if (!pending) return;
    this.pending.delete(response.id);
    clearTimeout(pending.timer);
    if (
      response.sessionId !== pending.sessionId ||
      response.error !== undefined ||
      !isRecord(response.result)
    ) {
      pending.reject(fixedError(failures.command));
    } else pending.resolve(response.result);
  };

  private readonly onDisconnect = () => this.disconnectPending();

  private readonly onSocketError = () => this.disconnectPending();

  private waitForConnection(): Promise<void> {
    if (this.socket.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer);
        this.socket.removeEventListener('open', onOpen);
        this.socket.removeEventListener('close', onFailure);
        this.socket.removeEventListener('error', onFailure);
        if (error) reject(error);
        else resolve();
      };
      const onOpen = () => finish();
      const onFailure = () => finish(fixedError(failures.connection));
      const timer = setTimeout(() => onFailure(), CONNECTION_TIMEOUT_MS);
      this.socket.addEventListener('open', onOpen, { once: true });
      this.socket.addEventListener('close', onFailure, { once: true });
      this.socket.addEventListener('error', onFailure, { once: true });
    });
  }

  private ownsTarget(
    target: TargetInfo,
    ownership: {
      expectedScriptURL: string;
      contextId: string;
      pageTargetId: string;
      pageFrameId?: string;
    },
  ): boolean {
    if (target.type !== 'worker' || target.url !== ownership.expectedScriptURL) return false;
    if (target.browserContextId !== undefined && target.browserContextId !== ownership.contextId) {
      return false;
    }
    if (target.parentId !== undefined && target.parentId !== ownership.pageTargetId) return false;
    if (
      target.parentFrameId !== undefined &&
      ownership.pageFrameId !== undefined &&
      target.parentFrameId !== ownership.pageFrameId
    ) {
      return false;
    }

    const contextMatches = target.browserContextId === ownership.contextId;
    const parentMatches =
      target.parentId === ownership.pageTargetId ||
      (ownership.pageFrameId !== undefined && target.parentFrameId === ownership.pageFrameId);
    return contextMatches || parentMatches;
  }

  private async targets(timeoutMs = COMMAND_TIMEOUT_MS): Promise<readonly TargetInfo[]> {
    return parseTargets(await this.request('Target.getTargets', undefined, undefined, timeoutMs));
  }

  private async attach(targetId: string): Promise<string> {
    try {
      const attached = await this.request('Target.attachToTarget', { targetId, flatten: true });
      if (
        !isRecord(attached) ||
        typeof attached.sessionId !== 'string' ||
        !attached.sessionId.trim()
      ) {
        throw fixedError(failures.command);
      }
      return attached.sessionId;
    } catch (error) {
      // Chrome may have attached the worker before we received a usable session ID.
      this.close();
      throw error;
    }
  }

  private request(
    method: string,
    params?: Record<string, unknown>,
    sessionId?: string,
    timeoutMs = COMMAND_TIMEOUT_MS,
  ): Promise<unknown> {
    if (this.disconnected || this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(fixedError(failures.disconnected));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.pending.delete(id);
          reject(fixedError(failures.commandTimeout));
        },
        Math.min(COMMAND_TIMEOUT_MS, Math.max(1, timeoutMs)),
      );
      this.pending.set(id, { resolve, reject, timer, ...(sessionId ? { sessionId } : {}) });
      try {
        this.socket.send(
          JSON.stringify({
            id,
            method,
            ...(params ? { params } : {}),
            ...(sessionId ? { sessionId } : {}),
          }),
        );
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(fixedError(failures.disconnected));
      }
    });
  }

  private disconnectPending() {
    if (this.disconnected) return;
    this.disconnected = true;
    this.rejectAll(fixedError(failures.disconnected));
    this.socket.removeEventListener('message', this.onMessage);
    this.socket.removeEventListener('close', this.onDisconnect);
    this.socket.removeEventListener('error', this.onSocketError);
  }

  private rejectAll(error: Error) {
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    this.pending.clear();
  }
}
