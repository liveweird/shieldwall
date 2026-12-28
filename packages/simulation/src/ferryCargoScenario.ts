import type { Scenario } from '../../contracts/src/index.js';
import {
  createFerryScenario,
  FERRY_LANDING_GUARD_ID,
  FERRY_NORTH_LANDING_ID,
  FERRY_SOUTH_LANDING_ID,
  type FerryLayout,
} from './ferryScenario.js';
import { FERRY_CARGO_RULESET_ID } from './rulesets.js';

export const FERRY_CARGO_ID = 'reed-supply-crate';

/** A two-person crew takes a supply crate across the same passenger ferry corridor. */
export function createFerryCargoScenario(layout: FerryLayout = 'clear'): Scenario {
  const source = createFerryScenario();
  const [left, , right, observer] = source.entities;
  const [crew, lookout] = source.groups;
  const northSlot = { x: 2.5, y: 0.25, z: -8 };
  const guard = {
    ...structuredClone(left),
    entityId: 'reed-cargo-guard-1',
    positionMeters: northSlot,
    facingRadians: 0,
  };
  return {
    ...source,
    rulesetId: FERRY_CARGO_RULESET_ID,
    scenarioId: layout === 'occupied' ? 'ferry-cargo-occupied' : 'ferry-cargo-shuttle',
    seed: 92_002,
    entities: [left, right, ...(layout === 'occupied' ? [guard] : []), observer],
    groups: [
      { ...crew, memberIds: [left.entityId, right.entityId] },
      ...(layout === 'occupied'
        ? [{ factionId: 'reed', groupId: FERRY_LANDING_GUARD_ID, memberIds: [guard.entityId] }]
        : []),
      lookout,
    ],
    ferryCargo: {
      cargoId: FERRY_CARGO_ID,
      factionId: 'reed',
      massKilograms: 96,
      initialLandingId: FERRY_SOUTH_LANDING_ID,
      shoreSlots: [
        { landingId: FERRY_SOUTH_LANDING_ID, positionMeters: { ...northSlot, z: 8 } },
        { landingId: FERRY_NORTH_LANDING_ID, positionMeters: { ...northSlot } },
      ],
    },
  };
}
