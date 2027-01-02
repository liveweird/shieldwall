import type { FactionObservation } from '../../packages/contracts/src/index.js';
import {
  LISTENING_SCOUT_GROUP_ID,
  LISTENING_SCOUT_ID,
  LISTENING_YARD_LAYOUTS,
  type ListeningYardLayout,
} from '../../packages/simulation/src/listeningYardScenario.js';

export type ListeningDrill = 'footsteps' | 'clashes' | 'cpu-post';

const listeningDrillLabels: Record<ListeningDrill, string> = {
  footsteps: 'Footsteps',
  clashes: 'Melee clashes',
  'cpu-post': 'CPU listening post',
};

export function ListeningYardControls({
  observation,
  layout,
  source,
  onConditionsChange,
}: {
  observation: FactionObservation | null;
  layout: ListeningYardLayout;
  source: ListeningDrill;
  onConditionsChange: (layout: ListeningYardLayout, source: ListeningDrill) => void;
}) {
  const isCpuPost = source === 'cpu-post';
  const scout = isCpuPost
    ? observation?.ownEntities.find(({ entityId }) => entityId === LISTENING_SCOUT_ID)
    : undefined;
  const group = isCpuPost
    ? observation?.ownGroups.find(({ groupId }) => groupId === LISTENING_SCOUT_GROUP_ID)
    : undefined;
  const heading = scout
    ? ((Math.round((scout.facingRadians * 180) / Math.PI) % 360) + 360) % 360
    : null;
  const assignment = group?.activeOrder.kind;
  const assignmentLabel =
    assignment === 'form' ? 'Form in place' : assignment === 'hold' ? 'Hold position' : '—';

  return (
    <section
      className="command-preview__weather-bar command-preview__structure-bar"
      aria-label="Listening Yard conditions"
    >
      <label htmlFor="listening-layout-setting">
        Listening conditions
        <select
          id="listening-layout-setting"
          value={layout}
          onChange={(event) =>
            onConditionsChange(event.target.value as ListeningYardLayout, source)
          }
        >
          {LISTENING_YARD_LAYOUTS.map((option) => (
            <option key={option} value={option}>
              {option === 'quiet' ? 'Quiet ground' : 'Heavy rain'}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor="listening-source-setting">
        Listening drill
        <select
          id="listening-source-setting"
          value={source}
          onChange={(event) => onConditionsChange(layout, event.target.value as ListeningDrill)}
        >
          {Object.entries(listeningDrillLabels).map(([option, label]) => (
            <option key={option} value={option}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <span>
        {isCpuPost
          ? 'Watch the scout’s facing through a 90-tick comparison, then switch conditions and run it again.'
          : source === 'clashes'
            ? 'The clock pauses at the first clash, then again at tick 89. In rain, move the listener from X 0, Z 5 toward X 0, Z 2 after the first pause and resume to listen from cover.'
            : 'Reports give direction only: nearby footsteps may come from either side, with allegiance and range unknown. Move the listener from X 0, Z 5 toward X 0, Z 2 while remaining behind the storehouse.'}
      </span>
      {scout && (
        <dl>
          <div>
            <dt>Scout heading</dt>
            <dd>{heading}°</dd>
          </div>
          <div>
            <dt>Scout position</dt>
            <dd>
              X {scout.positionMeters.x.toFixed(2)}, Z {scout.positionMeters.z.toFixed(2)} m
            </dd>
          </div>
          <div>
            <dt>Scout assignment</dt>
            <dd>{assignmentLabel}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
