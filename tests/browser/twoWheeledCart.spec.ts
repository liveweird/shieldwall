import { expect, test, type Page } from './battlefieldTest.js';

const draftVehicles = [
  {
    label: 'cart',
    profile: 'cart-v1',
    asset: 'two-wheeled-cart',
    body: 'CartBody',
    wheels: ['Wheel.L', 'Wheel.R'],
  },
  {
    label: 'carriage',
    profile: 'carriage-v1',
    asset: 'four-wheeled-carriage',
    body: 'CarriageBody',
    wheels: ['Wheel.Front.L', 'Wheel.Front.R', 'Wheel.Rear.L', 'Wheel.Rear.R'],
  },
] as const;
type DraftVehicle = (typeof draftVehicles)[number];

function assetUrl(vehicle: DraftVehicle, detail: 'high' | 'low') {
  return `/assets/${vehicle.asset}${detail === 'low' ? '-low' : ''}.glb`;
}

function isVehicleAsset(path: string) {
  return draftVehicles.some(
    (vehicle) => path === assetUrl(vehicle, 'low') || path === assetUrl(vehicle, 'high'),
  );
}
const assetTimeout = { timeout: 60_000 };

test.use({ viewport: { width: 864, height: 620 } });

function overlook(page: Page) {
  return page.getByRole('button', { name: 'Overlook', exact: true });
}

function harnessStatus(page: Page) {
  return page.getByRole('status', { name: 'Draft harness status' });
}

async function openDrill(page: Page, profile: DraftVehicle['profile'], layout = 'lane') {
  await page.goto(
    `/?mode=command&arena=draft-transport&draft-profile=${profile}&draft-load=loaded&draft-layout=${layout}&renderer=webgl`,
  );
  await expect(overlook(page)).toBeEnabled(assetTimeout);
}

async function inspectHorse(page: Page) {
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption('draft-horse-1');
}

async function vehicleState(page: Page, vehicle: DraftVehicle) {
  return page.evaluate(async ({ label, body: bodyName, wheels: wheelNames }) => {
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
    const fitted = live.filter((mesh) => mesh.name.startsWith(root.name + '-' + label + '-'));
    const body = fitted.find((mesh) => mesh.name.endsWith('-' + bodyName));
    const wheels = wheelNames.flatMap((name) => {
      const wheel = fitted.find((mesh) => mesh.name.endsWith('-' + name));
      return wheel ? [wheel] : [];
    });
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
      detail: body ? (body.name.includes('-' + label + '-high-') ? 'high' : 'low') : 'stock',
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
  }, vehicle);
}

async function expectVehicle(page: Page, vehicle: DraftVehicle, detail: 'high' | 'low') {
  const wheelCount = vehicle.wheels.length;
  await expect
    .poll(() => vehicleState(page, vehicle), assetTimeout)
    .toMatchObject({
      detail,
      fittedCount: wheelCount + 3,
      stockBed: false,
      cargo: 2,
      pickable: 0,
    });
}

