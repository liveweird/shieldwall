import { TICK_HZ, type BattleRate } from '../../contracts/src/index.js';

const MICROSECONDS_PER_SECOND = 1_000_000;
const MAX_STEPS_PER_PULSE = 8;
const SUSPENSION_GAP_MICROSECONDS = 250_000;

export interface ClockPulse {
  readonly steps: number;
  readonly elapsedWallMicroseconds: number;
  readonly overloaded: boolean;
  readonly discontinuity: boolean;
}

function timestampMicroseconds(nowMs: number): number {
  const timestamp = Math.round(nowMs * 1_000);
  if (!Number.isSafeInteger(timestamp) || nowMs < 0 || !Number.isFinite(nowMs)) {
    throw new RangeError('Expected a finite nonnegative monotonic timestamp in milliseconds.');
  }
  return timestamp;
}

/**
 * Converts monotonic wall time to fixed simulation ticks.
 * The integer credit is measured in millionths of a tick, so elapsed time is
 * additive across render/poll intervals without rounding each interval.
 */
export class FixedTickScheduler {
  private lastTimestamp: number;
  private credit = 0;
  private suspended = false;
  private rate: BattleRate;

  constructor(nowMs: number, rate: BattleRate = 1) {
    this.lastTimestamp = timestampMicroseconds(nowMs);
    this.rate = rate;
  }

  get requestedRate(): BattleRate {
    return this.rate;
  }

  get isSuspended(): boolean {
    return this.suspended;
  }

  setRate(rate: BattleRate, nowMs: number): void {
    const now = this.validateTimestamp(nowMs);
    if (rate === this.rate) return;
    // The control boundary reanchors wall time. Neither time spent paused nor
    // an unprocessed interval at the old rate is charged at the new speed.
    this.lastTimestamp = now;
    this.rate = rate;
    this.credit = 0;
  }

  setSuspended(suspended: boolean, nowMs: number): void {
    const now = this.validateTimestamp(nowMs);
    if (suspended === this.suspended) return;
    this.suspended = suspended;
    this.lastTimestamp = now;
    this.credit = 0;
  }

  pulse(nowMs: number): ClockPulse {
    const now = this.validateTimestamp(nowMs);
    const elapsedWallMicroseconds = now - this.lastTimestamp;
    this.lastTimestamp = now;
    const discontinuity = elapsedWallMicroseconds > SUSPENSION_GAP_MICROSECONDS;
    if (discontinuity) this.credit = 0;
    if (discontinuity || this.suspended || this.rate === 0) {
      return { steps: 0, elapsedWallMicroseconds, overloaded: false, discontinuity };
    }

    this.credit += elapsedWallMicroseconds * TICK_HZ * this.rate;
    const due = Math.floor(this.credit / MICROSECONDS_PER_SECOND);
    // Drop excess wall-time debt while preserving fractional credit. The
    // simulation executes consecutive ticks and never advances over a gap.
    this.credit %= MICROSECONDS_PER_SECOND;
    return {
      steps: Math.min(due, MAX_STEPS_PER_PULSE),
      elapsedWallMicroseconds,
      overloaded: due > MAX_STEPS_PER_PULSE,
      discontinuity: false,
    };
  }

  private validateTimestamp(nowMs: number): number {
    const now = timestampMicroseconds(nowMs);
    if (now < this.lastTimestamp)
      throw new RangeError('Monotonic timestamps must not move backwards.');
    return now;
  }
}
