import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  ClockStatus,
  FactionObservation,
  RangedEvent,
} from '../../packages/contracts/src/index.js';
import { BattlefieldFoley } from '../../src/battlefield/foley/index.js';
import { synthesizeFoleyPcm } from '../../src/battlefield/foley/synth.js';

class FakeAudioParam {
  value = 0;
  readonly ramps: Array<{ value: number; time: number }> = [];

  setValueAtTime(value: number) {
    this.value = value;
  }

  linearRampToValueAtTime(value: number, time: number) {
    this.value = value;
    this.ramps.push({ value, time });
  }

  cancelScheduledValues() {}
}

class FakeNode {
  readonly connections: unknown[] = [];
  disconnected = false;

  connect(node: unknown) {
    this.connections.push(node);
    return node;
  }

  disconnect() {
    this.disconnected = true;
  }
}

class FakeGainNode extends FakeNode {
  readonly gain = new FakeAudioParam();
}

class FakeStereoPannerNode extends FakeNode {
  readonly pan = new FakeAudioParam();
}

class FakeBuffer {
  readonly samples: Float32Array;

  constructor(
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.samples = new Float32Array(length);
  }

  copyToChannel(samples: Float32Array) {
    this.samples.set(samples);
  }

  getChannelData() {
    return this.samples;
  }
}

class FakeBufferSource extends FakeNode {
  static startFailures = 0;

  buffer: FakeBuffer | null = null;
  onended: (() => void) | null = null;
  starts = 0;
  stops = 0;

  start() {
    if (FakeBufferSource.startFailures > 0) {
      FakeBufferSource.startFailures -= 1;
      throw new Error('simulated start failure');
    }
    this.starts += 1;
  }

