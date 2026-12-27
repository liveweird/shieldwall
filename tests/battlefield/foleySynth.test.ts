import { describe, expect, it } from 'vitest';

import { FOLEY_VARIANTS, synthesizeFoleyPcm } from '../../src/battlefield/foley/synth.js';

function peak(samples: Float32Array): number {
  let result = 0;
  for (const sample of samples) result = Math.max(result, Math.abs(sample));
  return result;
}

function tailEnergyRatio(samples: Float32Array): number {
  const tailStart = Math.floor(samples.length * 0.75);
  let total = 0;
  let tail = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const energy = samples[index] ** 2;
    total += energy;
    if (index >= tailStart) tail += energy;
  }
  return tail / total;
}

function zeroCrossingRate(samples: Float32Array): number {
  let crossings = 0;
  for (let index = 1; index < samples.length; index += 1) {
    if (samples[index - 1] < 0 !== samples[index] < 0) crossings += 1;
  }
  return crossings / (samples.length - 1);
}

describe('event-specific procedural foley', () => {
  it('gives shield, weapon impact and bow release distinct durations and spectra', () => {
    const shield = synthesizeFoleyPcm('shield', 0, 48_000);
    const impact = synthesizeFoleyPcm('impact', 0, 48_000);
    const release = synthesizeFoleyPcm('release', 0, 48_000);

    expect(shield.length).toBeGreaterThan(impact.length);
    expect(impact.length).toBeGreaterThan(release.length);
    expect(zeroCrossingRate(release)).toBeGreaterThan(zeroCrossingRate(shield));
    expect(zeroCrossingRate(shield)).toBeGreaterThan(zeroCrossingRate(impact));
    expect(tailEnergyRatio(shield)).toBeLessThan(0.03);
    expect(tailEnergyRatio(impact)).toBeLessThan(0.03);
    expect(tailEnergyRatio(release)).toBeLessThan(0.03);
  });

  it('keeps all four deterministic variants at bounded, intentionally varied levels', () => {
    expect(FOLEY_VARIANTS).toBe(4);
    for (const sound of ['shield', 'impact', 'release'] as const) {
      const levels = Array.from({ length: FOLEY_VARIANTS }, (_, variant) => {
        const samples = synthesizeFoleyPcm(sound, variant, 48_000);
        expect(synthesizeFoleyPcm(sound, variant, 48_000)).toEqual(samples);
        expect(samples[0]).toBe(0);
        expect(samples.at(-1)).toBe(0);
        return peak(samples);
      });

      expect(Math.min(...levels)).toBeGreaterThanOrEqual(0.65);
      expect(Math.max(...levels)).toBeLessThanOrEqual(0.82);
      expect(new Set(levels.map((level) => level.toFixed(3))).size).toBe(FOLEY_VARIANTS);
    }
  });

  it('preserves sample-rate clamping and variant normalization at the edges', () => {
    expect(synthesizeFoleyPcm('shield', 4, 1)).toEqual(synthesizeFoleyPcm('shield', 0, 8_000));
    expect(synthesizeFoleyPcm('impact', -3, 48_000)).toEqual(
      synthesizeFoleyPcm('impact', 3, 48_000),
    );
    expect(synthesizeFoleyPcm('release', 1, 999_999)).toEqual(
      synthesizeFoleyPcm('release', 1, 192_000),
    );
  });
});
