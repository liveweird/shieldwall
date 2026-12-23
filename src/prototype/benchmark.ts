import type { CameraView, FrameSample, Population, QualityProfile } from './contract';

export interface BenchmarkPhase {
  population: Population;
  view: CameraView;
  minimumSampleMs: number;
}

export const benchmarkPhases: readonly BenchmarkPhase[] = ([24, 200] as const).flatMap(
  (population) =>
    (['overview', 'close', 'sweep'] as const).map((view) => ({
      population,
      view,
      minimumSampleMs: view === 'sweep' ? 8_000 : 4_000,
    })),
);

export interface BenchmarkRun {
  readonly quality: QualityProfile;
  readonly startedAt: string;
  readonly samples: readonly FrameSample[];
}

export function startBenchmarkRun(quality: QualityProfile, startedAt: string): BenchmarkRun {
  return { quality, startedAt, samples: [] };
}

export function nextPhase(run: BenchmarkRun): BenchmarkPhase | undefined {
  return benchmarkPhases[run.samples.length];
}

/**
 * Accept only the first warmed-up, sufficiently long sample for the active phase.
 * A change of actual renderer or resolution makes a multi-phase comparison invalid.
 */
export function acceptBenchmarkSample(run: BenchmarkRun, sample: FrameSample): BenchmarkRun {
  const phase = nextPhase(run);
  if (
    !phase ||
    sample.quality !== run.quality ||
    sample.population !== phase.population ||
    sample.view !== phase.view ||
    sample.paused ||
    sample.speed !== 1 ||
    sample.sampleDurationMs < phase.minimumSampleMs
  ) {
    return run;
  }

  if (sample.activeFigures !== phase.population) {
    throw new Error('The active figure count differs from the requested benchmark population.');
  }
  if (
    run.quality === 'skinned-lod' &&
    (sample.highDetailFigures ?? 0) + (sample.lowDetailFigures ?? 0) !== phase.population
  ) {
    throw new Error('The skinned detail counts do not cover the requested population.');
  }
  if (phase.view === 'sweep') {
    if (
      (sample.minCameraDistance ?? Infinity) > 12 ||
      (sample.maxCameraDistance ?? 0) < 95 ||
      (sample.minCameraGroundClearance ?? 0) <= 0
    ) {
      throw new Error('The sweep did not cover the requested camera range with terrain clearance.');
    }
    if (run.quality === 'skinned-lod' && (sample.maxHighDetailFigures ?? 0) === 0) {
      throw new Error('The sweep never activated the high-detail rig.');
    }
  }

  const first = run.samples[0];
  if (
    first &&
    (first.backend !== sample.backend ||
      first.width !== sample.width ||
      first.height !== sample.height)
  ) {
    throw new Error(
      'Renderer or resolution changed during the benchmark. Run it again at a fixed size.',
    );
  }
  return { ...run, samples: [...run.samples, sample] };
}

interface BrowserMemoryHints {
  deviceMemoryGiB: number | null;
  jsHeapBytes: number | null;
}

function readMemoryHints(): BrowserMemoryHints {
  // Both values are optional browser-specific estimates, not process or GPU memory.
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return { deviceMemoryGiB: deviceMemory ?? null, jsHeapBytes: memory?.usedJSHeapSize ?? null };
}

export function browserEnvironment() {
  return {
    userAgent: navigator.userAgent,
    logicalProcessors: navigator.hardwareConcurrency,
    devicePixelRatio: window.devicePixelRatio,
    memory: readMemoryHints(),
  };
}

export function completedBenchmarkReport(run: BenchmarkRun) {
  if (nextPhase(run)) throw new Error('The benchmark is incomplete.');
  return {
    formatVersion: 1,
    fixture: 'ford-rendering-spike',
    ...run,
    completedAt: new Date().toISOString(),
    environment: browserEnvironment(),
  };
}