  stop() {
    this.stops += 1;
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  static resumePromise: Promise<void> = Promise.resolve();
  static createGainFailures = 0;

  readonly destination = new FakeNode();
  readonly sampleRate = 48_000;
  readonly gains: FakeGainNode[] = [];
  readonly panners: FakeStereoPannerNode[] = [];
  readonly sources: FakeBufferSource[] = [];
  currentTime = 1;
  state: AudioContextState = 'suspended';
  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createGain() {
    if (FakeAudioContext.createGainFailures > 0) {
      FakeAudioContext.createGainFailures -= 1;
      throw new Error('simulated graph failure');
    }
    const node = new FakeGainNode();
    this.gains.push(node);
    return node;
  }

  createStereoPanner() {
    const node = new FakeStereoPannerNode();
    this.panners.push(node);
    return node;
  }

  createBuffer(_channels: number, length: number, sampleRate: number) {
    return new FakeBuffer(length, sampleRate);
  }

  createBufferSource() {
    const node = new FakeBufferSource();
    this.sources.push(node);
    return node;
  }

  resume() {
    this.resumeCalls += 1;
    return FakeAudioContext.resumePromise.then(() => {
      if (this.state !== 'closed') this.state = 'running';
    });
  }

  suspend() {
    this.suspendCalls += 1;
    if (this.state !== 'closed') this.state = 'suspended';
    return Promise.resolve();
  }

  close() {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
}

const listener = {
  position: { x: 0, y: 0, z: 0 },
  right: { x: 1, z: 0 },
};

function observation(tick: number, rangedEvents: RangedEvent[] = []): FactionObservation {
  return {
    schemaVersion: 1,
    scenarioId: 'foley-test',
    factionId: 'blue',
    tick,
    tickHz: 30,
    ownEntities: [],
    ownGroups: [],
    enemyContacts: [],
    battleId: 'battle-foley',
    rangedEvents,
  };
}

function clock(requestedRate: ClockStatus['requestedRate'] = 1): ClockStatus {
  return {
    requestedRate,
    suspended: false,
    steps: 0,
    elapsedWallMicroseconds: 0,
    overloaded: false,
    discontinuity: false,
  };
}

function event(eventId: string, tick: number, kind: 'release' | 'impact', x = 10): RangedEvent {
  return kind === 'release'
    ? {
        kind,
        eventId,
        projectileId: `arrow-${eventId}`,
        tick,
        positionMeters: { x, y: 1, z: 0 },
      }
    : {
        kind,
        eventId,
        projectileId: `arrow-${eventId}`,
        tick,
        positionMeters: { x, y: 1, z: 0 },
        result: 'body-hit',
      };
}

beforeEach(() => {
  FakeAudioContext.instances = [];
  FakeAudioContext.resumePromise = Promise.resolve();
  FakeAudioContext.createGainFailures = 0;
  FakeBufferSource.startFailures = 0;
  vi.stubGlobal('AudioContext', FakeAudioContext);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pure foley synthesis', () => {
  it('is deterministic, variant-sensitive, short, bounded and eased at both endpoints', () => {
    for (const sound of ['shield', 'impact', 'release'] as const) {
      const first = synthesizeFoleyPcm(sound, 2, 48_000);
      const repeated = synthesizeFoleyPcm(sound, 2, 48_000);
      const variant = synthesizeFoleyPcm(sound, 3, 48_000);

      expect(repeated).toEqual(first);
      expect(variant).not.toEqual(first);
      expect(first.length).toBeGreaterThan(1_000);
      expect(first.length).toBeLessThan(12_000);
      expect(Math.max(...first.map(Math.abs))).toBeLessThanOrEqual(0.9);
      expect(Math.abs(first[0])).toBeLessThan(0.001);
      expect(Math.abs(first.at(-1) ?? 1)).toBeLessThan(0.001);
    }
  });
});

describe('BattlefieldFoley', () => {
  it('creates and resumes browser audio synchronously only when explicitly enabled', async () => {
    let resolveResume!: () => void;
    FakeAudioContext.resumePromise = new Promise((resolve) => {
      resolveResume = resolve;
    });
    const foley = new BattlefieldFoley();
    expect(FakeAudioContext.instances).toHaveLength(0);

    const enabling = foley.enable();
    const context = FakeAudioContext.instances[0];
    expect(context.resumeCalls).toBe(1);
    resolveResume();
    await expect(enabling).resolves.toBe(true);
    foley.dispose();
  });

  it('consumes locked cues without replaying them after unlock', async () => {
    const foley = new BattlefieldFoley();
    foley.setObservation(observation(1), clock(), listener);
    foley.setObservation(observation(2, [event('locked', 2, 'impact')]), clock(), listener);

    await expect(foley.enable()).resolves.toBe(true);
    const context = FakeAudioContext.instances[0];
    foley.setObservation(observation(2, [event('locked', 2, 'impact')]), clock(), listener);
    expect(context.sources).toHaveLength(0);
    foley.dispose();
  });

  it('consumes fresh events while muted or hidden and plays only later cues', async () => {
    const foley = new BattlefieldFoley();
    await foley.enable();
    const context = FakeAudioContext.instances[0];
    foley.setObservation(observation(1), clock(), listener);

    foley.mute();
    const mutedFrame = observation(2, [event('muted', 2, 'impact')]);
    foley.setObservation(mutedFrame, clock(), listener);
    await foley.enable();
    foley.setObservation(mutedFrame, clock(), listener);

    foley.setHidden(true);
    const hiddenFrame = observation(3, [event('background', 3, 'release')]);
    foley.setObservation(hiddenFrame, clock(), listener);
    foley.setHidden(false);
    foley.setObservation(hiddenFrame, clock(), listener);
    expect(context.sources).toHaveLength(0);

    foley.setObservation(observation(4, [event('audible', 4, 'impact')]), clock(), listener);
    expect(context.sources).toHaveLength(1);
    foley.dispose();
  });

  it('closes a partially initialized context and permits one clean enable retry', async () => {
    FakeAudioContext.createGainFailures = 1;
    const foley = new BattlefieldFoley();

    await expect(foley.enable()).resolves.toBe(false);
    expect(FakeAudioContext.instances[0].closeCalls).toBe(1);
    await expect(foley.enable()).resolves.toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(2);
    foley.dispose();
  });

  it('prioritizes impacts and bounds starts, releases, and spatial gain', async () => {
    const foley = new BattlefieldFoley();
    await foley.enable();
    const context = FakeAudioContext.instances[0];
    foley.setObservation(observation(1), clock(), listener);
    foley.setObservation(
      observation(2, [
        event('release-1', 2, 'release'),
        event('release-2', 2, 'release'),
        event('release-3', 2, 'release'),
        event('impact-1', 2, 'impact', 8),
        event('impact-2', 2, 'impact', -8),
        event('impact-3', 2, 'impact', 80),
      ]),
      clock(),
      listener,
    );

    expect(context.sources).toHaveLength(4);
    const minimumImpactLength = synthesizeFoleyPcm('impact', 0, context.sampleRate).length;
    expect(
      context.sources.filter((source) => (source.buffer?.length ?? 0) < minimumImpactLength),
    ).toHaveLength(1);
    expect(context.panners.map(({ pan }) => pan.value)).toEqual(
      expect.arrayContaining([expect.any(Number), expect.any(Number)]),
    );
    expect(context.gains.slice(1).every(({ gain }) => gain.value >= 0 && gain.value <= 0.11)).toBe(
      true,
    );
    foley.dispose();
  });

  it('keeps the nearest impacts audible when fast-forward delivers a burst', async () => {
    const foley = new BattlefieldFoley();
    await foley.enable();
    const context = FakeAudioContext.instances[0];
    foley.setObservation(observation(1), clock(4), listener);
    foley.setObservation(
      observation(6, [
        event('far-1', 2, 'impact', 120),
        event('far-2', 2, 'impact', 100),
        event('far-3', 3, 'impact', 80),
        event('far-4', 4, 'impact', 60),
        event('near', 6, 'impact', 5),
      ]),
      clock(4),
      listener,
    );

    const cueGains = context.gains.slice(1).map(({ gain }) => gain.value);
    expect(cueGains).toHaveLength(4);
    expect(cueGains[0]).toBeGreaterThan(0.1);
    expect(cueGains).toEqual([...cueGains].sort((left, right) => right - left));
    foley.dispose();
  });

  it('silences ordinary pauses but allows one fresh terminal impact to finish', async () => {
    const foley = new BattlefieldFoley();
    await foley.enable();
    const context = FakeAudioContext.instances[0];
    foley.setObservation(observation(1), clock(), listener);
    foley.setObservation(observation(2, [event('playing', 2, 'impact')]), clock(), listener);
    const playing = context.sources[0];

    foley.setObservation(observation(3), clock(0), listener);
    expect(playing.stops).toBe(1);
    const terminal = observation(4, [event('terminal', 4, 'impact')]);
    terminal.battleOutcome = {
      status: 'victory',
      timeLimitTick: 100,
      resolvedTick: 4,
      winnerFactionId: 'blue',
      reason: 'opponent-broken',
    };
    foley.setObservation(terminal, clock(0), listener);
    foley.setObservation(terminal, clock(0), listener);
    expect(context.sources).toHaveLength(2);
    foley.dispose();
  });

  it('bounds failed source starts and recovers when the start window advances', async () => {
    const foley = new BattlefieldFoley();
    await foley.enable();
    const context = FakeAudioContext.instances[0];
    foley.setObservation(observation(1), clock(), listener);
    FakeBufferSource.startFailures = 4;
    foley.setObservation(
      observation(
        2,
        Array.from({ length: 20 }, (_, index) => event(`failed-${index}`, 2, 'impact')),
      ),
      clock(),
      listener,
    );

    expect(context.sources).toHaveLength(4);
    expect(context.sources.every((source) => source.disconnected && source.onended === null)).toBe(
      true,
    );
    foley.setObservation(observation(3, [event('over-budget', 3, 'impact')]), clock(), listener);
    expect(context.sources).toHaveLength(4);
    context.currentTime += 0.11;
    foley.setObservation(observation(4, [event('recovered', 4, 'impact')]), clock(), listener);
    expect(context.sources).toHaveLength(5);
    expect(context.sources.at(-1)?.starts).toBe(1);
    foley.dispose();
  });

  it('clamps volume and safely handles mute, hidden state, and disposal during enable', async () => {
    let resolveResume!: () => void;
    FakeAudioContext.resumePromise = new Promise((resolve) => {
      resolveResume = resolve;
    });
    const foley = new BattlefieldFoley();
    foley.setVolume(8);
    const enabling = foley.enable();
    const context = FakeAudioContext.instances[0];
    expect(context.gains[0].gain.value).toBe(1);
    foley.mute();
    foley.setHidden(true);
    foley.dispose();
    resolveResume();

    await expect(enabling).resolves.toBe(false);
    expect(context.closeCalls).toBe(1);
    expect(() => foley.setObservation(observation(1), clock(), listener)).not.toThrow();
  });

  it('does not let a stale resume cancel a later opt-in on the same player', async () => {
    let resolveFirst!: () => void;
    let resolveSecond!: () => void;
    const foley = new BattlefieldFoley();
    FakeAudioContext.resumePromise = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const first = foley.enable();
    foley.mute();
    FakeAudioContext.resumePromise = new Promise((resolve) => {
      resolveSecond = resolve;
    });
    const second = foley.enable();

    resolveFirst();
    await expect(first).resolves.toBe(false);
    resolveSecond();
    await expect(second).resolves.toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);
    foley.dispose();
  });
});
