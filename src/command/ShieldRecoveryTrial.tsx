import type {
  CommandOrder,
  FactionObservation,
  ObservedGroup,
} from '../../packages/contracts/src/index.js';
import { getShieldProfile } from '../../packages/simulation/src/equipment.js';
import { canFollowOrders } from '../../packages/simulation/src/morale.js';
import { supportsShieldPickup } from '../../packages/simulation/src/rulesets.js';
import { shieldPickupLoadout } from '../../packages/simulation/src/shieldPossession.js';
import {
  SHIELD_PICKUP_LAYOUTS,
  SHIELD_PICKUP_RESERVE_ID,
  type ShieldPickupLayout,
} from '../../packages/simulation/src/shieldPickupScenario.js';
import type { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  observedWeaponPickupIsBlocked,
  weaponPickupPositionUnavailable,
} from '../../packages/simulation/src/weaponPossession.js';
import type { BattlefieldCommandAction } from './BattlefieldCommandBar.js';

type ShieldPickupCommand = Extract<CommandOrder, { kind: 'pick-up-shield' }>;
export interface ShieldChoice {
  selection: string;
  shieldId: string;
}

const shieldPickupLabels = {
  friendly: 'Clear reach',
  blocked: 'Obstructed reach',
  'weak-grip': 'Wounded shield arm',
};

export function shieldPickupAction(
  observation: FactionObservation,
  group: ObservedGroup,
  selectedEntityId: string | null,
  pendingRegroup: string | undefined,
  pendingPickup: boolean,
  choice: ShieldChoice | null,
  terrain: TerrainModel | null,
) {
  if (!supportsShieldPickup(observation.rulesetId)) return undefined;
  const warrior = observation.ownEntities.find(
    ({ entityId }) => entityId === selectedEntityId && group.memberIds.includes(entityId),
  );
  const selection = JSON.stringify([
    observation.battleId,
    group.groupId,
    group.revision,
    warrior?.entityId,
  ]);
  const action: BattlefieldCommandAction = {
    slot: 'shield',
    icon: 'pick-up-shield',
    label: 'Pick up shield',
  };
  let unavailable: string | undefined;
  if (pendingRegroup) {
    unavailable = pendingRegroup;
  } else if (!warrior?.equipment) {
    unavailable = 'Inspect one warrior to pick up a shield.';
  } else if (!canFollowOrders(warrior)) {
    unavailable = 'The selected warrior is unable to follow orders.';
  } else if (!warrior.equipment.shieldMissing) {
    unavailable = 'The selected warrior already carries a shield.';
  } else if (observation.shieldPickups?.some(({ entityId }) => entityId === warrior.entityId)) {
    unavailable = 'The selected warrior is picking up a shield.';
  } else if (pendingPickup) {
    unavailable = 'A shield pickup is pending.';
  } else if (warrior.weaponState && warrior.weaponState.mode !== 'melee') {
    unavailable = 'Switch to melee before picking up a shield.';
  } else if (warrior.meleeState && warrior.meleeState.phase !== 'ready') {
    unavailable = 'Wait for the selected warrior to finish their attack or recovery.';
  }
  if (!warrior || unavailable) {
    return { action: { ...action, unavailable }, selection, order: undefined, targetId: undefined };
  }

  const candidates = (observation.groundShields ?? []).map((shield) => {
    const position = weaponPickupPositionUnavailable(warrior, shield);
    const reason =
      position === 'height'
        ? 'The shield is at a different height.'
        : position === 'distance'
          ? 'Move the warrior within reach of the shield.'
          : !shieldPickupLoadout(warrior, shield)
            ? 'The selected warrior cannot grip this shield.'
            : observedWeaponPickupIsBlocked(observation, warrior, shield, terrain ?? undefined)
              ? 'The path to the shield is blocked.'
              : undefined;
    return { shieldId: shield.shieldId, reason };
  });
  const chosenId = choice?.selection === selection ? choice.shieldId : undefined;
  const eligible = candidates.filter(({ reason }) => reason === undefined);
  const candidate = chosenId
    ? candidates.find(({ shieldId }) => shieldId === chosenId)
    : eligible.length === 1
      ? eligible[0]
      : candidates.length === 1
        ? candidates[0]
        : undefined;
  const targetId = candidate?.shieldId;
  const order: ShieldPickupCommand | undefined = targetId
    ? { kind: 'pick-up-shield', entityId: warrior.entityId, shieldId: targetId }
    : undefined;
  return {
    action: {
      ...action,
      unavailable: candidate
        ? candidate.reason
        : chosenId
          ? 'The selected shield is no longer visible.'
          : candidates.length
            ? 'Select a visible shield to pick up.'
            : 'No visible shield to pick up.',
    },
    order,
    targetId,
    selection,
  };
}

