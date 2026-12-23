import type { PrototypeOptions, PrototypeScene } from '../contract';
import { createGraphicsEngine } from '../../graphics/engine';
import { GraphicsPrototypeScene } from './scene';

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
  const { engine, backend } = await createGraphicsEngine(canvas, options.renderer);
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
