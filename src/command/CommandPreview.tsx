import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  parseWorkerResponse,
  type BattleRate,
  type ClockStatus,
  type Command,
  type CommandOutcome,
  type FactionObservation,
  type GroundPointMeters,
  type GroupOrder,
  type WorkerRequest,
  type WorkerRequestPayload,
} from '../../packages/contracts/src/index.js';
import {
  createAdaptiveTacticalScenario,
  createChokepointScenario,
} from '../../packages/simulation/src/demoScenario.js';
import './command.css';

type ConnectionStatus = 'initializing' | 'ready' | 'error';

interface LifecycleEntry {
  command: Command;
  outcome?: CommandOutcome;
}

const rates: BattleRate[] = [0, 1, 2, 4];
const query = new URLSearchParams(location.search);
const isChokepointArena = query.get('arena') === 'chokepoint';
const contactPolicy = query.get('vision') === 'hidden' ? 'hidden' : 'all-visible-sandbox';
function commandArenaHref(chokepoint: boolean): string {
  const params = new URLSearchParams({ mode: 'command' });
  if (chokepoint) params.set('arena', 'chokepoint');
  for (const name of ['renderer', 'vision']) {
    const value = query.get(name);
    if (value !== null) params.set(name, value);
  }
  return `/?${params.toString()}`;
}
const BattlefieldView = lazy(() =>
  import('../battlefield').then(({ BattlefieldView }) => ({
    default: BattlefieldView,
  })),
);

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

function displayPoint(point: GroundPointMeters): string {
  return `X ${point.x.toFixed(2)}, Z ${point.z.toFixed(2)} m`;
}

