import { Engine, EngineStore, Mesh, PointLight, WebGPUEngine } from '@babylonjs/core';
import type { ObservedFireEffect } from '../../packages/contracts/src/index.js';
import { FireEffects } from '../../src/battlefield/fireEffects.js';
import type { RenderQualificationSnapshot } from '../../src/battlefield/renderDiagnostics.js';

const HANDOFF_FRAMES = 128;
const WARMUP_FRAMES = 32;
const WINDOW_TIMEOUT_MS = 60_000;
const FIRE_PREFIX = 'observed-fire-light-';
const positions = [0, -2.4, 2.4];

function observedFlame(index: number, strengthFraction: number): ObservedFireEffect {
  return {
    kind: 'flame',
    effectId: `qualification-${index}`,
    positionMeters: { x: positions[index], y: 0, z: 2.7 },
    radiusMeters: 1.4,
    heightMeters: 2.5,
    strengthFraction,
    firstObservedTick: 0,
    observedTick: 0,
  };
}

function readings(reverse: boolean) {
  return [
    observedFlame(0, 0.8),
    observedFlame(1, reverse ? 0.5 : 0.50001),
    observedFlame(2, reverse ? 0.50001 : 0.5),
  ];
}

function summarize(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: sorted.length,
    meanMs: sorted.reduce((total, sample) => total + sample, 0) / sorted.length,
    p50Ms: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    maxMs: sorted.at(-1),
  };
}

