import { Engine, type AbstractEngine, WebGPUEngine } from '@babylonjs/core';

export type GraphicsRendererPreference = 'auto' | 'webgl';
export type GraphicsBackend = 'WebGPU' | 'WebGL 2';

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

export async function createGraphicsEngine(
  canvas: HTMLCanvasElement,
  preference: GraphicsRendererPreference,
): Promise<{ engine: AbstractEngine; backend: GraphicsBackend }> {
  if (preference === 'webgl') return { engine: createWebGl2Engine(canvas), backend: 'WebGL 2' };

  let webGpuEngine: WebGPUEngine | undefined;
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
    webGpuEngine?.dispose();
    console.warn('WebGPU initialization failed; falling back to WebGL 2.', error);
  }
  return { engine: createWebGl2Engine(canvas), backend: 'WebGL 2' };
}
