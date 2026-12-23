import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  parseWorkerResponse,
  type BattleRate,
  type ClockStatus,
  type Command,
  type CommandOutcome,
  type FactionObservation,
  type GroupOrder,
  type WorkerRequest,
  type WorkerRequestPayload,
} from '../../packages/contracts/src/index.js';
import { createDemoScenario } from '../../packages/simulation/src/demoScenario.js';
import './command.css';

type ConnectionStatus = 'initializing' | 'ready' | 'error';

interface LifecycleEntry {
  command: Command;
  outcome?: CommandOutcome;
}

const rates: BattleRate[] = [0, 1, 2, 4];

function describeOrder(order: GroupOrder): string {
  if (order.kind === 'hold') return 'Holding position';
  return `Move to X ${order.destinationMeters.x}, Z ${order.destinationMeters.z}`;
}

function outcomeDetail(outcome: CommandOutcome): string {
  switch (outcome.status) {
    case 'accepted':
      return `Accepted at tick ${outcome.acceptedTick}; scheduled for ${outcome.executeTick}.`;
    case 'executed':
      return `Executed at tick ${outcome.executeTick}.`;
    case 'cancelled':
      return `Cancelled at tick ${outcome.cancelledTick}: ${outcome.reason}.`;
    case 'rejected':
      return `Rejected at tick ${outcome.rejectedTick}: ${outcome.reason}.`;
  }
}