// Dev-only qualification. Injects presentation inputs in this page's paused scene without
// replacing the Worker's observation or adding an application entry point.
export async function measureFirelightHandoffs(shadowed: boolean, alternating: boolean) {
  const scene = EngineStore.LastCreatedScene;
  if (!scene) throw new Error('No battle scene');
  const engine = scene.getEngine();
  if (!(engine instanceof Engine || engine instanceof WebGPUEngine))
    throw new Error('Unexpected graphics engine');
  const canvas = engine.getRenderingCanvas()!;
  const diagnostics = (
    window as Window & {
      __shieldwallRenderQualification?: { reset(): void; snapshot(): RenderQualificationSnapshot };
    }
  ).__shieldwallRenderQualification;
  if (!diagnostics?.reset || !diagnostics.snapshot) throw new Error('Missing render diagnostics');
  const findLights = () =>
    scene.lights.filter(
      (light): light is PointLight =>
        light instanceof PointLight && light.name.startsWith(FIRE_PREFIX),
    );
  const casters = shadowed
    ? scene.meshes.filter(
        (mesh): mesh is Mesh =>
          mesh instanceof Mesh &&
          mesh.isVisible &&
          mesh.checkCollisions &&
          (/^gate-board-[0-7]$/.test(mesh.name) ||
            /^obstacle-(eastern|western)-stone-wall$/.test(mesh.name)),
      )
    : undefined;
  if (casters && casters.length !== 10)
    throw new Error(`Expected ten known solid casters, got ${casters.length}`);
  if (findLights().length) throw new Error('Authored fire was already visible');
  const directional = scene.getLightByName('battlefield-sun')?.getShadowGenerator()?.getShadowMap();
  if (!directional) throw new Error('Missing directional shadow map');
  const effects = new FireEffects(scene);
  const registrations = { added: 0, removed: 0 };
  const onAdded = scene.onNewLightAddedObservable.add((light) => {
    if (light.name.startsWith(FIRE_PREFIX)) registrations.added += 1;
  });
  const onRemoved = scene.onLightRemovedObservable.add((light) => {
    if (light.name.startsWith(FIRE_PREFIX)) registrations.removed += 1;
  });
  const forward = readings(false);
  const reverse = readings(true);
  const cubeFacesByLight = { fixed: 0, reassigned: 0 };
  let directionalShadowRenders = 0;
  const onDirectionalRender = directional.onAfterRenderObservable.add(() => {
    directionalShadowRenders += 1;
  });
  try {
    effects.update(forward, 0, false, casters);
    const slots = findLights();
    if (slots.length !== 2) throw new Error('Expected exactly two warm lights');
    const [fixed, changing] = slots;
    const maps = slots.map((light) => light.getShadowGenerator()?.getShadowMap());
    if (maps.some((map) => (shadowed ? !map?.isCube : map !== undefined)))
      throw new Error('Unexpected local shadow map setup');
    const [fixedMap, reassignedMap] = maps;
    fixedMap?.onAfterRenderObservable.add(() => {
      cubeFacesByLight.fixed += 1;
    });
    reassignedMap?.onAfterRenderObservable.add(() => {
      cubeFacesByLight.reassigned += 1;
    });

    let warmed = 0;
    let completed = 0;
    let previousAlias = changing.name;
    let handoffCount = 0;
    let lastTimestamp = 0;
    const frames: number[] = [];
    const updates: number[] = [];
    await new Promise<void>((resolve, reject) => {
      const stop = () => {
        window.clearTimeout(timeout);
        engine.onContextLostObservable.remove(onContextLost);
        scene.onBeforeRenderObservable.remove(beforeRender);
        scene.onAfterRenderObservable.remove(afterRender);
      };
      const timeout = window.setTimeout(() => {
        stop();
        reject(
          new Error(
            `Render window timed out after ${warmed} warmup/settling frames and ${completed} measured frames`,
          ),
        );
      }, WINDOW_TIMEOUT_MS);
      const onContextLost = engine.onContextLostObservable.add(() => {
        stop();
        reject(new Error('Graphics context lost during the firelight render window'));
      });
      const beforeRender = scene.onBeforeRenderObservable.add(() => {
        try {
          if (warmed < WARMUP_FRAMES) {
            effects.update(alternating && warmed % 2 === 0 ? reverse : forward, 0, false, casters);
            return;
          }
          if (warmed === WARMUP_FRAMES) return;
          const updateStartedAt = performance.now();
          const inputs = alternating && completed % 2 === 0 ? reverse : forward;
          effects.update(inputs, 0, false, casters);
          updates.push(performance.now() - updateStartedAt);
          const current = findLights();
          if (
            current.length !== 2 ||
            !current.includes(fixed) ||
            !current.includes(changing) ||
            changing.name !==
              `${FIRE_PREFIX}${inputs === reverse ? 'qualification-2' : 'qualification-1'}` ||
            fixed.name !== `${FIRE_PREFIX}qualification-0` ||
            slots.some((light, index) => light.getShadowGenerator()?.getShadowMap() !== maps[index])
          )
            throw new Error(`Light or cube-map identity changed on frame ${completed + 1}`);
          if (changing.name !== previousAlias) handoffCount += 1;
          previousAlias = changing.name;
        } catch (error) {
          stop();
          reject(error);
        }
      });
      const afterRender = scene.onAfterRenderObservable.add(() => {
        const renderedAt = performance.now();
        if (warmed <= WARMUP_FRAMES) {
          warmed += 1;
          if (warmed === WARMUP_FRAMES + 1) {
            // Scene diagnostics account for the current frame after this callback returns.
            queueMicrotask(() => diagnostics.reset());
            cubeFacesByLight.fixed = 0;
            cubeFacesByLight.reassigned = 0;
            directionalShadowRenders = 0;
            lastTimestamp = renderedAt;
          }
          return;
        }
        frames.push(renderedAt - lastTimestamp);
        lastTimestamp = renderedAt;
        completed += 1;
        if (completed !== HANDOFF_FRAMES) return;
        stop();
        resolve();
      });
    });
    const render = diagnostics.snapshot();
    if (handoffCount !== (alternating ? HANDOFF_FRAMES : 0))
      throw new Error(`Observed ${handoffCount} handoffs`);
    if (registrations.added !== 2 || registrations.removed !== 0)
      throw new Error(`Unexpected lights before cleanup: ${JSON.stringify(registrations)}`);
    const expectedReassignedFaces = shadowed && alternating ? HANDOFF_FRAMES * 6 : 0;
    if (cubeFacesByLight.fixed !== 0 || cubeFacesByLight.reassigned !== expectedReassignedFaces)
      throw new Error(`Unexpected cube faces: ${JSON.stringify(cubeFacesByLight)}`);
    if (directionalShadowRenders !== 0)
      throw new Error(`Unexpected directional shadow redraws: ${directionalShadowRenders}`);
    effects.dispose();
    if (
      findLights().length ||
      Number(registrations.removed) !== 2 ||
      maps.some((map) => map && scene.textures.includes(map))
    )
      throw new Error('Fire lights or maps survived cleanup');
    return {
      handoffCount,
      registrations,
      cubeFaces: cubeFacesByLight.fixed + cubeFacesByLight.reassigned,
      cubeFacesByLight,
      directionalShadowRenders,
      geometry: { flameCount: forward.length, casters: casters?.length ?? 0 },
      frame: summarize(frames),
      update: summarize(updates),
      render,
      graphics: {
        backend: engine.isWebGPU ? 'WebGPU' : 'WebGL 2',
        info: engine.getInfo(),
        width: canvas.width,
        height: canvas.height,
      },
    };
  } finally {
    effects.dispose();
    scene.onNewLightAddedObservable.remove(onAdded);
    scene.onLightRemovedObservable.remove(onRemoved);
    directional.onAfterRenderObservable.remove(onDirectionalRender);
  }
}
