import { readFile } from 'node:fs/promises';
import { Mesh, NullEngine, Scene, type RenderTargetTexture } from '@babylonjs/core';
import { describe, expect, it, vi } from 'vitest';
import { RigidShieldBatches } from '../../src/battlefield/rigidShieldBatches.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

describe('rigid shield batches', () => {
  it('eagerly reconciles every WebGPU frame', () => {
    const batches = new RigidShieldBatches(true, null);

    batches.update();
    batches.update();
    expect(batches.snapshot()).toMatchObject({
      mode: 'active',
      reconciliations: 2,
    });
    batches.resetQualification();
    expect(batches.snapshot().reconciliations).toBe(0);
    batches.dispose();
  });

  it('falls back before changing proxies when asset validation fails', () => {
    let refreshes = 0;
    const previousRenderList = () => null;
    const shadowMap = {
      getCustomRenderList: previousRenderList,
      resetRefreshCounter: () => {
        refreshes += 1;
      },
    } as unknown as RenderTargetTexture;
    const batches = new RigidShieldBatches(true, shadowMap);

    expect(shadowMap.getCustomRenderList).not.toBe(previousRenderList);
    expect(batches.attach('reed', { skeletons: [], meshes: [] })).toBeUndefined();
    expect(batches.snapshot()).toMatchObject({
      mode: 'fallback',
      reason: 'expected 4 Shield primitives, found 0',
      factions: 0,
      batchMeshes: 0,
      instances: 0,
      hiddenProxies: 0,
    });
    expect(shadowMap.getCustomRenderList).toBe(previousRenderList);
    expect(refreshes).toBe(1);
    batches.dispose();
  });

  it('restores attached source shields after a failed batch upload', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const previousRenderList = () => null;
    const refresh = vi.fn();
    const shadowMap = {
      getCustomRenderList: previousRenderList,
      resetRefreshCounter: refresh,
    } as unknown as RenderTargetTexture;
    const batches = new RigidShieldBatches(true, shadowMap);
    try {
      const bytes = await readFile(
        new URL('../../public/assets/warrior-reed-low.glb', import.meta.url),
      );
      const container = await loadWarriorContainer(bytes, scene);
      const instance = container.instantiateModelsToScene((name) => `reed-1-${name}`, false);
      const meshes = instance.rootNodes
        .flatMap((node) => [node, ...node.getDescendants(false)])
        .filter((node): node is Mesh => node instanceof Mesh);
      const handle = batches.attach('reed', { skeletons: instance.skeletons, meshes });
      if (!handle) throw new Error(`The owned shield did not batch: ${batches.snapshot().reason}`);
      batches.update();
      expect(batches.snapshot()).toMatchObject({
        mode: 'active',
        instances: 1,
        hiddenProxies: 4,
      });
      expect(handle.proxies.map((proxy) => proxy.visibility)).toEqual([0, 0, 0, 0]);

      const batchMeshes = shadowMap.getCustomRenderList?.(
        0,
        [...handle.proxies],
        handle.proxies.length,
      );
      expect(batchMeshes).toHaveLength(4);
      const batch = batchMeshes?.[0];
      if (!(batch instanceof Mesh))
        throw new Error('The active shield did not cast a batched shadow.');
      expect(handle.proxies).not.toContain(batch);
      vi.spyOn(batch, 'thinInstanceBufferUpdated').mockImplementationOnce(() => {
        throw new Error('test upload failure');
      });

      batches.update();
      expect(batches.snapshot()).toMatchObject({
        mode: 'fallback',
        reason: 'test upload failure',
        instances: 0,
        hiddenProxies: 0,
      });
      expect(handle.proxies.map((proxy) => proxy.visibility)).toEqual(handle.originalVisibility);
      expect(batch.isVisible).toBe(false);
      expect(batch.thinInstanceCount).toBe(0);
      expect(shadowMap.getCustomRenderList).toBe(previousRenderList);
      expect(refresh).toHaveBeenCalledOnce();
    } finally {
      batches.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('deliberately leaves WebGL on the original shield path', () => {
    const batches = new RigidShieldBatches(false, null);

    batches.update();
    expect(batches.snapshot()).toEqual({
      mode: 'disabled',
      reason: 'webgpu-only',
      factions: 0,
      batchMeshes: 0,
      instances: 0,
      hiddenProxies: 0,
      reconciliations: 0,
    });
    batches.dispose();
  });
});