export function CommandPreview() {
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const battleIdRef = useRef('');
  const rateRef = useRef<BattleRate | null>(null);
  const resumeRateRef = useRef<Exclude<BattleRate, 0>>(1);
  const [status, setStatus] = useState<ConnectionStatus>('initializing');
  const [error, setError] = useState('');
  const [observation, setObservation] = useState<FactionObservation | null>(null);
  const [clock, setClock] = useState<ClockStatus | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [measuredRate, setMeasuredRate] = useState<number | null>(null);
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
    const previousTitle = document.title;
    document.title = 'Shieldwall — Training skirmish';
    const worker = new Worker(new URL('../simulation.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;
    const battleId = crypto.randomUUID();
    battleIdRef.current = battleId;
    let rateSample: { tick: number; timeMs: number; requestedRate: BattleRate } | null = null;

    const applySnapshot = (nextObservation: FactionObservation, nextClock: ClockStatus) => {
      setObservation(nextObservation);
      setClock(nextClock);
      rateRef.current = nextClock.requestedRate;
      if (nextClock.requestedRate !== 0) resumeRateRef.current = nextClock.requestedRate;
      setSelectedGroupId((current) =>
        nextObservation.ownGroups.some((group) => group.groupId === current)
          ? current
          : (nextObservation.ownGroups[0]?.groupId ?? ''),
      );
      setSelectedEntityId((current) =>
        nextObservation.ownEntities.some((entity) => entity.entityId === current) ? current : null,
      );
      const nowMs = performance.now();
      if (nextClock.requestedRate === 0 || nextClock.suspended) {
        rateSample = null;
        setMeasuredRate(0);
      } else if (
        rateSample === null ||
        rateSample.requestedRate !== nextClock.requestedRate ||
        nextClock.discontinuity
      ) {
        rateSample = {
          tick: nextObservation.tick,
          timeMs: nowMs,
          requestedRate: nextClock.requestedRate,
        };
        setMeasuredRate(null);
      } else if (nowMs - rateSample.timeMs >= 500) {
        setMeasuredRate(
          ((nextObservation.tick - rateSample.tick) * 1000) /
            (nextObservation.tickHz * (nowMs - rateSample.timeMs)),
        );
        rateSample = {
          tick: nextObservation.tick,
          timeMs: nowMs,
          requestedRate: nextClock.requestedRate,
        };
      }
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
        rateRef.current = null;
        setStatus('error');
      } catch (failure) {
        setError(
          `Invalid worker response: ${failure instanceof Error ? failure.message : String(failure)}`,
        );
        rateRef.current = null;
        setStatus('error');
      }
    };

    worker.onerror = (event) => {
      setError(event.message || 'The simulation worker stopped unexpectedly.');
      rateRef.current = null;
      setStatus('error');
    };

    send({
      kind: 'initialize',
      battleId,
      scenario: {
        ...(isChokepointArena ? createChokepointScenario() : createAdaptiveTacticalScenario()),
        contactPolicy,
      },
      playerFactionId: 'reed',
      initialRate: 0,
    });
    if (document.hidden) send({ kind: 'set-suspended', suspended: true });

    const handleVisibilityChange = () => {
      send({ kind: 'set-suspended', suspended: document.hidden });
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || rateRef.current === null) return;
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(event.target.tagName))
      )
        return;
      event.preventDefault();
      send({ kind: 'set-rate', rate: rateRef.current === 0 ? resumeRateRef.current : 0 });
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('keydown', handleKeyDown);
      workerRef.current = null;
      worker.terminate();
      document.title = previousTitle;
    };
  }, []);

  const selectedGroup = observation?.ownGroups.find((group) => group.groupId === selectedGroupId);
  const selectedEntity = observation?.ownEntities.find(
    (entity) => entity.entityId === selectedEntityId,
  );
  const selectedMembers =
    observation?.ownEntities.filter((entity) =>
      selectedGroup?.memberIds.includes(entity.entityId),
    ) ?? [];
  const groupPosition =
    selectedMembers.length > 0
      ? {
          x:
            selectedMembers.reduce((sum, entity) => sum + entity.positionMeters.x, 0) /
            selectedMembers.length,
          z:
            selectedMembers.reduce((sum, entity) => sum + entity.positionMeters.z, 0) /
            selectedMembers.length,
        }
      : null;

  function chooseGroup(groupId: string) {
    setSelectedGroupId(groupId);
    setSelectedEntityId(null);
  }

  function chooseEntity(entityId: string) {
    const group = observation?.ownGroups.find((candidate) =>
      candidate.memberIds.includes(entityId),
    );
    if (!group) return;
    setSelectedGroupId(group.groupId);
    setSelectedEntityId(entityId);
  }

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

  function moveOnBattlefield(point: GroundPointMeters) {
    const x = Math.round(point.x * 100) / 100;
    const z = Math.round(point.z * 100) / 100;
    setDestinationX(String(x));
    setDestinationZ(String(z));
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
          <a className="command-preview__back" href={commandArenaHref(!isChokepointArena)}>
            {isChokepointArena ? '← Tactical sandbox' : 'Chokepoint training →'}
          </a>
          <h1>Command engine</h1>
          <p>
            {isChokepointArena ? (
              <>
                <strong>Chokepoint training arena</strong> · 12 versus 12
              </>
            ) : (
              'Training skirmish · 12 versus 12'
            )}
          </p>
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
          <span>Measured rate</span>
          <strong>{measuredRate === null ? '—' : `${measuredRate.toFixed(1)}×`}</strong>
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
          <p>Space toggles pause. Camera and orders remain available.</p>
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

      <div className="command-preview__tactical">
        <section
          className="command-preview__arena"
          aria-label={isChokepointArena ? 'Chokepoint tactical arena' : 'Tactical arena'}
        >
          <Suspense fallback={<p role="status">Preparing the tactical arena…</p>}>
            <BattlefieldView
              observation={observation}
              selectedGroupId={selectedGroupId}
              selectedEntityId={selectedEntityId}
              onSelectEntity={chooseEntity}
              onMove={moveOnBattlefield}
            />
          </Suspense>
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
              onChange={(event) => chooseGroup(event.target.value)}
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
                <div>
                  <dt>Movement</dt>
                  <dd className="command-preview__movement-status">
                    {selectedGroup.movement?.status ?? 'Holding'}
                    {selectedGroup.movement?.reason &&
                      ` · ${selectedGroup.movement.reason.replace('-', ' ')}`}
                  </dd>
                </div>
                <div>
                  <dt>Formation phase</dt>
                  <dd>{selectedGroup.movement?.phase ?? '—'}</dd>
                </div>
                <div>
                  <dt>Group position</dt>
                  <dd>{groupPosition ? displayPoint(groupPosition) : '—'}</dd>
                </div>
                {selectedEntity && (
                  <div>
                    <dt>Selected warrior</dt>
                    <dd>
                      {selectedEntity.entityId} · {displayPoint(selectedEntity.positionMeters)}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="command-preview__empty">No authoritative group frame yet.</p>
            )}
          </section>

          <section className="command-preview__panel" aria-labelledby="orders-title">
            <div className="command-preview__panel-heading">
              <div>
                <span className="command-preview__eyebrow">Group orders</span>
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
              {isChokepointArena
                ? 'Move Reed line to X -7, Z -6 through the 1.9 m gate centered at X -7. Orders may be prepared while paused.'
                : 'Right-click a point on the arena or enter coordinates to move the selected group. Orders may be prepared while paused.'}
            </p>
          </section>
        </div>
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
        {contactPolicy === 'hidden' ? (
          <strong>Training policy: enemy contacts withheld</strong>
        ) : (
          <strong>Training policy: all units visible</strong>
        )}
        <span>Directional battlefield perception is planned for the combat sandbox.</span>
      </aside>
    </main>
  );
}
