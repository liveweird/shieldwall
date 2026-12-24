import { describe, expect, it } from 'vitest';
import type {
  LivingEntity,
  MoraleStatus,
  SkirmishSpec,
} from '../../packages/contracts/src/index.js';
import { SkirmishOutcome } from '../../packages/simulation/src/battleOutcome.js';

const spec: SkirmishSpec = {
  aiFactionIds: [],
  timeLimitTicks: 30,
  breakGraceTicks: 3,
  breakSteadyFraction: 0,
};
function warrior(factionId: string, status: MoraleStatus): LivingEntity {
  return {
    entityId: `${factionId}-warrior`,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    moraleState: { status, changedTick: 0, leaderInfluence: 0, support: 0 },
    condition: { stamina: 1, wounds: [], morale: 0.8, bloodLossFraction: 0, incapacitated: false },
  };
}

describe('S15 skirmish objectives', () => {
  it('requires sustained breakage, resets grace on recovery, and latches the winner', () => {
    const red = warrior('red', 'routing');
    const blue = warrior('blue', 'steady');
    const tracker = new SkirmishOutcome(['blue', 'red'], spec, [red, blue]);
    expect(tracker.advance(1, [red, blue]).status).toBe('ongoing');
    expect(tracker.advance(2, [red, blue]).status).toBe('ongoing');
    red.moraleState!.status = 'steady';
    expect(tracker.advance(3, [red, blue]).status).toBe('ongoing');
    red.moraleState!.status = 'shaken';
    tracker.advance(4, [red, blue]);
    tracker.advance(5, [red, blue]);
    const outcome = tracker.advance(6, [red, blue]);
    expect(outcome).toEqual({
      status: 'victory',
      timeLimitTick: 30,
      resolvedTick: 6,
      winnerFactionId: 'blue',
      reason: 'opponent-broken',
    });
    blue.condition!.incapacitated = true;
    expect(tracker.advance(20, [blue, red])).toEqual(outcome);
  });

  it('resolves immediate incapacity ahead of morale grace or time limits', () => {
    const red = warrior('red', 'routing');
    const blue = warrior('blue', 'routing');
    red.condition!.incapacitated = true;
    expect(
      new SkirmishOutcome(['blue', 'red'], spec, [red, blue]).advance(1, [red, blue]),
    ).toMatchObject({
      status: 'victory',
      resolvedTick: 1,
      winnerFactionId: 'blue',
      reason: 'opponent-incapacitated',
    });
    blue.condition!.incapacitated = true;
    expect(
      new SkirmishOutcome(['blue', 'red'], spec, [red, blue]).advance(1, [red, blue]),
    ).toMatchObject({ status: 'draw', reason: 'mutual-incapacity' });
  });

  it('waits during staggered mutual collapse and recognizes a recovered opponent', () => {
    const red = warrior('red', 'routing');
    const blue = warrior('blue', 'steady');
    const tracker = new SkirmishOutcome(['blue', 'red'], spec, [red, blue]);
    tracker.advance(1, [red, blue]);
    blue.moraleState!.status = 'routing';
    tracker.advance(2, [red, blue]);
    expect(tracker.advance(3, [red, blue]).status).toBe('ongoing');
    blue.moraleState!.status = 'steady';
    expect(tracker.advance(4, [red, blue])).toMatchObject({
      status: 'victory',
      winnerFactionId: 'blue',
      reason: 'opponent-broken',
    });
  });

  it('uses the authored fraction of the starting conscious force to recognize a sustained break', () => {
    const red = Array.from({ length: 4 }, (_, index) => ({
      ...warrior('red', index === 0 ? 'steady' : 'routing'),
      entityId: `red-${index}`,
    }));
    const blue = warrior('blue', 'steady');
    const entities = [...red, blue];
    const tracker = new SkirmishOutcome(
      ['blue', 'red'],
      { ...spec, breakSteadyFraction: 0.25 },
      entities,
    );
    tracker.advance(1, entities);
    tracker.advance(2, entities);
    expect(tracker.advance(3, entities)).toMatchObject({
      status: 'victory',
      winnerFactionId: 'blue',
      reason: 'opponent-broken',
    });
  });

  it('treats mutual collapse and time-limited stalemate as draws', () => {
    const red = warrior('red', 'routing');
    const blue = warrior('blue', 'recovering');
    const tracker = new SkirmishOutcome(['blue', 'red'], spec, [red, blue]);
    tracker.advance(1, [red, blue]);
    tracker.advance(2, [red, blue]);
    expect(tracker.advance(3, [red, blue])).toMatchObject({
      status: 'draw',
      resolvedTick: 3,
      reason: 'mutual-break',
    });
    red.moraleState!.status = 'steady';
    blue.moraleState!.status = 'steady';
    const timeout = new SkirmishOutcome(['blue', 'red'], spec, [red, blue]);
    for (let tick = 1; tick < 30; tick++)
      expect(timeout.advance(tick, [red, blue]).status).toBe('ongoing');
    expect(timeout.advance(30, [red, blue])).toMatchObject({
      status: 'draw',
      resolvedTick: 30,
      reason: 'time-limit',
    });
  });
});
