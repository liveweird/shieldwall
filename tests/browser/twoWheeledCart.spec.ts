import { expect, test, type Page } from '@playwright/test';

const cartAssets = /\/assets\/two-wheeled-cart(?:-low)?\.glb$/;
const assetTimeout = { timeout: 60_000 };

test.use({ viewport: { width: 864, height: 620 } });

function overlook(page: Page) {
  return page.getByRole('button', { name: 'Overlook', exact: true });
}

function harnessStatus(page: Page) {
  return page.getByRole('status', { name: 'Draft harness status' });
}

async function openDrill(page: Page, profile: 'cart-v1' | 'carriage-v1', layout = 'lane') {
  await page.goto(
    `/?mode=command&arena=draft-transport&draft-profile=${profile}&draft-load=loaded&draft-layout=${layout}&renderer=webgl`,
  );
  await expect(overlook(page)).toBeEnabled(assetTimeout);
}

async function inspectHorse(page: Page) {
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption('draft-horse-1');
}

async function cartState(page: Page) {
  return page.evaluate(async () => {
    const url = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((name) => new URL(name).pathname.endsWith('/@babylonjs_core.js'));
    if (!url) return;
    const { EngineStore, Vector3 } = (await import(url)) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    const root = scene?.getTransformNodeByName('vehicle-draft-vehicle-1');
    const horse = scene?.getTransformNodeByName('animal-draft-horse-1');
    const driver = scene?.getTransformNodeByName('figure-reed-driver-1');
    if (!root || !horse) return;

    const live = root.getChildMeshes().filter((mesh) => mesh.isEnabled() && mesh.isVisible);
    const fitted = live.filter((mesh) => mesh.name.startsWith(root.name + '-cart-'));
    const body = fitted.find((mesh) => mesh.name.endsWith('-CartBody'));
    const wheels = fitted.filter((mesh) => /-Wheel\.[LR]$/.test(mesh.name));
    const horseWorld = horse.computeWorldMatrix(true);
    const hitchErrors = ['L', 'R'].flatMap((side) => {
      const shaft = fitted.find((mesh) => mesh.name.endsWith('-Shaft.' + side));
      if (!shaft) return [];
      const end = Vector3.TransformCoordinates(
        new Vector3(0, 0, 1),
        shaft.computeWorldMatrix(true),
      );
      const tug = Vector3.TransformCoordinates(
        new Vector3(side === 'L' ? 0.315 : -0.315, 0.94, 0.015),
        horseWorld,
      );
      return [Vector3.Distance(end, tug)];
    });

    return {
      detail: body ? (body.name.includes('-cart-high-') ? 'high' : 'low') : 'stock',
      fittedCount: fitted.length,
      stockBed: live.some((mesh) => mesh.name === root.name + '-bed'),
      cargo: live.filter((mesh) => mesh.name.startsWith(root.name + '-cargo-')).length,
      pickable: live.filter((mesh) => mesh.isPickable).length,
      bodyVisibility: body?.visibility,
      reins: ['L', 'R'].filter((side) =>
        scene?.getMeshByName('cart-driving-rein-reed-driver-1-' + side)?.isEnabled(),
      ).length,
      driverGear: driver
        ?.getDescendants()
        .filter((node) => /-(?:Shield|Spear)$/.test(node.name) && node.isEnabled()).length,
      wheelAngles: wheels.map((mesh) => mesh.rotation.x),
      maximumHitchError: hitchErrors.length === 2 ? Math.max(...hitchErrors) : undefined,
    };
  });
}

async function expectCart(page: Page, detail: 'high' | 'low') {
  await expect
    .poll(() => cartState(page), assetTimeout)
    .toMatchObject({
      detail,
      fittedCount: 5,
      stockBed: false,
      cargo: 2,
      pickable: 0,
    });
}

