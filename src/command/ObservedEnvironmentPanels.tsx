import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { snowCoverFraction } from '../../packages/simulation/src/environment.js';
import { displayPercent } from './observationFormatting.js';

function describeLight(lux: number): string {
  if (lux < 1) return 'Moonlight';
  if (lux < 3_000) return 'Storm-darkened day';
  return 'Daylight';
}

function describeRain(millimetersPerHour: number): string {
  if (millimetersPerHour < 0.1) return 'None';
  if (millimetersPerHour < 10) return 'Light';
  if (millimetersPerHour < 25) return 'Steady';
  return 'Heavy';
}

function describeWind(metersPerSecond: number): string {
  if (metersPerSecond < 1) return 'Calm';
  if (metersPerSecond < 4) return 'Breeze';
  if (metersPerSecond < 8) return 'Fresh';
  return 'Strong';
}

export function ObservedConditions({
  observation,
  lightLabel,
  showSnow,
  showFire,
}: {
  observation: FactionObservation | null;
  lightLabel?: string;
  showSnow: boolean;
  showFire: boolean;
}) {
  const tick = observation?.tick;
  const environment = observation?.environment;
  const windSpeed = environment
    ? Math.hypot(
        environment.forcing.windMetersPerSecond.x,
        environment.forcing.windMetersPerSecond.z,
      )
    : null;
  return (
    <section className="command-preview__panel" aria-labelledby="conditions-title">
      <div className="command-preview__panel-heading">
        <h2 id="conditions-title">Observed conditions</h2>
        <span>Tick {tick ?? '—'}</span>
      </div>
      {environment ? (
        <dl className="command-preview__conditions">
          <div>
            <dt>Light</dt>
            <dd>
              {lightLabel ?? describeLight(environment.forcing.illuminanceLux)} ·{' '}
              {environment.forcing.illuminanceLux < 1
                ? environment.forcing.illuminanceLux.toFixed(3)
                : environment.forcing.illuminanceLux.toFixed(0)}{' '}
              lx
            </dd>
          </div>
          <div>
            <dt>Ambient sight limit</dt>
            <dd>{environment.ambientSightRangeMeters.toFixed(1)} m estimated</dd>
          </div>
          <div>
            <dt>Rain</dt>
            <dd>
              {describeRain(environment.forcing.rainMillimetersPerHour)} ·{' '}
              {environment.forcing.rainMillimetersPerHour.toFixed(1)} mm/h
            </dd>
          </div>
          {showSnow && (
            <>
              <div>
                <dt>Snowfall</dt>
                <dd>{(environment.forcing.snowfallMillimetersPerHour ?? 0).toFixed(1)} mm/h</dd>
              </div>
              <div>
                <dt>Snow depth</dt>
                <dd>{(environment.snowDepthMillimeters ?? 0).toFixed(1)} mm</dd>
              </div>
              <div>
                <dt>Snow cover</dt>
                <dd>{displayPercent(snowCoverFraction(environment.snowDepthMillimeters))}</dd>
              </div>
            </>
          )}
          <div>
            <dt>Wind</dt>
            <dd>
              {describeWind(windSpeed ?? 0)} · {(windSpeed ?? 0).toFixed(1)} m/s
            </dd>
          </div>
          <div>
            <dt>Air</dt>
            <dd>{displayPercent(environment.forcing.relativeHumidityFraction)} humidity</dd>
          </div>
          <div>
            <dt>Ground</dt>
            <dd>{displayPercent(environment.groundWetnessFraction)} wet</dd>
          </div>
          {showFire && (
            <>
              <div>
                <dt>Observed fire</dt>
                <dd>{observation?.fireEffects?.length ?? 0} visible effects</dd>
              </div>
              <div>
                <dt>Flame / smoke</dt>
                <dd>
                  {observation?.fireEffects?.filter(({ kind }) => kind === 'flame').length ?? 0}
                  {' / '}
                  {observation?.fireEffects?.filter(({ kind }) => kind === 'smoke').length ?? 0}
                </dd>
              </div>
            </>
          )}
        </dl>
      ) : (
        <p>Waiting for observed conditions.</p>
      )}
    </section>
  );
}

