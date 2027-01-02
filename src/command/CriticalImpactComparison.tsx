import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { getWeaponProfile } from '../../packages/simulation/src/equipment.js';
import {
  CRITICAL_IMPACT_DEFENDER_ID,
  CRITICAL_IMPACT_MODES,
  type CriticalImpactMode,
} from '../../packages/simulation/src/criticalImpactScenario.js';

const strikeLabels: Record<CriticalImpactMode, string> = {
  fatal: 'Rested attacker',
  ordinary: 'Fatigued attacker',
  legacy: 'Rested attacker under the previous rule',
};

export function criticalCasualties(observation: FactionObservation | null) {
  if (!observation?.ownFatalities) return;
  const fatalities = new Set(observation.ownFatalities.map(({ entityId }) => entityId));
  let fatal = 0;
  let incapacitated = 0;
  for (const entity of observation.ownEntities) {
    if (!entity.condition?.incapacitated) continue;
    if (fatalities.has(entity.entityId)) fatal += 1;
    else incapacitated += 1;
  }
  return { fatal, incapacitated };
}

export function CriticalImpactComparison({
  observation,
  mode,
  onChange,
}: {
  observation: FactionObservation | null;
  mode: CriticalImpactMode;
  onChange: (mode: CriticalImpactMode) => void;
}) {
  const defender = observation?.ownEntities.find(
    ({ entityId }) => entityId === CRITICAL_IMPACT_DEFENDER_ID,
  );
  const fatality = observation?.ownFatalities?.find(
    ({ entityId }) => entityId === CRITICAL_IMPACT_DEFENDER_ID,
  );
  const wounds = defender?.condition?.wounds;
  const freshHeadWound = fatality
    ? wounds?.find(({ woundId }) => woundId === fatality.woundId)
    : wounds?.filter(({ region, kind }) => region === 'head' && kind === 'puncture').at(-1);
  const contact = observation?.meleeEvents?.find(
    ({ result, targetId }) => result === 'hit' && targetId === CRITICAL_IMPACT_DEFENDER_ID,
  );
  const outcome = fatality
    ? 'Fatal'
    : defender?.condition?.incapacitated
      ? 'Incapacitated'
      : 'Active';
  return (
    <section className="command-preview__weather-bar" aria-label="Critical impact comparison">
      <label>
        Strike setup
        <select
          value={mode}
          onChange={(event) => {
            const selected = CRITICAL_IMPACT_MODES.find((option) => option === event.target.value);
            if (selected) onChange(selected);
          }}
        >
          {CRITICAL_IMPACT_MODES.map((option) => (
            <option key={option} value={option}>
              {strikeLabels[option]}
            </option>
          ))}
        </select>
      </label>
      <p>Resume to inspect the opening strike and the defender’s outcome.</p>
      {defender && (
        <dl>
          <div>
            <dt>Defender outcome</dt>
            <dd>{outcome}</dd>
          </div>
          <div>
            <dt>Impact tick</dt>
            <dd>{fatality?.tick ?? contact?.tick ?? '—'}</dd>
          </div>
          <div>
            <dt>New head wound</dt>
            <dd>
              {freshHeadWound
                ? `${freshHeadWound.kind} · ${freshHeadWound.severity.toFixed(6)}`
                : '—'}
            </dd>
          </div>
        </dl>
      )}
      {!!observation?.groundWeapons?.length && (
        <ul aria-label="Visible weapons on the ground">
          {observation.groundWeapons.map((weapon) => (
            <li key={weapon.weaponId} data-ground-weapon-id={weapon.weaponId}>
              {getWeaponProfile(weapon.weaponProfileId)?.label ?? weapon.weaponProfileId}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
