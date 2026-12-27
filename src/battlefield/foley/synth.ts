import type { FoleySound } from './cues.js';

export const FOLEY_VARIANTS = 4;

interface VoiceShape {
  durationSeconds: number;
  targetPeaks: readonly [number, number, number, number];
}

const SHAPES: Record<FoleySound, VoiceShape> = {
  shield: { durationSeconds: 0.105, targetPeaks: [0.78, 0.81, 0.76, 0.8] },
  impact: { durationSeconds: 0.072, targetPeaks: [0.75, 0.79, 0.73, 0.77] },
  release: { durationSeconds: 0.045, targetPeaks: [0.68, 0.72, 0.66, 0.7] },
};

function seedFor(sound: FoleySound, variant: number): number {
  const soundSeed = sound === 'shield' ? 0x51e1d : sound === 'impact' ? 0x1a9ac7 : 0xb07e1e;
  return (soundSeed ^ Math.imul(variant + 1, 0x9e3779b1)) >>> 0;
}

function nextNoise(state: { value: number }): number {
  let value = state.value;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  state.value = value >>> 0;
  return state.value / 0x80000000 - 1;
}

function lowPassCoefficient(frequency: number, sampleRate: number): number {
  return 1 - Math.exp((-Math.PI * 2 * frequency) / sampleRate);
}

function edgeEnvelope(time: number, duration: number, attack: number, release: number): number {
  return Math.min(1, time / attack) * Math.min(1, (duration - time) / release);
}

/** Produces short, deterministic mono PCM without assets or browser APIs. */
export function synthesizeFoleyPcm(
  sound: FoleySound,
  variant: number,
  sampleRate: number,
): Float32Array {
  const shape = SHAPES[sound];
  const safeRate = Math.max(8_000, Math.min(192_000, Math.round(sampleRate)));
  const normalizedVariant = Math.abs(Math.trunc(variant)) % FOLEY_VARIANTS;
  const durationScale = 0.94 + normalizedVariant * 0.025;
  const duration = shape.durationSeconds * durationScale;
  const sampleCount = Math.max(2, Math.round(duration * safeRate));
  const samples = new Float32Array(sampleCount);
  const noiseState = { value: seedFor(sound, normalizedVariant) || 1 };
  const colourScale = 0.94 + normalizedVariant * 0.04;
  const fastCoefficient = lowPassCoefficient(2_600 * colourScale, safeRate);
  const middleCoefficient = lowPassCoefficient(900 * colourScale, safeRate);
  const lowCoefficient = lowPassCoefficient(250 * colourScale, safeRate);
  const decayScale = 0.94 + normalizedVariant * 0.035;
  let fastNoise = 0;
  let middleNoise = 0;
  let lowNoise = 0;
  let releasePhase = normalizedVariant * 0.37;
  let peak = 0;

  for (let index = 0; index < sampleCount; index += 1) {
    const time = index / safeRate;
    const rawNoise = nextNoise(noiseState);
    fastNoise += (rawNoise - fastNoise) * fastCoefficient;
    middleNoise += (rawNoise - middleNoise) * middleCoefficient;
    lowNoise += (rawNoise - lowNoise) * lowCoefficient;

    let value: number;
    if (sound === 'shield') {
      // Upper-mid wood crack, then a softer and lower leather slap.
      const crack = (fastNoise - middleNoise) * 0.9 + (middleNoise - lowNoise) * 0.62;
      const slapDelay = 0.0085 + normalizedVariant * 0.0007;
      const slapTime = Math.max(0, time - slapDelay);
      const slap = time > slapDelay ? middleNoise * 0.38 : 0;
      value =
        crack * Math.exp(-62 * decayScale * time) +
        slap * Math.exp(-95 * decayScale * slapTime) +
        lowNoise * 0.22 * Math.exp(-39 * decayScale * time);
      value *= edgeEnvelope(time, duration, 0.00065, 0.006);
    } else if (sound === 'impact') {
      // Compressed low-mid noise makes dense weapon contact without a ringing mode.
      const denseNoise = middleNoise * 0.8 + lowNoise * 0.66 + (fastNoise - middleNoise) * 0.18;
      value =
        Math.tanh(denseNoise * 1.8) * Math.exp(-48 * decayScale * time) +
        (rawNoise - fastNoise) * 0.08 * Math.exp(-145 * time);
      value *= edgeEnvelope(time, duration, 0.0005, 0.005);
    } else {
      // A tiny downward string sweep supplies identity; a high-passed burst carries the snap.
      const sweepDuration = 0.011 + normalizedVariant * 0.0004;
      const sweepProgress = Math.min(1, time / sweepDuration);
      const sweepFrequency = 760 - sweepProgress * 310;
      releasePhase += (Math.PI * 2 * sweepFrequency) / safeRate;
      const stringSweep =
        time < sweepDuration ? Math.sin(releasePhase) * Math.sin(Math.PI * sweepProgress) * 0.2 : 0;
      const snap = (rawNoise - middleNoise) * 0.58 + (fastNoise - middleNoise) * 0.26;
      value =
        snap * Math.exp(-128 * decayScale * time) +
        stringSweep * Math.exp(-105 * time) +
        lowNoise * 0.07 * Math.exp(-92 * time);
      value *= edgeEnvelope(time, duration, 0.00035, 0.0035);
    }

    samples[index] = value;
    peak = Math.max(peak, Math.abs(value));
  }

  const scale = peak > 0 ? shape.targetPeaks[normalizedVariant] / peak : 1;
  for (let index = 0; index < samples.length; index += 1) samples[index] *= scale;
  samples[0] = 0;
  samples[samples.length - 1] = 0;
  return samples;
}
