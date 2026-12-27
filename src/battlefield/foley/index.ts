import type { ClockStatus, FactionObservation } from '../../../packages/contracts/src/index.js';
import {
  FoleyHistory,
  spatialCue,
  type FoleyCue,
  type FoleyListener,
  type FoleySound,
} from './cues.js';
import { FOLEY_VARIANTS, synthesizeFoleyPcm } from './synth.js';

export type { FoleyListener } from './cues.js';

const DEFAULT_VOLUME = 0.3;
const MAX_ACTIVE_VOICES = 12;
const START_WINDOW_SECONDS = 0.1;
const MAX_STARTS_PER_WINDOW = 4;
const MAX_RELEASES_PER_WINDOW = 2;
const FADE_SECONDS = 0.025;

type AudioContextConstructor = new () => AudioContext;

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
  stopping: boolean;
}

interface RecentAttempt {
  time: number;
  sound: FoleySound;
}

function audioContextConstructor(): AudioContextConstructor | undefined {
  const browserGlobal = globalThis as typeof globalThis & {
    webkitAudioContext?: AudioContextConstructor;
  };
  return browserGlobal.AudioContext ?? browserGlobal.webkitAudioContext;
}

function cueVariant(cue: FoleyCue): number {
  let hash = 2166136261;
  for (let index = 0; index < cue.key.length; index += 1) {
    hash ^= cue.key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % FOLEY_VARIANTS;
}

function isTerminal(observation: FactionObservation | null): boolean {
  return observation?.battleOutcome !== undefined && observation.battleOutcome.status !== 'ongoing';
}

function closeContext(context: AudioContext): void {
  if (context.state === 'closed') return;
  try {
    void context.close().catch(() => undefined);
  } catch {
    // A partially initialized browser graph must not prevent a later enable retry.
  }
}

export class BattlefieldFoley {
  private readonly history = new FoleyHistory();
  private readonly activeVoices = new Set<ActiveVoice>();
  private readonly recentAttempts: RecentAttempt[] = [];
  private readonly buffers = new Map<string, AudioBuffer>();
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = DEFAULT_VOLUME;
  private muted = true;
  private hidden = false;
  private disposed = false;
  private lifecycle = 0;

  async enable(): Promise<boolean> {
    if (this.disposed) return false;
    this.muted = false;
    const lifecycle = ++this.lifecycle;
    let context = this.context;

    if (!context) {
      const AudioContextClass = audioContextConstructor();
      if (!AudioContextClass) return false;
      try {
        context = new AudioContextClass();
        const masterGain = context.createGain();
        masterGain.gain.setValueAtTime(this.volume, context.currentTime);
        masterGain.connect(context.destination);
        this.context = context;
        this.masterGain = masterGain;
      } catch {
        if (context) closeContext(context);
        this.context = null;
        this.masterGain = null;
        return false;
      }
    }

    let resume: Promise<void>;
    try {
      // Calling resume before the first await preserves the direct user-gesture activation window.
      resume = context.resume();
    } catch {
      return false;
    }

    try {
      await resume;
    } catch {
      return false;
    }
    return (
      !this.disposed &&
      !this.muted &&
      lifecycle === this.lifecycle &&
      context === this.context &&
      context.state === 'running'
    );
  }

  mute(): void {
    if (this.disposed) return;
    this.muted = true;
    this.lifecycle += 1;
    this.stopVoices();
  }

  setVolume(volume: number): void {
    this.volume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0;
    const context = this.context;
    const masterGain = this.masterGain;
    if (context && masterGain && context.state !== 'closed') {
      masterGain.gain.setValueAtTime(this.volume, context.currentTime);
    }
  }

  setHidden(hidden: boolean): void {
    if (this.disposed || hidden === this.hidden) return;
    this.hidden = hidden;
    if (hidden) this.stopVoices();
  }

  setObservation(
    observation: FactionObservation | null,
    clock: ClockStatus | null,
    listener: FoleyListener | null,
  ): void {
    const update = this.history.update(observation);
    if (update.reset) this.stopVoices();
    if (this.disposed) return;

    const terminal = isTerminal(observation);
    const paused = !clock || clock.suspended || clock.requestedRate === 0;
    if (paused && (!terminal || !clock || clock.suspended)) {
      this.stopVoices();
      return;
    }

    const context = this.context;
    if (
      this.muted ||
      this.hidden ||
      !listener ||
      !context ||
      !this.masterGain ||
      context.state !== 'running'
    ) {
      return;
    }

    const cues =
      terminal && paused ? update.cues.filter(({ sound }) => sound !== 'release') : update.cues;
    this.startCues(cues, listener, context);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.muted = true;
    this.lifecycle += 1;
    this.stopVoices(true);
    this.recentAttempts.length = 0;
    this.buffers.clear();
    const context = this.context;
    this.context = null;
    this.masterGain?.disconnect();
    this.masterGain = null;
    if (context) closeContext(context);
  }

  private startCues(
    cues: readonly FoleyCue[],
    listener: FoleyListener,
    context: AudioContext,
  ): void {
    if (cues.length === 0) return;
    const now = context.currentTime;
    while (this.recentAttempts[0] && now - this.recentAttempts[0].time >= START_WINDOW_SECONDS) {
      this.recentAttempts.shift();
    }
    let startsRemaining = MAX_STARTS_PER_WINDOW - this.recentAttempts.length;
    let releasesRemaining =
      MAX_RELEASES_PER_WINDOW -
      this.recentAttempts.filter(({ sound }) => sound === 'release').length;
    if (startsRemaining <= 0 || this.activeVoices.size >= MAX_ACTIVE_VOICES) return;

    const prioritized = cues
      .map((cue) => ({ cue, spatial: spatialCue(cue.position, listener) }))
      .sort((left, right) => {
        const leftPriority = left.cue.sound === 'release' ? 1 : 0;
        const rightPriority = right.cue.sound === 'release' ? 1 : 0;
        return leftPriority - rightPriority || right.spatial.gain - left.spatial.gain;
      });
    for (const { cue, spatial } of prioritized) {
      if (startsRemaining <= 0 || this.activeVoices.size >= MAX_ACTIVE_VOICES) break;
      if (cue.sound === 'release' && releasesRemaining <= 0) continue;
      this.recentAttempts.push({ time: now, sound: cue.sound });
      startsRemaining -= 1;
      if (cue.sound === 'release') releasesRemaining -= 1;
      this.startCue(cue, spatial, context, now);
    }
  }

  private startCue(
    cue: FoleyCue,
    spatial: ReturnType<typeof spatialCue>,
    context: AudioContext,
    now: number,
  ): void {
    const masterGain = this.masterGain;
    if (!masterGain) return;
    let source: AudioBufferSourceNode | null = null;
    let voiceGain: GainNode | null = null;
    let panner: StereoPannerNode | null = null;
    let voice: ActiveVoice | null = null;
    try {
      const variant = cueVariant(cue);
      const bufferKey = `${cue.sound}:${variant}:${context.sampleRate}`;
      let buffer = this.buffers.get(bufferKey);
      if (!buffer) {
        const pcm = synthesizeFoleyPcm(cue.sound, variant, context.sampleRate);
        buffer = context.createBuffer(1, pcm.length, context.sampleRate);
        buffer.getChannelData(0).set(pcm);
        this.buffers.set(bufferKey, buffer);
      }
      source = context.createBufferSource();
      voiceGain = context.createGain();
      panner = context.createStereoPanner();
      source.buffer = buffer;
      voiceGain.gain.setValueAtTime(spatial.gain, now);
      panner.pan.setValueAtTime(spatial.pan, now);
      source.connect(voiceGain);
      voiceGain.connect(panner);
      panner.connect(masterGain);
      const activeVoice: ActiveVoice = { source, gain: voiceGain, panner, stopping: false };
      voice = activeVoice;
      source.onended = () => this.releaseVoice(activeVoice);
      this.activeVoices.add(activeVoice);
      source.start(now);
    } catch {
      if (voice) {
        this.releaseVoice(voice);
      } else {
        source?.disconnect();
        voiceGain?.disconnect();
        panner?.disconnect();
      }
    }
  }

  private stopVoices(immediate = false): void {
    const context = this.context;
    if (!context || context.state === 'closed') return;
    const now = context.currentTime;
    for (const voice of this.activeVoices) {
      if (voice.stopping) {
        if (immediate) this.releaseVoice(voice);
        continue;
      }
      voice.stopping = true;
      try {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
        voice.gain.gain.linearRampToValueAtTime(0, immediate ? now : now + FADE_SECONDS);
        voice.source.stop(immediate ? now : now + FADE_SECONDS);
      } catch {
        this.releaseVoice(voice);
      }
      if (immediate) this.releaseVoice(voice);
    }
  }

  private releaseVoice(voice: ActiveVoice): void {
    if (!this.activeVoices.delete(voice)) return;
    voice.source.onended = null;
    voice.source.disconnect();
    voice.gain.disconnect();
    voice.panner.disconnect();
  }
}
