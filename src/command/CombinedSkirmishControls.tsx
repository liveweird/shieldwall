export interface CombinedSkirmishSettings {
  size: 24 | 80 | 200;
  bowCommitment: boolean;
  wideBows: boolean;
  woundEffects: boolean;
}

export function CombinedSkirmishControls({
  settings,
  spectator,
  onChange,
}: {
  settings: CombinedSkirmishSettings;
  spectator: boolean;
  onChange: (settings: CombinedSkirmishSettings) => void;
}) {
  const { size, bowCommitment, wideBows, woundEffects } = settings;
  return (
    <section
      className="command-preview__weather-bar command-preview__structure-bar"
      aria-label="Combined skirmish controls"
    >
      <label htmlFor="combined-size-setting">
        Mixed population
        <select
          id="combined-size-setting"
          value={size}
          onChange={(event) =>
            onChange({
              ...settings,
              size: Number(event.target.value) as CombinedSkirmishSettings['size'],
            })
          }
        >
          <option value="24">24 actors</option>
          <option value="80">80 actors</option>
          <option value="200">200 actors</option>
        </select>
      </label>
      <label htmlFor="combined-bow-setting">
        CPU archer orders
        <select
          id="combined-bow-setting"
          value={bowCommitment ? 'finish' : 'standard'}
          onChange={(event) =>
            onChange({ ...settings, bowCommitment: event.target.value === 'finish' })
          }
        >
          <option value="standard">Standard orders</option>
          <option value="finish">Finish viable draws</option>
        </select>
      </label>
      {size === 80 && !bowCommitment && (
        <label htmlFor="combined-bow-position-setting">
          Reed archer deployment
          <select
            id="combined-bow-position-setting"
            value={wideBows ? 'wide' : 'standard'}
            onChange={(event) => onChange({ ...settings, wideBows: event.target.value === 'wide' })}
          >
            <option value="standard">Behind the line</option>
            <option value="wide">East flank</option>
          </select>
        </label>
      )}
      {size === 24 && !bowCommitment && !spectator && (
        <label htmlFor="combined-wound-effects">
          Wound effects
          <select
            id="combined-wound-effects"
            value={woundEffects ? 'response' : 'standard'}
            onChange={(event) =>
              onChange({ ...settings, woundEffects: event.target.value === 'response' })
            }
          >
            <option value="standard">Standard combat</option>
            <option value="response">Wound response and fatalities</option>
          </select>
        </label>
      )}
      <span>
        {wideBows
          ? 'The Reed bow rank starts on the east flank with the same equipment and command rules.'
          : 'Mounted, draft, dog-supported and foot units share one observed battle.'}
      </span>
    </section>
  );
}
