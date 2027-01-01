import { readFile } from 'node:fs/promises';
import { Mesh, NullEngine, Scene, type Node, type RenderTargetTexture } from '@babylonjs/core';
import { describe, expect, it, vi } from 'vitest';
import {
  RigidShieldBatches,
  type RigidShieldHandle,
} from '../../src/battlefield/rigidShieldBatches.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

type Faction = 'reed' | 'hill';

async function instantiateLowSkin(scene: Scene, faction: Faction) {
  const bytes = await readFile(
    new URL(
      `../../public/assets/${faction === 'reed' ? 'green' : 'red'}-pike-low.glb`,
      import.meta.url,
    ),
  );
  const container = await loadWarriorContainer(bytes, scene);
  const instance = container.instantiateModelsToScene((name) => `${faction}-1-${name}`, false);
  const meshes = instance.rootNodes
    .flatMap((node) => [node, ...node.getDescendants(false)])
    .filter((node): node is Mesh => node instanceof Mesh);
  return { instance, meshes };
}

function item(handle: RigidShieldHandle, kind: 'shield' | 'spear') {
  const result = handle.items.find((candidate) => candidate.descriptor.kind === kind);
  if (!result) throw new Error(`The ${kind} handle was not attached.`);
  return result;
}

function belongsTo(mesh: Mesh, source: 'Shield' | 'Spear'): boolean {
  for (let node: Node | null = mesh; node; node = node.parent) {
    const separator = Math.max(node.name.lastIndexOf('-'), node.name.lastIndexOf('.'));
    const name = separator < 0 ? node.name : node.name.slice(separator + 1);
    if (name === source) return true;
  }
  return false;
}

