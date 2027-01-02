import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { ARROW_WOUND_RESPONSE_MODES } from '../../packages/simulation/src/arrowWoundResponseScenario.js';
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
  source = 'melee',
}: {
  observation: FactionObservation | null;
  mode: WoundResponseMode;
  onChange: (mode: WoundResponseMode) => void;
  source?: 'melee' | 'arrow';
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
  const arrowWound =
    source === 'arrow'
      ? defender?.condition?.wounds.find(({ kind }) => kind === 'puncture')
      : undefined;
  const modes = source === 'arrow' ? ARROW_WOUND_RESPONSE_MODES : WOUND_RESPONSE_MODES;

  return (
    <section
      className="command-preview__weather-bar"
      aria-label={
        source === 'arrow' ? 'Arrow wound response comparison' : 'Wound response comparison'
      }
    >
      <label>
        Wound comparison
        <select
          value={mode}
          onChange={(event) => onChange(event.target.value as WoundResponseMode)}
        >
          {modes.map((option) => (
            <option key={option} value={option}>
              {source === 'arrow'
                ? option === 'response'
                  ? 'Puncture with wound response'
                  : 'Puncture under the melee-only rule'
                : modeLabels[option]}
            </option>
          ))}
        </select>
      </label>
      <p>
        {source === 'arrow'
          ? 'Play to the puncture at tick 110, then issue Engage nearby for the selected defender. Resume to compare the start of the spear thrust and its deadline.'
          : 'Resume to compare the opening hit and when the defender’s next strike is due.'}
      </p>
      {defender && (
        <dl>
          <div>
            <dt>{source === 'arrow' ? 'Observed wound' : 'Incoming strike'}</dt>
            <dd>
              {source === 'arrow'
                ? arrowWound
                  ? `${arrowWound.region.replaceAll('-', ' ')} · puncture`
                  : '—'
                : incoming}
            </dd>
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