export function CommandPreview() {
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const battleIdRef = useRef('');
  const [status, setStatus] = useState<ConnectionStatus>('initializing');
  const [error, setError] = useState('');
  const [observation, setObservation] = useState<FactionObservation | null>(null);
  const [clock, setClock] = useState<ClockStatus | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [destinationX, setDestinationX] = useState('0');
  const [destinationZ, setDestinationZ] = useState('0');
  const [lifecycles, setLifecycles] = useState<LifecycleEntry[]>([]);

  function send(payload: WorkerRequestPayload) {
    const worker = workerRef.current;
    if (!worker) return;
    requestIdRef.current += 1;
    const request: WorkerRequest = {
      schemaVersion: 1,
      messageKind: 'request',
      requestId: `ui-${requestIdRef.current}`,
      payload,
    };
    worker.postMessage(request);
  }

  useEffect(() => {
    const worker = new Worker(new URL('../simulation.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;
    const battleId = crypto.randomUUID();
    battleIdRef.current = battleId;

    const applySnapshot = (nextObservation: FactionObservation, nextClock: ClockStatus) => {
      setObservation(nextObservation);
      setClock(nextClock);
      setSelectedGroupId((current) =>
        nextObservation.ownGroups.some((group) => group.groupId === current)
          ? current
          : (nextObservation.ownGroups[0]?.groupId ?? ''),
      );
    };

    worker.onmessage = (event: MessageEvent<unknown>) => {
      try {
        const response = parseWorkerResponse(event.data);
        const { payload } = response;
        if (payload.kind === 'ready') {
          setStatus('ready');
          applySnapshot(payload.observation, payload.clock);
          return;
        }
        if (payload.kind === 'frame') {
          applySnapshot(payload.observation, payload.clock);
          return;
        }
        if (payload.kind === 'command-outcome') {
          setLifecycles((current) =>
            current.map((entry) =>
              entry.command.commandId === payload.outcome.commandId
                ? { ...entry, outcome: payload.outcome }
                : entry,
            ),
          );
          return;
        }
        setError(`${payload.code}: ${payload.message}`);
        setStatus('error');
      } catch (failure) {
        setError(
          `Invalid worker response: ${failure instanceof Error ? failure.message : String(failure)}`,
        );
        setStatus('error');
      }
    };

    worker.onerror = (event) => {
      setError(event.message || 'The simulation worker stopped unexpectedly.');
      setStatus('error');
    };

    send({
      kind: 'initialize',
      battleId,
      scenario: createDemoScenario(),
      playerFactionId: 'reed',
      initialRate: 0,
    });
    if (document.hidden) send({ kind: 'set-suspended', suspended: true });

    const handleVisibilityChange = () => {
      send({ kind: 'set-suspended', suspended: document.hidden });
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      workerRef.current = null;
      worker.terminate();
    };
  }, []);

  const selectedGroup = observation?.ownGroups.find((group) => group.groupId === selectedGroupId);

  function submitOrder(order: GroupOrder) {
    if (!selectedGroup || status !== 'ready') return;
    const command: Command = {
      schemaVersion: 1,
      commandId: `command-${crypto.randomUUID()}`,
      issuerFactionId: 'reed',
      groupId: selectedGroup.groupId,
      groupRevision: selectedGroup.revision,
      order,
      battleId: battleIdRef.current,
    };
    setLifecycles((current) => [{ command }, ...current].slice(0, 8));
    send({ kind: 'submit-command', command });
  }

  function issueMove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const x = Number(destinationX);
    const z = Number(destinationZ);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    submitOrder({ kind: 'move', destinationMeters: { x, z } });
  }

  const controlsDisabled = status !== 'ready' || !clock;
  const tick = observation?.tick;
  const gameSeconds = observation ? observation.tick / observation.tickHz : null;

  return (
    <main className="command-preview">
      <header className="command-preview__header">
        <div>
          <a className="command-preview__back" href="/">
            ← Prototype preview
          </a>
          <h1>Command engine</h1>
          <p>Worker-backed group intent preview</p>
        </div>
        <div className={`command-preview__connection is-${status}`} role="status">
          <span aria-hidden="true" />
          {status === 'initializing' ? 'Initializing worker' : status}
        </div>
      </header>

      {error && (
        <div className="command-preview__error" role="alert">
          <strong>Simulation unavailable.</strong> {error}
        </div>
      )}

      <section className="command-preview__telemetry" aria-label="Battle clock">
        <div>
          <span>Battle tick</span>
          <strong>{tick ?? '—'}</strong>
        </div>
        <div>
          <span>Game time</span>
          <strong>{gameSeconds == null ? '—' : `${gameSeconds.toFixed(1)} s`}</strong>
        </div>
        <div>
          <span>Requested rate</span>
          <strong>{clock ? `${clock.requestedRate}×` : '—'}</strong>
        </div>
        <div>
          <span>Enemy contacts</span>
          <strong>{observation?.enemyContacts.length ?? '—'}</strong>
        </div>
        <div>
          <span>Clock status</span>
          <strong>{clock?.suspended ? 'Suspended' : 'Active'}</strong>
        </div>
        <div>
          <span>Worker load</span>
          <strong>{clock?.overloaded ? 'Overloaded' : 'Normal'}</strong>
        </div>
        <div>
          <span>Continuity</span>
          <strong>{clock?.discontinuity ? 'Interrupted' : 'Continuous'}</strong>
        </div>
      </section>

      <section className="command-preview__rates" aria-labelledby="battle-rate-label">
        <div>
          <h2 id="battle-rate-label">Battle rate</h2>
          <p>Clock values update only when an authoritative frame arrives.</p>
        </div>
        <div className="command-preview__rate-buttons">
          {rates.map((rate) => (
            <button
              key={rate}
              type="button"
              aria-pressed={clock?.requestedRate === rate}
              disabled={controlsDisabled}
              onClick={() => send({ kind: 'set-rate', rate })}
            >
              {rate === 0 ? 'Pause' : `${rate}×`}
            </button>
          ))}
        </div>
      </section>

      <div className="command-preview__workspace">
        <section className="command-preview__panel" aria-labelledby="groups-title">
          <div className="command-preview__panel-heading">
            <div>
              <span className="command-preview__eyebrow">Reed faction</span>
              <h2 id="groups-title">Own group roster</h2>
            </div>
            <span>{observation?.ownGroups.length ?? 0} groups</span>
          </div>

          <label htmlFor="command-group">Selected group</label>
          <select
            id="command-group"
            value={selectedGroupId}
            disabled={status !== 'ready' || !observation?.ownGroups.length}
            onChange={(event) => setSelectedGroupId(event.target.value)}
          >
            {!observation?.ownGroups.length && <option value="">Waiting for frame…</option>}
            {observation?.ownGroups.map((group) => (
              <option key={group.groupId} value={group.groupId}>
                {group.groupId} · {group.memberIds.length} members
              </option>
            ))}
          </select>

          {selectedGroup ? (
            <dl className="command-preview__group-detail">
              <div>
                <dt>Members</dt>
                <dd>{selectedGroup.memberIds.length}</dd>
              </div>
              <div>
                <dt>Revision</dt>
                <dd>{selectedGroup.revision}</dd>
              </div>
              <div>
                <dt>Active intent</dt>
                <dd>{describeOrder(selectedGroup.activeOrder)}</dd>
              </div>
            </dl>
          ) : (
            <p className="command-preview__empty">No authoritative group frame yet.</p>
          )}
        </section>

        <section className="command-preview__panel" aria-labelledby="orders-title">
          <div className="command-preview__panel-heading">
            <div>
              <span className="command-preview__eyebrow">Intent only</span>
              <h2 id="orders-title">Issue an order</h2>
            </div>
          </div>

          <form className="command-preview__order-form" onSubmit={issueMove}>
            <div className="command-preview__coordinates">
              <label>
                Destination X
                <input
                  type="number"
                  step="any"
                  required
                  value={destinationX}
                  onChange={(event) => setDestinationX(event.target.value)}
                />
              </label>
              <label>
                Destination Z
                <input
                  type="number"
                  step="any"
                  required
                  value={destinationZ}
                  onChange={(event) => setDestinationZ(event.target.value)}
                />
              </label>
            </div>
            <div className="command-preview__order-actions">
              <button type="submit" disabled={!selectedGroup || status !== 'ready'}>
                Issue move
              </button>
              <button
                type="button"
                disabled={!selectedGroup || status !== 'ready'}
                onClick={() => submitOrder({ kind: 'hold' })}
              >
                Hold position
              </button>
            </div>
          </form>

          <p className="command-preview__notice">
            Orders set group intent. The movement system is still in development.
          </p>
        </section>
      </div>

      <section className="command-preview__panel" aria-labelledby="lifecycle-title">
        <div className="command-preview__panel-heading">
          <div>
            <span className="command-preview__eyebrow">Worker responses</span>
            <h2 id="lifecycle-title">Command lifecycle</h2>
          </div>
        </div>
        {lifecycles.length ? (
          <ol className="command-preview__lifecycles" aria-live="polite">
            {lifecycles.map(({ command, outcome }) => (
              <li key={command.commandId}>
                <div>
                  <strong>{outcome?.status ?? 'submitted'}</strong>
                  <code>{command.commandId}</code>
                </div>
                <p>
                  {describeOrder(command.order)} ·{' '}
                  {outcome ? outcomeDetail(outcome) : 'Awaiting worker response.'}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="command-preview__empty">No commands submitted in this battle.</p>
        )}
      </section>

      <aside className="command-preview__policy" aria-label="Observation policy">
        <strong>Training policy: all units visible</strong>
        <span>
          Enemy contact count reflects this training sandbox; battlefield intelligence is not hidden
          here.
        </span>
      </aside>
    </main>
  );
}
