import type { OwnWoundResponse, Tick } from '../../packages/contracts/src/index.js';
import { woundResponsePreparationTicks } from '../../packages/simulation/src/woundResponse.js';

export function WoundPreparationStatus({
  response,
  tick,
}: {
  response?: OwnWoundResponse;
  tick: Tick;
}) {
  const delay = woundResponsePreparationTicks(response, tick);
  return (
    <>
      <div>
        <dt>Extra preparation for a new attack</dt>
        <dd>{delay > 0 ? `+${delay} ${delay === 1 ? 'tick' : 'ticks'}` : 'None'}</dd>
      </div>
      {delay > 0 && response && (
        <div>
          <dt>Preparation penalty expires</dt>
          <dd>Tick {response.expiresTick}</dd>
        </div>
      )}
    </>
  );
}
