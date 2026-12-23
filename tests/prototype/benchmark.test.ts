import { describe, expect, it } from 'vitest';
import {
  acceptBenchmarkSample,
  benchmarkPhases,
  nextPhase,
  startBenchmarkRun,
} from '../../src/prototype/benchmark';
import type { FrameSample } from '../../src/prototype/contract';

function sampleFor(index: number, overrides: Partial<FrameSample> = {}): FrameSample {
  const phase = benchmarkPhases[index]!;
  return {
    backend: 'WebGPU',
    population: phase.population,
    activeFigures: phase.population,
    quality: 'skinned-lod',
    highDetailFigures: phase.population,
    lowDetailFigures: 0,
    view: phase.view,
    paused: false,
    speed: 1,
    fps: 60,
    frameTimeMs: 16.7,
    p95FrameTimeMs: 17,
    p99FrameTimeMs: 20,
    sampleCount: 500,
    sampleDurationMs: phase.minimumSampleMs,
    warmupMs: 1500,
    cpuFrameTimeMs: 3,
    gpuFrameTimeMs: null,
    cameraDistance: 100,
    cameraGroundClearance: 50,
    minCameraDistance: phase.view === 'sweep' ? 9.5 : 100,
    maxCameraDistance: 100,
    minCameraGroundClearance: 2,
    maxHighDetailFigures: phase.population,
    width: 1920,
    height: 1080,
    ...overrides,
  };
}

describe('rendering benchmark phase acceptance', () => {
  it('records six distinct phases in population and camera order', () => {
    let run = startBenchmarkRun('skinned-lod', '2026-12-23T00:00:00Z');
    expect(benchmarkPhases).toHaveLength(6);
    for (let index = 0; index < benchmarkPhases.length; index += 1) {
      expect(nextPhase(run)).toBe(benchmarkPhases[index]);
      run = acceptBenchmarkSample(run, sampleFor(index));
    }
    expect(nextPhase(run)).toBeUndefined();
    expect(run.samples).toHaveLength(6);
    expect(acceptBenchmarkSample(run, sampleFor(0))).toBe(run);
  });

  it('ignores stale, paused, accelerated and too-short samples', () => {
    const run = startBenchmarkRun('skinned-lod', '2026-12-23T00:00:00Z');
    expect(acceptBenchmarkSample(run, sampleFor(1))).toBe(run);
    expect(acceptBenchmarkSample(run, sampleFor(0, { quality: 'procedural-baseline' }))).toBe(run);
    expect(acceptBenchmarkSample(run, sampleFor(0, { paused: true }))).toBe(run);
    expect(acceptBenchmarkSample(run, sampleFor(0, { speed: 2 }))).toBe(run);
    expect(acceptBenchmarkSample(run, sampleFor(0, { sampleDurationMs: 3999 }))).toBe(run);
  });

  it('rejects invalid crowd counts or changing resolution and backend', () => {
    const run = startBenchmarkRun('skinned-lod', '2026-12-23T00:00:00Z');
    expect(() => acceptBenchmarkSample(run, sampleFor(0, { activeFigures: 23 }))).toThrow(
      'active figure',
    );
    expect(() => acceptBenchmarkSample(run, sampleFor(0, { highDetailFigures: 23 }))).toThrow(
      'detail counts',
    );
    const next = acceptBenchmarkSample(run, sampleFor(0));
    expect(() => acceptBenchmarkSample(next, sampleFor(1, { width: 1280 }))).toThrow(
      'resolution changed',
    );
    expect(() => acceptBenchmarkSample(next, sampleFor(1, { backend: 'WebGL 2' }))).toThrow(
      'Renderer',
    );
  });

  it('rejects incomplete or obstructed camera sweeps and missing high-detail activation', () => {
    let run = startBenchmarkRun('skinned-lod', '2026-12-23T00:00:00Z');
    run = acceptBenchmarkSample(run, sampleFor(0));
    run = acceptBenchmarkSample(run, sampleFor(1));
    expect(() => acceptBenchmarkSample(run, sampleFor(2, { minCameraDistance: 20 }))).toThrow(
      'camera range',
    );
    expect(() => acceptBenchmarkSample(run, sampleFor(2, { maxCameraDistance: 80 }))).toThrow(
      'camera range',
    );
    expect(() => acceptBenchmarkSample(run, sampleFor(2, { minCameraGroundClearance: 0 }))).toThrow(
      'terrain clearance',
    );
    expect(() => acceptBenchmarkSample(run, sampleFor(2, { maxHighDetailFigures: 0 }))).toThrow(
      'high-detail rig',
    );
  });
});
