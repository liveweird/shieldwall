import type { FoleySound } from './cues.js';

export const FOLEY_VARIANTS = 4;

interface VoiceShape {
  durationSeconds: number;
  noiseDecay: number;
  noiseLevel: number;
  resonances: readonly [frequency: number, decay: number, level: number][];
}

const SHAPES: Record<FoleySound, VoiceShape> = {
  shield: {
    durationSeconds: 0.145,
    noiseDecay: 31,
    noiseLevel: 0.48,
    resonances: [
      [174, 24, 0.64],
      [287, 31, 0.29],
      [493, 45, 0.12],
    ],
  },
  impact: {
    durationSeconds: 0.118,
    noiseDecay: 42,
    noiseLevel: 0.58,
    resonances: [
      [91, 28, 0.53],
      [146, 39, 0.2],
    ],
  },
  release: {
    durationSeconds: 0.087,
    noiseDecay: 58,
    noiseLevel: 0.35,
    resonances: [
      [376, 48, 0.42],
      [713, 65, 0.16],
    ],
  },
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
  const sampleCount = Math.max(2, Math.round(shape.durationSeconds * durationScale * safeRate));
  const samples = new Float32Array(sampleCount);
  const noiseState = { value: seedFor(sound, normalizedVariant) || 1 };
  let previousNoise = 0;
  let peak = 0;

  for (let index = 0; index < sampleCount; index += 1) {
    const time = index / safeRate;
    const progress = index / (sampleCount - 1);
    const attack = Math.min(1, progress / 0.018);
    const release = Math.min(1, (1 - progress) / 0.09);
    const edgeEnvelope = attack * attack * release * release;
    const rawNoise = nextNoise(noiseState);
    const filteredNoise = rawNoise * 0.72 + previousNoise * 0.28;
    previousNoise = filteredNoise;
    let value =
      filteredNoise * shape.noiseLevel * Math.exp(-shape.noiseDecay * time) * edgeEnvelope;

    for (let resonanceIndex = 0; resonanceIndex < shape.resonances.length; resonanceIndex += 1) {
      const [frequency, decay, level] = shape.resonances[resonanceIndex];
      const frequencyVariation = 1 + (normalizedVariant - 1.5) * 0.018;
      const phase = resonanceIndex * 0.73 + normalizedVariant * 0.41;
      value +=
        Math.sin(Math.PI * 2 * frequency * frequencyVariation * time + phase) *
        level *
        Math.exp(-decay * time) *
        edgeEnvelope;
    }

    samples[index] = value;
    peak = Math.max(peak, Math.abs(value));
  }

  const scale = peak > 0.88 ? 0.88 / peak : 1;
  for (let index = 0; index < samples.length; index += 1) samples[index] *= scale;
  samples[0] = 0;
  samples[samples.length - 1] = 0;
  return samples;
}