test('loads both cart details while paused and rolls both wheels after hitching', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openDrill(page, 'cart-v1');
  await overlook(page).click();
  await expectCart(page, 'low');

  const animalStatus = page.getByRole('status', { name: 'Observed animal status' });
  const pausedTick = await animalStatus.getAttribute('data-animal-observed-tick');
  expect(pausedTick).not.toBeNull();
  await inspectHorse(page);
  await expectCart(page, 'high');
  await expect(animalStatus).toHaveAttribute('data-animal-observed-tick', pausedTick!);

  const parked = await cartState(page);
  expect(parked?.maximumHitchError).toBeGreaterThan(0.1);
  await page.getByRole('button', { name: 'Harness horse', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(harnessStatus(page)).toHaveAttribute('data-harness-phase', 'harnessed');
  await expect.poll(async () => (await cartState(page))?.maximumHitchError).toBeLessThan(0.04);
  await expect.poll(() => cartState(page)).toMatchObject({ reins: 2, driverGear: 0 });
  const hitched = await cartState(page);
  expect(hitched?.wheelAngles).toHaveLength(2);

  await page.getByRole('button', { name: 'Drive to marker', exact: true }).click();
  await expect(animalStatus).toHaveAttribute('data-animal-activity', 'pulling');
  await expect
    .poll(async () => {
      const current = await cartState(page);
      if (current?.wheelAngles.length !== 2 || !hitched) return 0;
      return Math.min(
        ...current.wheelAngles.map((angle, index) => Math.abs(angle - hitched.wheelAngles[index])),
      );
    })
    .toBeGreaterThan(0.12);

  await page.getByRole('button', { name: 'Hold position', exact: true }).click();
  await expect(animalStatus).toHaveAttribute('data-animal-gait', 'stand');
  await page.getByRole('button', { name: 'Unharness', exact: true }).click();
  await expect(harnessStatus(page)).toHaveAttribute('data-harness-phase', 'separate');
  await expect.poll(async () => (await cartState(page))?.maximumHitchError).toBeGreaterThan(0.1);
  await expect.poll(async () => (await cartState(page))?.reins).toBe(0);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await overlook(page).click();
  await expectCart(page, 'low');
  expect(errors).toEqual([]);
});

test('draws the stock cart and its cargo if both fitted models fail to load', async ({ page }) => {
  test.setTimeout(150_000);
  const failed = new Set<string>();
  await page.route(cartAssets, async (route) => {
    failed.add(new URL(route.request().url()).pathname);
    await route.fulfill({ status: 404 });
  });
  await openDrill(page, 'cart-v1');
  await overlook(page).click();
  await expect.poll(() => failed.has('/assets/two-wheeled-cart-low.glb'), assetTimeout).toBe(true);
  await inspectHorse(page);
  await expect.poll(() => failed.has('/assets/two-wheeled-cart.glb'), assetTimeout).toBe(true);
  await expect
    .poll(() => cartState(page), assetTimeout)
    .toMatchObject({
      detail: 'stock',
      fittedCount: 0,
      stockBed: true,
      cargo: 2,
      pickable: 0,
    });
});

test('keeps the carriage on its own meshes at both camera distances', async ({ page }) => {
  test.setTimeout(150_000);
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (cartAssets.test(path)) requests.push(path);
  });
  await openDrill(page, 'carriage-v1');
  await overlook(page).click();
  await expect
    .poll(() => cartState(page), assetTimeout)
    .toMatchObject({
      detail: 'stock',
      fittedCount: 0,
      stockBed: true,
      cargo: 2,
    });
  await inspectHorse(page);
  await expect(page.getByRole('status', { name: 'Observed animal status' })).toHaveAttribute(
    'data-animal-horse-detail',
    'high',
    assetTimeout,
  );
  expect(await cartState(page)).toMatchObject({ detail: 'stock', fittedCount: 0, stockBed: true });
  expect(requests).toEqual([]);
});

test('shows damage on the fitted cart and retains the observed cargo', async ({ page }) => {
  test.setTimeout(150_000);
  await openDrill(page, 'cart-v1', 'fire');
  await inspectHorse(page);
  await expectCart(page, 'high');
  const condition = page.getByRole('status', { name: 'Vehicle condition' });
  await expect(condition).toHaveAttribute('data-vehicle-status', 'intact');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(condition).toHaveAttribute('data-vehicle-status', 'destroyed', assetTimeout);
  await expect
    .poll(() => cartState(page), assetTimeout)
    .toMatchObject({
      detail: 'high',
      fittedCount: 5,
      cargo: 2,
      bodyVisibility: 0.58,
    });
});