export function ShieldRecoveryTrial({
  observation,
  layout,
  onLayoutChange,
  action,
  choice,
  onChoiceChange,
}: {
  observation: FactionObservation | null;
  layout: ShieldPickupLayout;
  onLayoutChange: (layout: ShieldPickupLayout) => void;
  action: ReturnType<typeof shieldPickupAction>;
  choice: ShieldChoice | null;
  onChoiceChange: (choice: ShieldChoice | null) => void;
}) {
  const shields = observation?.groundShields ?? [];
  const showChoices =
    action && shields.length > 0 && (shields.length > 1 || choice?.selection === action.selection);
  const reserve = observation?.ownEntities.find(
    ({ entityId }) => entityId === SHIELD_PICKUP_RESERVE_ID,
  );
  const carried = reserve?.equipment;

  return (
    <section
      className="command-preview__weather-bar command-preview__structure-bar"
      aria-label="Shield recovery trial"
    >
      <label>
        Recovery conditions
        <select
          value={layout}
          onChange={(event) => onLayoutChange(event.target.value as ShieldPickupLayout)}
        >
          {SHIELD_PICKUP_LAYOUTS.map((option) => (
            <option key={option} value={option}>
              {shieldPickupLabels[option]}
            </option>
          ))}
        </select>
      </label>
      <span>
        Play to the first pause, inspect the Reed reserve behind the defender, and use Pick up
        shield. Resume to check the pickup in progress and its outcome.
      </span>
      {carried && (
        <dl>
          <div>
            <dt>Reserve shield</dt>
            <dd>
              {carried.shieldMissing ? 'None' : getShieldProfile(carried.shieldProfileId)?.label}
            </dd>
          </div>
        </dl>
      )}
      {showChoices && (
        <label>
          Shield to pick up
          <select
            value={action.targetId ?? ''}
            onChange={(event) =>
              onChoiceChange(
                event.target.value
                  ? { selection: action.selection, shieldId: event.target.value }
                  : null,
              )
            }
          >
            <option value="">Select a visible shield</option>
            {shields.map(({ shieldId, shieldProfileId, positionMeters: { x, z } }) => (
              <option key={shieldId} value={shieldId}>
                {getShieldProfile(shieldProfileId)?.label ?? shieldProfileId} ·{' '}
                {`X ${x.toFixed(2)}, Z ${z.toFixed(2)} m`}
              </option>
            ))}
          </select>
        </label>
      )}
      {shields.length > 0 && (
        <ul aria-label="Visible shields on the ground">
          {shields.map(({ shieldId, shieldProfileId, droppedTick }) => (
            <li key={shieldId} data-ground-shield-id={shieldId}>
              {getShieldProfile(shieldProfileId)?.label ?? shieldProfileId} · Dropped at tick{' '}
              {droppedTick}
            </li>
          ))}
        </ul>
      )}
      {observation?.shieldPickups?.map(({ entityId, finishTick }) => (
        <p key={entityId} role="status">
          {entityId} picking up a shield · Finishes at tick {finishTick}
        </p>
      ))}
    </section>
  );
}