for (const vehicle of draftVehicles) {
  const wheelCount = vehicle.wheels.length;
  test(`loads only ${vehicle.label} assets while paused and rolls all ${wheelCount} wheels after hitching`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    const assetRequests = new Set<string>();
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (isVehicleAsset(path)) assetRequests.add(path);
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await openDrill(page, vehicle.profile);
    await overlook(page).click();
    await expectVehicle(page, vehicle, 'low');

    const animalStatus = page.getByRole('status', { name: 'Observed animal status' });
    const pausedTick = await animalStatus.getAttribute('data-animal-observed-tick');
    expect(pausedTick).not.toBeNull();
    await inspectHorse(page);
    await expectVehicle(page, vehicle, 'high');
    await expect(animalStatus).toHaveAttribute('data-animal-observed-tick', pausedTick!);

    const parked = await vehicleState(page, vehicle);
    expect(parked?.maximumHitchError).toBeGreaterThan(0.1);
    await page.getByRole('button', { name: 'Harness horse', exact: true }).click();
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(harnessStatus(page)).toHaveAttribute('data-harness-phase', 'harnessed');
    await expect
      .poll(async () => (await vehicleState(page, vehicle))?.maximumHitchError)
      .toBeLessThan(0.04);
    await expect.poll(() => vehicleState(page, vehicle)).toMatchObject({ reins: 2, driverGear: 0 });
    const hitched = await vehicleState(page, vehicle);
    expect(hitched?.wheelAngles).toHaveLength(wheelCount);

    await page.getByLabel('Destination X').fill('0');
    await page.getByLabel('Destination Z').fill('-10');
    await page.getByRole('button', { name: 'Issue move', exact: true }).click();
    await expect(animalStatus).toHaveAttribute('data-animal-activity', 'pulling');
    await expect
      .poll(async () => {
        const current = await vehicleState(page, vehicle);
        if (current?.wheelAngles.length !== wheelCount || !hitched) return 0;
        return Math.min(
          ...current.wheelAngles.map((angle, index) =>
            Math.abs(angle - hitched.wheelAngles[index]),
          ),
        );
      })
      .toBeGreaterThan(0.12);

    await page.getByRole('button', { name: 'Hold position', exact: true }).click();
    await expect(animalStatus).toHaveAttribute('data-animal-gait', 'stand');
    await page.getByRole('button', { name: 'Unharness', exact: true }).click();
    await expect(harnessStatus(page)).toHaveAttribute('data-harness-phase', 'separate');
    await expect
      .poll(async () => (await vehicleState(page, vehicle))?.maximumHitchError)
      .toBeGreaterThan(0.1);
    await expect.poll(async () => (await vehicleState(page, vehicle))?.reins).toBe(0);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await overlook(page).click();
    await expectVehicle(page, vehicle, 'low');
    expect(assetRequests).toEqual(new Set([assetUrl(vehicle, 'low'), assetUrl(vehicle, 'high')]));
    expect(errors).toEqual([]);
  });

  test(`draws the stock ${vehicle.label} and its cargo if both fitted models fail to load`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const failed = new Set<string>();
    await page.route(
      (url) =>
        url.pathname === assetUrl(vehicle, 'low') || url.pathname === assetUrl(vehicle, 'high'),
      async (route) => {
        failed.add(new URL(route.request().url()).pathname);
        await route.fulfill({ status: 404 });
      },
    );
    await openDrill(page, vehicle.profile);
    await overlook(page).click();
    await expect.poll(() => failed.has(assetUrl(vehicle, 'low')), assetTimeout).toBe(true);
    await inspectHorse(page);
    await expect.poll(() => failed.has(assetUrl(vehicle, 'high')), assetTimeout).toBe(true);
    await expect
      .poll(() => vehicleState(page, vehicle), assetTimeout)
      .toMatchObject({
        detail: 'stock',
        fittedCount: 0,
        stockBed: true,
        cargo: 2,
        pickable: 0,
      });
  });

  test(`shows ${vehicle.label} destruction and retains the observed cargo`, async ({ page }) => {
    test.setTimeout(180_000);
    await openDrill(page, vehicle.profile, 'fire');
    await inspectHorse(page);
    await expectVehicle(page, vehicle, 'high');
    const condition = page.getByRole('status', { name: 'Vehicle condition' });
    await expect(condition).toHaveAttribute('data-vehicle-status', 'intact');
    await page.getByRole('button', { name: '4×', exact: true }).click();
    // In the carriage drill the driver drops before the wagon is destroyed,
    // so the panel can close while the visible vehicle remains on the battlefield.
    if (vehicle.profile === 'cart-v1')
      await expect(condition).toHaveAttribute('data-vehicle-status', 'destroyed', assetTimeout);
    await expect
      .poll(() => vehicleState(page, vehicle), { timeout: 110_000 })
      .toMatchObject({
        detail: vehicle.profile === 'cart-v1' ? 'high' : expect.stringMatching(/^(high|low)$/),
        fittedCount: wheelCount + 3,
        cargo: 2,
        bodyVisibility: 0.58,
      });
  });
}
