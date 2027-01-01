import type { Page } from '@playwright/test';

export function trackWarriorMeshResources(page: Page) {
  // The development build can load the shared renderer after Chrome's default 250 entries.
  return page.addInitScript(() => performance.setResourceTimingBufferSize(1_500));
}

export async function visibleWarriorMeshes(page: Page, entityId: string, names: string[]) {
  return page.evaluate(
    async ({ entityId, names }) => {
      const source = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
      if (!source) return null;
      const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
      const figure = EngineStore.LastCreatedScene?.getTransformNodeByName(`figure-${entityId}`);
      if (!figure) return null;
      const meshes = figure
        .getChildMeshes()
        .filter((mesh) => mesh.isEnabled() && mesh.isVisible && mesh.getTotalVertices() > 0);
      return names.filter((name) =>
        meshes.some((mesh) => {
          for (let node: import('@babylonjs/core').Node | null = mesh; node; node = node.parent) {
            if (node.name.endsWith(`-${name}`)) return true;
          }
          return false;
        }),
      );
    },
    { entityId, names },
  );
}
