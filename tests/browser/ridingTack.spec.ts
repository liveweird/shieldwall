import { expect, test, type Page } from '@playwright/test';

const tackAssets = /\/assets\/riding-tack(?:-low)?\.glb$/;
const approachUrl = '/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl';
const assetTimeout = { timeout: 45_000 };

function animalStatus(page: Page) {
  return page.getByRole('status', { name: 'Observed animal status' });
}

function overlook(page: Page) {
  return page.getByRole('button', { name: 'Overlook', exact: true });
}

async function openDrill(page: Page, url: string) {
  await page.goto(url);
  await expect(overlook(page)).toBeEnabled(assetTimeout);
}

async function inspectHorse(page: Page, id: string) {
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption(id, assetTimeout);
}

test('switches riding tack detail while paused and keeps it through mount and dismount', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const status = animalStatus(page);
  const mountPhase = page.locator('[data-mount-phase]');

  await openDrill(page, approachUrl);
  await overlook(page).click();
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'low', assetTimeout);
  await expect(mountPhase).toHaveAttribute('data-mount-phase', 'separate');
  const tick = await status.getAttribute('data-animal-observed-tick');
  expect(tick).not.toBeNull();

  await inspectHorse(page, 'reed-mount-1');
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'high', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-observed-tick', tick!);
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');

  await page.getByRole('button', { name: 'Mount horse', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(mountPhase).toHaveAttribute('data-mount-phase', 'mounted');
  await expect(status).toHaveAttribute('data-animal-activity', 'ridden');
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'high');

  await page.getByRole('button', { name: 'Dismount', exact: true }).click();
  await expect(mountPhase).toHaveAttribute('data-mount-phase', 'separate');
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'high');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await overlook(page).click();
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'low');
  expect(errors).toEqual([]);
});

test('retains the procedural saddle when both riding tack assets fail', async ({ page }) => {
  test.setTimeout(120_000);
  const failed = new Set<string>();
  const status = animalStatus(page);
  await page.route(tackAssets, async (route) => {
    failed.add(new URL(route.request().url()).pathname);
    await route.fulfill({ status: 404 });
  });

  await openDrill(page, approachUrl);
  await overlook(page).click();
  await expect.poll(() => failed.has('/assets/riding-tack-low.glb'), assetTimeout).toBe(true);
  await inspectHorse(page, 'reed-mount-1');
  await expect.poll(() => failed.has('/assets/riding-tack.glb'), assetTimeout).toBe(true);
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'high', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'stock');
  await expect(status).toHaveAttribute('data-animal-live-meshes', '3');
  await expect(status).toHaveAttribute('data-animal-shadow-casters', '3');
});

test('leaves the yard horse and the harnessed draft horse without riding tack', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (tackAssets.test(path)) requests.push(path);
  });
  const status = animalStatus(page);

  await openDrill(page, '/?mode=command&arena=free-animals&renderer=webgl');
  await inspectHorse(page, 'yard-horse');
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'high', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'none');

  await openDrill(
    page,
    '/?mode=command&arena=draft-transport&draft-profile=cart-v1&draft-load=loaded&draft-layout=lane&renderer=webgl',
  );
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'none');
  await page.getByRole('button', { name: 'Harness horse', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const harness = page.getByRole('status', { name: 'Draft harness status' });
  await expect(harness).toHaveAttribute('data-harness-phase', 'harnessed');
  await inspectHorse(page, 'draft-horse-1');
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'high', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'none');
  expect(requests).toEqual([]);
});
