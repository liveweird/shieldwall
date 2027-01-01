import type { LivingEntity, OwnBloodMark, Tick } from '../../contracts/src/index.js';
import { woundBleedingRate } from './combatDamage.js';

const SAMPLE_INTERVAL_TICKS = 6;
const STATIONARY_REFRESH_TICKS = 60;
export const MARK_LIFETIME_TICKS = 360;
export const MAX_MARKS_PER_FACTION = 256;
const MIN_TRAIL_SPACING_METERS = 0.2;
const MAX_VISIBLE_RATE = woundBleedingRate({ kind: 'cut', severity: 1 });

interface TrailMark {
  readonly entityId: string;
  readonly mark: OwnBloodMark;
}

interface FactionHistory {
  readonly marks: Set<TrailMark>;
  readonly latestByEntity: Map<string, TrailMark>;
}

/** Fixed-tick history derived from the same opening wounds used by combat damage. */
export class WoundTrails {
  private readonly entities: LivingEntity[];
  private readonly histories = new Map<string, FactionHistory>();

  constructor(
    entities: readonly LivingEntity[],
    private readonly onMarkableSurface: (entity: LivingEntity) => boolean,
  ) {
    this.entities = [...entities].sort((a, b) =>
      a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0,
    );
  }

  capture(tick: Tick): void {
    if (tick === 0 || tick % SAMPLE_INTERVAL_TICKS !== 0) return;
    for (const history of this.histories.values()) {
      for (const record of history.marks) {
        if (tick - record.mark.tick < MARK_LIFETIME_TICKS) break;
        this.remove(history, record);
      }
    }

    for (const entity of this.entities) {
      const { condition, entityId, factionId, positionMeters } = entity;
      if (!condition?.wounds.length || condition.incapacitated) continue;
      let rate = 0;
      for (const wound of condition.wounds) rate += woundBleedingRate(wound);
      if (rate === 0 || !this.onMarkableSurface(entity)) continue;

      let history = this.histories.get(factionId);
      if (!history) {
        history = { marks: new Set(), latestByEntity: new Map() };
        this.histories.set(factionId, history);
      }
      const latest = history.latestByEntity.get(entityId);
      if (latest) {
        const from = latest.mark.positionMeters;
        const moved = Math.hypot(
          positionMeters.x - from.x,
          positionMeters.y - from.y,
          positionMeters.z - from.z,
        );
        if (moved < MIN_TRAIL_SPACING_METERS) {
          if (tick - latest.mark.tick < STATIONARY_REFRESH_TICKS) continue;
          this.remove(history, latest);
        }
      }
      const record = {
        entityId,
        mark: {
          tick,
          positionMeters: { ...positionMeters },
          intensity: Math.min(1, rate / MAX_VISIBLE_RATE),
        },
      };
      history.marks.add(record);
      history.latestByEntity.set(entityId, record);
    }

    for (const history of this.histories.values()) {
      for (const record of history.marks) {
        if (history.marks.size <= MAX_MARKS_PER_FACTION) break;
        this.remove(history, record);
      }
    }
  }

  /** The session detaches these records when publishing its observation. */
  marksFor(factionId: string): OwnBloodMark[] {
    const history = this.histories.get(factionId);
    return history ? [...history.marks].map(({ mark }) => mark) : [];
  }

  private remove(history: FactionHistory, record: TrailMark): void {
    history.marks.delete(record);
    if (history.latestByEntity.get(record.entityId) === record)
      history.latestByEntity.delete(record.entityId);
  }
}
