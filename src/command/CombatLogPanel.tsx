import type { FactionObservation, LivingEntity } from '../../packages/contracts/src/index.js';
import { displayPercent, displayWoundPart } from './observationFormatting.js';

export function CombatLogPanel({
  observation,
  selectedMembers,
  supportsShieldwall,
  supportsRanged,
  supportsMorale,
  groupArrows,
  ownCriticalCasualtyLabel,
}: {
  observation: FactionObservation | null;
  selectedMembers: readonly LivingEntity[];
  supportsShieldwall: boolean;
  supportsRanged: boolean;
  supportsMorale: boolean;
  groupArrows: number;
  ownCriticalCasualtyLabel?: string;
}) {
  return (
    <section className="command-preview__panel" aria-labelledby="melee-title">
      <div className="command-preview__panel-heading">
        <h2 id="melee-title">Combat log</h2>
      </div>
      {supportsShieldwall && (
        <p>
          Braced shields (selected group):{' '}
          {selectedMembers.filter((member) => member.shieldBraced).length} /{' '}
          {selectedMembers.length}
        </p>
      )}
      {supportsRanged && (
        <div className="command-preview__ranged-summary">
          <p>
            <span>Group arrows remaining</span> <strong>{groupArrows}</strong>
          </p>
          <p>
            <span>Arrows in flight</span> <strong>{observation?.projectiles?.length ?? 0}</strong>
          </p>
          {observation?.rangedEvents?.length ? (
            <ol className="command-preview__lifecycles" aria-label="Recent ranged events">
              {[...observation.rangedEvents]
                .reverse()
                .slice(0, 4)
                .map((event) => (
                  <li key={event.eventId}>
                    <div>
                      <strong>
                        {event.kind === 'release'
                          ? 'Arrow released'
                          : event.friendlyFire
                            ? 'Friendly fire'
                            : displayWoundPart(event.result)}
                      </strong>
                      <span>Tick {event.tick}</span>
                    </div>
                    <p>
                      {event.kind === 'release'
                        ? (event.shooterId ?? 'Observed arrow')
                        : `${event.targetId ?? 'Observed contact'}${event.region ? ` · ${displayWoundPart(event.region)}` : ''}`}
                    </p>
                  </li>
                ))}
            </ol>
          ) : (
            <p>No observed arrows yet.</p>
          )}
        </div>
      )}
      {supportsMorale && (
        <p>
          {observation?.factionId === 'hill' ? 'Hill' : 'Reed'} routing:{' '}
          {observation?.ownEntities.filter(
            (entity) =>
              entity.moraleState?.status === 'routing' && !entity.condition?.incapacitated,
          ).length ?? 0}
        </p>
      )}
      {ownCriticalCasualtyLabel ? (
        <p>{ownCriticalCasualtyLabel}</p>
      ) : (
        <p>
          {observation?.factionId === 'hill' ? 'Hill' : 'Reed'} incapacitated:{' '}
          {observation?.ownEntities.filter((entity) => entity.condition?.incapacitated).length ?? 0}
        </p>
      )}
      <p>
        {observation?.factionId === 'hill' ? 'Reed' : 'Hill'} incapacitated (observed):{' '}
        {observation?.enemyContacts.filter(
          (contact) => contact.meleeState?.phase === 'incapacitated',
        ).length ?? 0}
      </p>
      {observation?.ownEntities
        .filter((entity) => entity.condition?.incapacitated)
        .map((entity) => (
          <p key={entity.entityId}>
            {entity.entityId} ·{' '}
            {observation.ownFatalities &&
              (observation.ownFatalities.some(({ entityId }) => entityId === entity.entityId)
                ? 'Fatal · '
                : 'Incapacitated · ')}
            {entity.condition?.wounds.length ?? 0} wounds ·{' '}
            {displayPercent(entity.condition?.bloodLossFraction ?? 0)} blood loss
          </p>
        ))}
      {observation?.meleeEvents?.length ? (
        <ol className="command-preview__lifecycles" aria-label="Recent melee impacts">
          {[...observation.meleeEvents]
            .reverse()
            .slice(0, 4)
            .map((event) => (
              <li key={`${event.tick}:${event.attackerId}`} data-melee-result={event.result}>
                <div>
                  <strong>{displayWoundPart(event.result)}</strong>
                  <span>Tick {event.tick}</span>
                </div>
                <p>
                  {event.attackerId} → {event.targetId}
                  {event.region ? ` · ${displayWoundPart(event.region)}` : ''}
                </p>
              </li>
            ))}
        </ol>
      ) : (
        <p>{supportsRanged ? 'No observed melee impacts yet.' : 'No observed impacts yet.'}</p>
      )}
    </section>
  );
}
