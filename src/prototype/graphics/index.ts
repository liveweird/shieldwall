import { Engine, type AbstractEngine, WebGPUEngine } from '@babylonjs/core';

import type { PrototypeOptions, PrototypeScene } from '../contract';
import { GraphicsPrototypeScene } from './scene';

function createWebGl2Engine(canvas: HTMLCanvasElement): Engine {
  const engine = new Engine(
    canvas,
    true,
    {
      antialias: true,
      audioEngine: false,
      doNotHandleContextLost: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      stencil: true,
    },
    true,
  );

  if (engine.webGLVersion !== 2) {
    engine.dispose();
    throw new Error('Shieldwall requires WebGL 2; this browser only provided WebGL 1.');
  }

  return engine;
}

async function createEngine(
  canvas: HTMLCanvasElement,
  preference: PrototypeOptions['renderer'],
): Promise<{ engine: AbstractEngine; backend: 'WebGPU' | 'WebGL 2' }> {
  if (preference === 'webgl') {
    return { engine: createWebGl2Engine(canvas), backend: 'WebGL 2' };
  }

  let webGpuEngine: WebGPUEngine | undefined;
  let failedWebGpuAttempt = false;
  try {
    if (await WebGPUEngine.IsSupportedAsync) {
      webGpuEngine = new WebGPUEngine(canvas, {
        adaptToDeviceRatio: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      await webGpuEngine.initAsync();
      return { engine: webGpuEngine, backend: 'WebGPU' };
    }
  } catch (error) {
    // A browser can advertise WebGPU while adapter/device creation still fails.
    // Dispose the partial device before the deliberate WebGL 2 fallback.
    failedWebGpuAttempt = true;
    webGpuEngine?.dispose();
    console.warn('WebGPU initialization failed; falling back to WebGL 2.', error);
  }

  try {
    return { engine: createWebGl2Engine(canvas), backend: 'WebGL 2' };
  } catch (error) {
    if (failedWebGpuAttempt) {
      throw new Error(
        'WebGPU initialization failed and this canvas could not be reused for WebGL 2. '
          + 'Retry with renderer "webgl" on a freshly mounted canvas.',
        { cause: error },
      );
    }
    throw error;
  }
}

/**
 * Creates the rendering-only M0 graphics demonstrator.
 *
 * The procedural quality profile generates all geometry at runtime. The skinned
 * profile imports the bounded M0 crowd fixture before rendering starts.
 */
export async function createPrototypeScene(
  canvas: HTMLCanvasElement,
  options: PrototypeOptions,
): Promise<PrototypeScene> {
  const { engine, backend } = await createEngine(canvas, options.renderer);
  let prototype: GraphicsPrototypeScene | undefined;

  try {
    prototype = new GraphicsPrototypeScene(canvas, engine, backend, options);
    await prototype.initialize();
    prototype.start();
    return prototype;
  } catch (error) {
    if (prototype) prototype.dispose();
    else engine.dispose();
    throw error;
  }
}

export type {
  CameraView,
  FrameSample,
  Population,
  PrototypeOptions,
  PrototypeScene,
  RendererPreference,
} from '../contract';