export function GateStatus({
  observedGate,
  obstacles,
  showGuidance,
}: {
  observedGate?: NonNullable<FactionObservation['structures']>[number];
  obstacles?: FactionObservation['obstacles'];
  showGuidance: boolean;
}) {
  return (
    <section
      className="command-preview__panel command-preview__structure-status"
      aria-labelledby="structure-status-title"
      data-gate-state={observedGate?.status}
      data-gate-visibility={observedGate?.visibility}
      data-gate-observed-tick={observedGate?.observedTick}
    >
      <div className="command-preview__panel-heading">
        <h2 id="structure-status-title">Timber gate</h2>
        <span>Faction observation</span>
      </div>
      {observedGate ? (
        <dl className="command-preview__conditions">
          <div>
            <dt>Gate state</dt>
            <dd className={`is-${observedGate.status}`}>
              {observedGate.status[0].toUpperCase() + observedGate.status.slice(1)}
            </dd>
          </div>
          <div>
            <dt>Sighting</dt>
            <dd>
              {observedGate.visibility === 'visible'
                ? `Visible now · tick ${observedGate.observedTick}`
                : `Last seen · tick ${observedGate.observedTick}`}
            </dd>
          </div>
          <div>
            <dt>Known passage</dt>
            <dd>
              {obstacles?.some(({ obstacleId }) => obstacleId === observedGate.obstacle.obstacleId)
                ? 'Blocked'
                : 'Open'}
            </dd>
          </div>
        </dl>
      ) : (
        <p>Waiting for a faction observation of the gate.</p>
      )}
      {showGuidance && (
        <p className="command-preview__structure-guidance">
          Reed crossing begins at X −0.5, Z 10. Preview X −0.5, Z −9 to inspect the known passage
          before and after the gate falls.
        </p>
      )}
    </section>
  );
}

export function FireStatus({
  observation,
  onPrepareWithdrawal,
}: {
  observation: FactionObservation | null;
  onPrepareWithdrawal: () => void;
}) {
  return (
    <section
      className="command-preview__panel command-preview__fire-status"
      aria-labelledby="fire-status-title"
    >
      <div className="command-preview__panel-heading">
        <h2 id="fire-status-title">Fire line</h2>
        <span>Observed only</span>
      </div>
      <dl className="command-preview__conditions">
        <div>
          <dt>Burn injuries</dt>
          <dd>
            {observation?.ownEntities.reduce(
              (count, entity) =>
                count + (entity.condition?.wounds.some(({ kind }) => kind === 'burn') ? 1 : 0),
              0,
            ) ?? 0}{' '}
            Reed warriors
          </dd>
        </div>
        <div>
          <dt>Shaken / routing</dt>
          <dd>
            {observation?.ownEntities.filter(
              ({ moraleState }) =>
                moraleState?.status === 'shaken' || moraleState?.status === 'routing',
            ).length ?? 0}
          </dd>
        </div>
      </dl>
      <p className="command-preview__fire-guidance">
        Withdraw Reed archers to X 0, Z 17 before the flame front takes hold, or hold and observe
        how panic spreads through the line.
      </p>
      <button
        type="button"
        disabled={!observation?.ownGroups.some(({ groupId }) => groupId === 'reed-archers')}
        onClick={onPrepareWithdrawal}
      >
        Prepare archer withdrawal
      </button>
    </section>
  );
}

export function ScoutedContacts({
  enemyContacts,
}: {
  enemyContacts?: FactionObservation['enemyContacts'];
}) {
  return (
    <section className="command-preview__panel" aria-labelledby="contacts-title">
      <div className="command-preview__panel-heading">
        <h2 id="contacts-title">Scouted contacts</h2>
      </div>
      {enemyContacts?.length ? (
        <ul className="command-preview__lifecycles" aria-label="Enemy sightings">
          {enemyContacts.map((contact) => (
            <li key={contact.entityId}>
              <div>
                <strong>{contact.entityId}</strong>
                <span>{contact.visibility === 'visible' ? 'Visible' : 'Last seen'}</span>
              </div>
              <p>
                X {contact.positionMeters.x.toFixed(1)}, Z {contact.positionMeters.z.toFixed(1)} m ·
                Tick {contact.observedTick}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p>No enemies sighted.</p>
      )}
    </section>
  );
}
