import type {
  FactionObservation,
  GroundPointMeters,
  PositionMeters,
} from '../../../packages/contracts/src/index.js';

export type FoleySound = 'shield' | 'impact' | 'release';

export interface FoleyListener {
  position: PositionMeters;
  right: GroundPointMeters;
}

export interface FoleyCue {
  key: string;
  tick: number;
  sound: FoleySound;
  position: PositionMeters;
}

const MAX_CUE_AGE_TICKS = 8;
const MAX_FRONTIER_EVENTS = 64 + 128;
const HALF_GAIN_DISTANCE_METERS = 64;

function observedCues(observation: FactionObservation, earliestTick: number): FoleyCue[] {
  const cues: FoleyCue[] = [];
  const recent = (tick: number) => tick >= earliestTick && tick <= observation.tick;
  for (const event of observation.meleeEvents ?? []) {
    const position = event.contactPositionMeters;
    if (!position || event.result === 'miss' || !recent(event.tick)) continue;
    const { tick, attackerId, targetId, result, region } = event;
    cues.push({
      key: JSON.stringify([
        'melee',
        tick,
        attackerId,
        targetId,
        result,
        region,
        position.x,
        position.y,
        position.z,
      ]),
      tick,
      sound: result === 'shield-block' ? 'shield' : 'impact',
      position,
    });
  }
  for (const event of observation.rangedEvents ?? []) {
    if (!recent(event.tick)) continue;
    if (
      event.kind === 'impact' &&
      (event.result === 'expired' || event.result === 'out-of-bounds')
    ) {
      continue;
    }
    const sound =
      event.kind === 'release' ? 'release' : event.result === 'shield-block' ? 'shield' : 'impact';
    cues.push({
      key: `ranged:${event.eventId}`,
      tick: event.tick,
      sound,
      position: event.positionMeters,
    });
  }
  return cues;
}

export class FoleyHistory {
  private battleId: string | undefined;
  private factionId: string | undefined;
  private tick = -1;
  private readonly frontier = new Set<string>();

  update(observation: FactionObservation | null): { reset: boolean; cues: FoleyCue[] } {
    const reset =
      observation?.battleId !== this.battleId ||
      observation?.factionId !== this.factionId ||
      (observation?.tick ?? -1) < this.tick;
    const previousTick = this.tick;
    this.battleId = observation?.battleId;
    this.factionId = observation?.factionId;
    this.tick = observation?.tick ?? -1;
    if (reset) this.frontier.clear();
    if (!observation) return { reset, cues: [] };

    const known = new Set(this.frontier);
    if (this.tick > previousTick) this.frontier.clear();
    const earliestTick = reset ? this.tick : Math.max(previousTick, this.tick - MAX_CUE_AGE_TICKS);
    const fresh: FoleyCue[] = [];
    for (const cue of observedCues(observation, earliestTick)) {
      if (cue.tick === this.tick && this.frontier.size < MAX_FRONTIER_EVENTS)
        this.frontier.add(cue.key);
      if (!reset && !known.has(cue.key)) fresh.push(cue);
      known.add(cue.key);
    }
    return { reset, cues: fresh };
  }
}

export function spatialCue(
  position: PositionMeters,
  listener: FoleyListener,
): { gain: number; pan: number } {
  const dx = position.x - listener.position.x;
  const dy = position.y - listener.position.y;
  const dz = position.z - listener.position.z;
  const distance = Math.hypot(dx, dy, dz);
  const lateral = dx * listener.right.x + dz * listener.right.z;
  return {
    gain: 0.11 / (1 + (distance / HALF_GAIN_DISTANCE_METERS) ** 1.65),
    pan: Math.max(-0.9, Math.min(0.9, lateral / Math.max(distance, 8))),
  };
}
