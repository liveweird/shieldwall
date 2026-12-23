export type RendererPreference = 'auto' | 'webgl';
export type CameraView = 'overview' | 'tactical' | 'close' | 'sweep';
export type Population = 24 | 80 | 200;
export type QualityProfile = 'procedural-baseline' | 'skinned-lod';

export interface FrameSample {
  backend: 'WebGPU' | 'WebGL 2';
  population: Population;
  activeFigures: number;
  quality: QualityProfile;
  highDetailFigures?: number;
  lowDetailFigures?: number;
  view: CameraView;
  paused: boolean;
  speed: 1 | 2 | 4;
  fps: number;
  frameTimeMs: number;
  p95FrameTimeMs: number;
  p99FrameTimeMs: number;
  sampleCount: number;
  sampleDurationMs: number;
  warmupMs: number;
  cpuFrameTimeMs: number;
  gpuFrameTimeMs: number | null;
  cameraDistance: number;
  cameraGroundClearance: number;
  minCameraDistance?: number;
  maxCameraDistance?: number;
  minCameraGroundClearance?: number;
  maxHighDetailFigures?: number;
  width: number;
  height: number;
}

export interface PrototypeOptions {
  renderer: RendererPreference;
  quality: QualityProfile;
  population: Population;
  onMetrics: (sample: FrameSample) => void;
}

export interface PrototypeScene {
  setPopulation(population: Population): void;
  setPaused(paused: boolean): void;
  setSpeed(speed: 1 | 2 | 4): void;
  setView(view: CameraView): void;
  reset(): void;
  resize(): void;
  dispose(): void;
}