describe('rigid shield and spear batches', () => {
  it('eagerly reconciles every WebGPU frame', () => {
    const batches = new RigidShieldBatches(true, null);

    batches.update();
    batches.update();
    expect(batches.snapshot()).toMatchObject({
      mode: 'active',
      reconciliations: 2,
      items: {
        shield: { batchMeshes: 0, instances: 0, hiddenProxies: 0 },
        spear: { batchMeshes: 0, instances: 0, hiddenProxies: 0 },
      },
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
    expect(batches.snapshot()).toEqual({
      mode: 'fallback',
      reason: 'expected 1 Shield primitives, found 0',
      factions: 0,
      batchMeshes: 0,
      instances: 0,
      hiddenProxies: 0,
      reconciliations: 0,
    });
    expect(shadowMap.getCustomRenderList).toBe(previousRenderList);
    expect(refreshes).toBe(1);
    batches.dispose();
  });

  it('does not hide validated Shield proxies when Spear validation fails', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const batches = new RigidShieldBatches(true, null);
    try {
      const { instance, meshes } = await instantiateLowSkin(scene, 'reed');
      const shields = meshes.filter((mesh) => belongsTo(mesh, 'Shield'));
      const originalVisibility = shields.map((mesh) => mesh.visibility);

      expect(
        batches.attach('reed', {
          skeletons: instance.skeletons,
          meshes: meshes.filter((mesh) => !belongsTo(mesh, 'Spear')),
        }),
      ).toBeUndefined();
      expect(batches.snapshot()).toEqual({
        mode: 'fallback',
        reason: 'expected 1 Spear primitives, found 0',
        factions: 0,
        batchMeshes: 0,
        instances: 0,
        hiddenProxies: 0,
        reconciliations: 0,
      });
      expect(shields.map((mesh) => mesh.visibility)).toEqual(originalVisibility);
    } finally {
      batches.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it.each(['reed', 'hill'] as const)(
    'activates and stows the %s Spear without changing shield compatibility counters',
    async (faction) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      const batches = new RigidShieldBatches(true, null);
      try {
        const { instance, meshes } = await instantiateLowSkin(scene, faction);
        const sourceProxies = meshes.filter(
          (mesh) => belongsTo(mesh, 'Shield') || belongsTo(mesh, 'Spear'),
        );
        for (const proxy of sourceProxies) proxy.isPickable = true;
        const handle = batches.attach(faction, { skeletons: instance.skeletons, meshes });
        if (!handle) throw new Error(`The rigid items did not batch: ${batches.snapshot().reason}`);

        batches.update();
        expect(batches.snapshot()).toEqual({
          mode: 'active',
          factions: 1,
          batchMeshes: 1,
          instances: 1,
          hiddenProxies: 1,
          items: {
            shield: { batchMeshes: 1, instances: 1, hiddenProxies: 1 },
            spear: { batchMeshes: 1, instances: 1, hiddenProxies: 1 },
          },
          reconciliations: 1,
        });
        const attachedProxies = handle.items.flatMap((entry) => entry.proxies);
        expect(attachedProxies).toHaveLength(2);
        expect(new Set(attachedProxies)).toEqual(new Set(sourceProxies));
        expect(sourceProxies.every((proxy) => proxy.visibility === 0 && proxy.isPickable)).toBe(
          true,
        );

        const spear = item(handle, 'spear');
        for (const proxy of spear.proxies) proxy.setEnabled(false);
        batches.update();
        expect(batches.snapshot()).toMatchObject({
          factions: 1,
          batchMeshes: 1,
          instances: 1,
          hiddenProxies: 1,
          items: {
            shield: { instances: 1 },
            spear: { instances: 0, hiddenProxies: 1 },
          },
        });

        for (const proxy of spear.proxies) proxy.setEnabled(true);
        batches.update();
        expect(batches.snapshot().items?.spear.instances).toBe(1);
      } finally {
        batches.dispose();
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('restores both source items and the shadow callback after a Spear upload fails', async () => {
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
      const { instance, meshes } = await instantiateLowSkin(scene, 'reed');
      const handle = batches.attach('reed', { skeletons: instance.skeletons, meshes });
      if (!handle) throw new Error(`The rigid items did not batch: ${batches.snapshot().reason}`);
      batches.update();
      expect(batches.snapshot()).toMatchObject({
        mode: 'active',
        instances: 1,
        hiddenProxies: 1,
        items: { spear: { instances: 1, hiddenProxies: 1 } },
      });

      const proxies = handle.items.flatMap((entry) => [...entry.proxies]);
      expect(proxies.map((proxy) => proxy.visibility)).toEqual([0, 0]);
      const batchMeshes = shadowMap.getCustomRenderList?.(0, proxies, proxies.length);
      expect(batchMeshes).toHaveLength(2);
      const spearBatch = batchMeshes?.find((mesh) => mesh.name.includes('rigid-spear-batch'));
      if (!(spearBatch instanceof Mesh))
        throw new Error('The active Spear did not cast a batched shadow.');
      vi.spyOn(spearBatch, 'thinInstanceBufferUpdated').mockImplementationOnce(() => {
        throw new Error('test spear upload failure');
      });

      batches.update();
      expect(batches.snapshot()).toMatchObject({
        mode: 'fallback',
        reason: 'test spear upload failure',
        batchMeshes: 1,
        instances: 0,
        hiddenProxies: 0,
      });
      expect(batches.snapshot()).not.toHaveProperty('items');
      for (const entry of handle.items) {
        expect(entry.proxies.map((proxy) => proxy.visibility)).toEqual(entry.originalVisibility);
      }
      for (const batch of batchMeshes ?? []) {
        if (!(batch instanceof Mesh))
          throw new Error('Expected a batched mesh in the shadow list.');
        expect(batch.isVisible).toBe(false);
        expect(batch.thinInstanceCount).toBe(0);
      }
      expect(shadowMap.getCustomRenderList).toBe(previousRenderList);
      expect(refresh).toHaveBeenCalledOnce();
    } finally {
      batches.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('uses the global fallback if context restoration fails for either item', async () => {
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
      const { instance, meshes } = await instantiateLowSkin(scene, 'hill');
      const handle = batches.attach('hill', { skeletons: instance.skeletons, meshes });
      if (!handle) throw new Error(`The rigid items did not batch: ${batches.snapshot().reason}`);
      batches.update();
      const proxies = handle.items.flatMap((entry) => [...entry.proxies]);
      const batchMeshes = shadowMap.getCustomRenderList?.(0, proxies, proxies.length);
      const spearBatch = batchMeshes?.find((mesh) => mesh.name.includes('rigid-spear-batch'));
      if (!(spearBatch instanceof Mesh)) throw new Error('The Spear batch was not created.');
      vi.spyOn(spearBatch, 'thinInstanceSetBuffer').mockImplementationOnce(() => {
        throw new Error('test context restore failure');
      });

      batches.contextRestored();
      expect(batches.snapshot()).toMatchObject({
        mode: 'fallback',
        reason: 'test context restore failure',
        instances: 0,
        hiddenProxies: 0,
      });
      expect(proxies.map((proxy) => proxy.visibility)).toEqual(
        handle.items.flatMap((entry) => [...entry.originalVisibility]),
      );
      expect(shadowMap.getCustomRenderList).toBe(previousRenderList);
      expect(refresh).toHaveBeenCalledOnce();
    } finally {
      batches.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('deliberately leaves WebGL on the original shield path and snapshot shape', () => {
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
