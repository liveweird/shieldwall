import { describe, expect, it } from 'vitest';
import type {
  FactionObservation,
  MeleeEvent,
  RangedEvent,
} from '../../packages/contracts/src/index.js';
import { FoleyHistory, spatialCue } from '../../src/battlefield/foley/cues.js';

const point = { x: 8, y: 1, z: 2 };

function observation(tick: number, patch: Partial<FactionObservation> = {}): FactionObservation {
  return {
    schemaVersion: 1,
    scenarioId: 'foley-drill',
    battleId: 'first-battle',
    factionId: 'reed',
    tick,
    tickHz: 30,
    ownEntities: [],
    ownGroups: [],
    enemyContacts: [],
    ...patch,
  };
}

function strike(tick: number, patch: Partial<MeleeEvent> = {}): MeleeEvent {
  return {
    tick,
    attackerId: 'reed-spearman',
    targetId: 'hill-spearman',
    result: 'shield-block',
    contactPositionMeters: point,
    ...patch,
  };
}

function release(tick: number, eventId = 'anonymous-release'): RangedEvent {
  return { kind: 'release', eventId, projectileId: 'arrow', tick, positionMeters: point };
}

describe('spatial foley observation boundary', () => {
  it('uses published positions and sounds only physical contacts or releases', () => {
    const history = new FoleyHistory();
    history.update(observation(0));
    const result = history.update(
      observation(1, {
        enemyContacts: [
          { entityId: 'hidden', observedTick: 0, visibility: 'last-seen', positionMeters: point },
        ],
        meleeEvents: [
          strike(1),
          strike(1, { result: 'hit' }),
          strike(1, { result: 'miss' }),
          strike(1, { contactPositionMeters: undefined }),
        ],
        rangedEvents: [
          release(1),
          {
            kind: 'impact',
            eventId: 'anonymous-impact',
            projectileId: 'arrow',
            tick: 1,
            positionMeters: point,
            result: 'terrain-hit',
          },
          {
            kind: 'impact',
            eventId: 'expiry',
            projectileId: 'old-arrow',
            tick: 1,
            positionMeters: point,
            result: 'expired',
          },
        ],
      }),
    );

    expect(result.cues.map(({ sound, position }) => ({ sound, position }))).toEqual([
      { sound: 'shield', position: point },
      { sound: 'impact', position: point },
      { sound: 'release', position: point },
      { sound: 'impact', position: point },
    ]);
  });

  it('keeps new same-tick cues and ignores repeated, stale and pre-restart history', () => {
    const history = new FoleyHistory();
    const baseline = observation(10, { meleeEvents: [strike(9), strike(10)] });
    expect(history.update(baseline)).toEqual({ reset: true, cues: [] });

    const next = observation(10, {
      meleeEvents: [strike(10), strike(9)],
      rangedEvents: [release(10), release(10)],
    });
    expect(history.update(structuredClone(next)).cues.map(({ sound }) => sound)).toEqual([
      'release',
    ]);
    expect(history.update(next).cues).toEqual([]);

    const afterGap = observation(24, {
      meleeEvents: [strike(10), strike(15), strike(16), strike(25)],
    });
    expect(history.update(afterGap).cues.map(({ tick }) => tick)).toEqual([16]);

    const restarted = observation(0, { battleId: 'second-battle', rangedEvents: [release(0)] });
    expect(history.update(restarted)).toEqual({ reset: true, cues: [] });
    expect(
      history.update({ ...restarted, tick: 1, rangedEvents: [release(1, 'next-release')] }).cues,
    ).toHaveLength(1);
    expect(history.update({ ...restarted, factionId: 'hill' })).toEqual({ reset: true, cues: [] });
    expect(
      history.update(observation(1, { battleId: 'second-battle', factionId: 'hill' })),
    ).toEqual({
      reset: false,
      cues: [],
    });
    expect(history.update({ ...restarted, factionId: 'hill' })).toEqual({ reset: true, cues: [] });
  });

  it('attenuates with distance and reverses the stereo pan when the listener turns', () => {
    const listener = { position: { x: 0, y: 1, z: 0 }, right: { x: 1, z: 0 } };
    const near = spatialCue(point, listener);
    const far = spatialCue({ x: 80, y: 1, z: 20 }, listener);
    const turned = spatialCue(point, { ...listener, right: { x: -1, z: 0 } });
    expect(near.gain).toBeGreaterThan(far.gain);
    expect(near.pan).toBeGreaterThan(0);
    expect(near.pan).toBeLessThanOrEqual(0.9);
    expect(turned.pan).toBe(-near.pan);
    expect(turned.gain).toBe(near.gain);
  });

  it('keeps combat audible from an overview while preserving the near-field gain limit', () => {
    const listener = { position: { x: 0, y: 1, z: 0 }, right: { x: 1, z: 0 } };
    const atDistance = (distance: number) => spatialCue({ x: 0, y: 1, z: distance }, listener).gain;

    expect(atDistance(0)).toBeCloseTo(0.11);
    expect(atDistance(64)).toBeCloseTo(0.055);
    expect(atDistance(100)).toBeGreaterThan(0.03);
    expect(atDistance(200)).toBeLessThan(atDistance(100));
  });
});
