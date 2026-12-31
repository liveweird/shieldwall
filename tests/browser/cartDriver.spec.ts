import { expect, test, type Page } from '@playwright/test';

const assetTimeout = { timeout: 60_000 };
const driverAssets = /^\/assets\/cart-driver(?:-low)?\.glb$/;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const harness = (page: Page) => page.getByRole('status', { name: 'Draft harness status' });
const animal = (page: Page) => page.getByRole('status', { name: 'Observed animal status' });

test.use({ viewport: { width: 864, height: 620 } });

async function openDrill(page: Page, profile: 'cart-v1' | 'carriage-v1') {
  await page.goto(
    `/?mode=command&arena=draft-transport&draft-profile=${profile}&draft-load=empty&draft-layout=lane&renderer=webgl`,
  );
  await expect(button(page, 'Overlook')).toBeEnabled(assetTimeout);
}

async function hitch(page: Page) {
  await button(page, 'Harness horse').click();
  await button(page, '1×').click();
  await expect(harness(page)).toHaveAttribute('data-harness-phase', 'harnessed', assetTimeout);
  await button(page, 'Pause').click();
}

async function inspectHorse(page: Page) {
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption('draft-horse-1');
}

async function driverState(page: Page) {
  return page.evaluate(async () => {
    const url = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((name) => new URL(name).pathname.endsWith('/@babylonjs_core.js'));
    if (!url) return;
    const { EngineStore, Vector3 } = (await import(url)) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    const driver = scene?.getTransformNodeByName('figure-reed-driver-1');
    const live = driver?.getChildMeshes().filter((mesh) => mesh.isEnabled() && mesh.isVisible);
    if (!live?.length || !scene) return;
    const fitted = live.some((mesh) => mesh.material?.name === 'CartDriver');
    const detail = live.some((mesh) => mesh.name.startsWith('own-reed-driver-1-high-'))
      ? 'high'
      : 'low';
    const reins: number[] = [];
    for (const side of ['L', 'R']) {
      const rein = scene.getMeshByName(`cart-driving-rein-reed-driver-1-${side}`);
      const hand = scene.getTransformNodeByName(`own-reed-driver-1-${detail}-Hand.${side}`);
      const vertices = rein?.getVerticesData('position');
      if (!rein?.isEnabled() || !hand || !vertices) continue;
      const grip = hand.computeWorldMatrix(true).getTranslation();
      // The strands are narrow tubes. Measure their nearest surface point to each grip.
      let nearest = Infinity;
      const point = Vector3.Zero();
      const world = rein.computeWorldMatrix(true);
      for (let i = 0; i < vertices.length; i += 3) {
        Vector3.FromArrayToRef(vertices, i, point);
        Vector3.TransformCoordinatesToRef(point, world, point);
        nearest = Math.min(nearest, Vector3.Distance(point, grip));
      }
      reins.push(nearest);
    }
    const gear = new Set(
      driver?.getDescendants().flatMap((node) => {
        const role = /-(Shield|Spear)$/.exec(node.name)?.[1];
        return role && node.isEnabled() ? [role] : [];
      }),
    ).size;
    return {
      fitted,
      detail,
      gear,
      reins: reins.length,
      reinGap: reins.length === 2 ? Math.max(...reins) : null,
    };
  });
}

async function expectSeatedDriver(page: Page, detail: 'high' | 'low') {
  await expect
    .poll(() => driverState(page), assetTimeout)
    .toMatchObject({ fitted: true, detail, gear: 0, reins: 2 });
  await expect
    .poll(async () => (await driverState(page))?.reinGap ?? Infinity, assetTimeout)
    .toBeLessThan(0.012);
}

for (const profile of ['cart-v1', 'carriage-v1'] as const) {
  test(`loads the seated driver for ${profile} at both distances and restores infantry after release`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const requested = new Set<string>();
    const errors: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (driverAssets.test(path)) requested.add(path);
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await openDrill(page, profile);
    await button(page, 'Overlook').click();
    await expect
      .poll(() => driverState(page), assetTimeout)
      .toMatchObject({ fitted: false, reins: 0 });
    expect(requested.size).toBe(0);
    await hitch(page);
    await expectSeatedDriver(page, 'low');

    const tick = await animal(page).getAttribute('data-animal-observed-tick');
    expect(tick).not.toBeNull();
    await inspectHorse(page);
    await expectSeatedDriver(page, 'high');
    await expect(animal(page)).toHaveAttribute('data-animal-observed-tick', tick!);
    expect(requested).toEqual(new Set(['/assets/cart-driver.glb', '/assets/cart-driver-low.glb']));

    await button(page, 'Drive to marker').click();
    await button(page, '1×').click();
    await expect(animal(page)).toHaveAttribute('data-animal-activity', 'pulling', assetTimeout);
    await expectSeatedDriver(page, 'high');
    await button(page, 'Hold position').click();
    await expect(animal(page)).toHaveAttribute('data-animal-gait', 'stand', assetTimeout);
    await button(page, 'Unharness').click();
    await expect(harness(page)).toHaveAttribute('data-harness-phase', 'separate', assetTimeout);
    await expect
      .poll(() => driverState(page), assetTimeout)
      .toMatchObject({ fitted: false, gear: 2, reins: 0 });
    expect(errors).toEqual([]);
  });
}

test('falls back to the standard seated driver when both fitted models fail', async ({ page }) => {
  test.setTimeout(150_000);
  const failed = new Set<string>();
  await page.route(
    (url) => driverAssets.test(url.pathname),
    async (route) => {
      failed.add(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 404 });
    },
  );
  await openDrill(page, 'cart-v1');
  await button(page, 'Overlook').click();
  await hitch(page);
  await expect.poll(() => failed.has('/assets/cart-driver-low.glb'), assetTimeout).toBe(true);
  await inspectHorse(page);
  await expect.poll(() => failed.has('/assets/cart-driver.glb'), assetTimeout).toBe(true);
  await expect
    .poll(() => driverState(page), assetTimeout)
    .toMatchObject({ fitted: false, detail: 'high', gear: 0, reins: 2 });
});
