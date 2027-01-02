import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { ENGAGEMENT_DEFENDER_ID } from '../../packages/simulation/src/engagementStanceScenario.js';
import { woundResponsePreparationTicks } from '../../packages/simulation/src/woundResponse.js';
import {
  WOUND_RESPONSE_MODES,
  type WoundResponseMode,
} from '../../packages/simulation/src/woundResponseScenario.js';

const modeLabels: Record<WoundResponseMode, string> = {
  response: 'Flank cut with wound response',
  control: 'Flank cut with interruption only',
  blocked: 'Shield block',
};

export function WoundResponseComparison({
  observation,
  mode,
  onChange,
}: {
  observation: FactionObservation | null;
  mode: WoundResponseMode;
  onChange: (mode: WoundResponseMode) => void;
}) {
  const defender = observation?.ownEntities.find(
    ({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID,
  );
  const opening = observation?.meleeEvents?.find(
    ({ targetId, tick }) => targetId === defender?.entityId && tick === 9,
  );
  const response = observation?.ownWoundResponses?.find(
    ({ entityId }) => entityId === defender?.entityId,
  );
  const melee = defender?.meleeState;
  const delay =
    response && observation ? woundResponsePreparationTicks(response, observation.tick) : 0;
  const interrupted = melee?.phase === 'recovery' && melee.attackInterrupted;
  const incoming = opening
    ? `Tick ${opening.tick} · ${opening.result.replaceAll('-', ' ')}${opening.region ? ` · ${opening.region.replace('-', ' ')}` : ''}`
    : '—';

  return (
    <section className="command-preview__weather-bar" aria-label="Wound response comparison">
      <label>
        Wound comparison
        <select
          value={mode}
          onChange={(event) => onChange(event.target.value as WoundResponseMode)}
        >
          {WOUND_RESPONSE_MODES.map((option) => (
            <option key={option} value={option}>
              {modeLabels[option]}
            </option>
          ))}
        </select>
      </label>
      <p>Resume to compare the opening hit and when the defender’s next strike is due.</p>
      {defender && (
        <dl>
          <div>
            <dt>Incoming strike</dt>
            <dd>{incoming}</dd>
          </div>
          <div>
            <dt>Spear phase</dt>
            <dd>
              {interrupted ? 'Interrupted recovery' : (melee?.phase.replaceAll('-', ' ') ?? '—')}
            </dd>
          </div>
          <div>
            <dt>Phase ends</dt>
            <dd>{melee && 'phaseEndsTick' in melee ? melee.phaseEndsTick : '—'}</dd>
          </div>
          <div>
            <dt>Extra preparation for a new attack</dt>
            <dd>{delay > 0 ? `+${delay} ${delay === 1 ? 'tick' : 'ticks'}` : 'None'}</dd>
          </div>
          <div>
            <dt>Preparation penalty expires</dt>
            <dd>{response?.expiresTick ?? '—'}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
