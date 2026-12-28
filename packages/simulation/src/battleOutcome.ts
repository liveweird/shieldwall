import type { BattleOutcome, LivingEntity, SkirmishSpec } from '../../contracts/src/index.js';
import { canEngage } from './morale.js';

/** Sustained morale break and immediate incapacity resolve a skirmish. */
export class SkirmishOutcome {
  private readonly brokenSince = new Map<string, number>();
  private readonly breakThresholds = new Map<string, number>();
  private outcome: BattleOutcome;

  constructor(
    private readonly factions: readonly string[],
    private readonly spec: SkirmishSpec,
    initialEntities: readonly LivingEntity[],
    private readonly countsAsSteadyCombatant: (entity: LivingEntity) => boolean = () => true,
  ) {
    this.outcome = { status: 'ongoing', timeLimitTick: spec.timeLimitTicks };
    for (const faction of factions) {
      const startingCombatants = initialEntities.filter(
        (entity) =>
          entity.factionId === faction &&
          entity.capabilities.includes('group-movement') &&
          !entity.condition?.incapacitated,
      ).length;
      this.breakThresholds.set(faction, Math.floor(startingCombatants * spec.breakSteadyFraction));
    }
  }

  current(): BattleOutcome {
    return this.outcome;
  }

  advance(tick: number, entities: readonly LivingEntity[]): BattleOutcome {
    if (this.outcome.status !== 'ongoing') return this.outcome;
    const combatants = entities.filter((entity) => entity.capabilities.includes('group-movement'));
    const conscious = new Set(
      combatants
        .filter((entity) => !entity.condition?.incapacitated)
        .map((entity) => entity.factionId),
    );
    const timeLimitTick = this.spec.timeLimitTicks;
    if (conscious.size === 0) {
      this.outcome = {
        status: 'draw',
        timeLimitTick,
        resolvedTick: tick,
        reason: 'mutual-incapacity',
      };
      return this.outcome;
    }
    if (conscious.size === 1) {
      this.outcome = {
        status: 'victory',
        timeLimitTick,
        resolvedTick: tick,
        winnerFactionId: [...conscious][0],
        reason: 'opponent-incapacitated',
      };
      return this.outcome;
    }
    const steady = combatants.filter(
      (entity) => canEngage(entity) && this.countsAsSteadyCombatant(entity),
    );
    const available = new Set(
      this.factions.filter(
        (faction) =>
          steady.filter((entity) => entity.factionId === faction).length >
          this.breakThresholds.get(faction)!,
      ),
    );
    const defeated: string[] = [];
    for (const faction of this.factions) {
      if (available.has(faction)) {
        this.brokenSince.delete(faction);
        continue;
      }
      if (!this.brokenSince.has(faction)) this.brokenSince.set(faction, tick);
      if (tick - this.brokenSince.get(faction)! + 1 >= this.spec.breakGraceTicks)
        defeated.push(faction);
    }
    if (defeated.length === this.factions.length) {
      this.outcome = { status: 'draw', timeLimitTick, resolvedTick: tick, reason: 'mutual-break' };
    } else if (defeated.length === 1 && available.size === 1) {
      const winnerFactionId = this.factions.find((faction) => available.has(faction))!;
      this.outcome = {
        status: 'victory',
        timeLimitTick,
        resolvedTick: tick,
        winnerFactionId,
        reason: 'opponent-broken',
      };
    } else if (tick >= timeLimitTick) {
      this.outcome = { status: 'draw', timeLimitTick, resolvedTick: tick, reason: 'time-limit' };
    }
    return this.outcome;
  }
}
