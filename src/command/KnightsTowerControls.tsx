import type { GroundPointMeters } from '../../packages/contracts/src/index.js';
import {
  KNIGHTS_TOWER_RECOVERY_DESTINATION,
  KNIGHTS_TOWER_SOUTH_DECK_DESTINATION,
  KNIGHTS_TOWER_YARD_DESTINATION,
  type KnightsTowerGuardSetup,
} from '../../packages/simulation/src/knightsTowerScenario.js';
import {
  TOWER_INTERIOR_DESTINATION,
  TOWER_PLATFORM_DESTINATION,
} from '../../packages/simulation/src/towerScenario.js';

export function KnightsTowerRouteGuide({
  rankSetup,
  formatPoint,
}: {
  rankSetup?: KnightsTowerGuardSetup;
  formatPoint: (point: GroundPointMeters) => string;
}) {
  return (
    <section className="command-preview__notice" aria-label="Knight’s Tower route">
      <p>
        Set Destination level and coordinates, then choose Issue move. Wait for arrival at each
        stop. Click open ground or the visible deck to move directly to that level.
      </p>
      <ol>
        <li>Courtyard · Ground · {formatPoint(KNIGHTS_TOWER_YARD_DESTINATION)}</li>
        <li>Tower room · Ground · {formatPoint(TOWER_INTERIOR_DESTINATION)}</li>
        <li>Fighting deck · Raised platform · {formatPoint(TOWER_PLATFORM_DESTINATION)}</li>
        {rankSetup === 'guarded' && (
          <li>
            South deck staging · Raised platform ·{' '}
            {formatPoint(KNIGHTS_TOWER_SOUTH_DECK_DESTINATION)}
          </li>
        )}
        {rankSetup === 'recovery' && (
          <li>
            Recovery stop · Raised platform · {formatPoint(KNIGHTS_TOWER_RECOVERY_DESTINATION)}
          </li>
        )}
      </ol>
      <p>
        {rankSetup && 'The company starts in two files and uses the stair in single file. '}
        To descend the south stair and return, use the courtyard destination again.
      </p>
      {rankSetup === 'recovery' && (
        <p>
          If the direct descent stalls during staging, use Move to the recovery stop while Issue
          move is available. Wait for the company to reform, then try the courtyard again.
        </p>
      )}
      {rankSetup === 'guarded' && (
        <p>
          Stage on the south deck before ordering the return. If the guards block the direct
          descent, choose Restart Knight’s Tower rank and use the staging stop.
        </p>
      )}
    </section>
  );
}

export function KnightsTowerGuardControls({
  setup,
  arenaHref,
}: {
  setup: KnightsTowerGuardSetup;
  arenaHref: string;
}) {
  return (
    <section
      className="command-preview__weather-bar command-preview__structure-bar"
      aria-label="Knight’s Tower setup"
    >
      <label>
        Deck guards
        <select
          value={setup}
          onChange={(event) => {
            const next = new URL(arenaHref, window.location.origin);
            if (event.target.value === 'clear') next.searchParams.delete('tower-guards');
            else next.searchParams.set('tower-guards', event.target.value);
            window.location.assign(next);
          }}
        >
          <option value="clear">Clear staging</option>
          <option value="guarded">Guarded staging</option>
          <option value="recovery">Guarded recovery</option>
        </select>
      </label>
      <span>Changing the setup restarts the drill.</span>
    </section>
  );
}
