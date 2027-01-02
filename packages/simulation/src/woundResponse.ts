import type { OwnWoundResponse, Tick } from '../../contracts/src/index.js';

export const WOUND_RESPONSE_DURATION_TICKS = 30;
const PREPARATION_BAND_TICKS = 10;

/** Provisional game rule for a newly committed melee attack. */
export function woundResponsePreparationTicks(
  response: OwnWoundResponse | undefined,
  tick: Tick,
): number {
  if (!response || tick < response.startedTick || tick >= response.expiresTick) return 0;
  return Math.max(0, 3 - Math.floor((tick - response.startedTick) / PREPARATION_BAND_TICKS));
}
