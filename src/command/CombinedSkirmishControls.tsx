export function CombinedSkirmishControls({
  size,
  bowCommitment,
  wideBows,
  onChange,
}: {
  size: 24 | 80 | 200;
  bowCommitment: boolean;
  wideBows: boolean;
  onChange: (size: 24 | 80 | 200, bowCommitment: boolean, wideBows: boolean) => void;
}) {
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
            onChange(Number(event.target.value) as 24 | 80 | 200, bowCommitment, wideBows)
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
          onChange={(event) => onChange(size, event.target.value === 'finish', wideBows)}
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
            onChange={(event) => onChange(size, bowCommitment, event.target.value === 'wide')}
          >
            <option value="standard">Behind the line</option>
            <option value="wide">East flank</option>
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
