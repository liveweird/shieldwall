import { expect, test, type Page } from '@playwright/test';

const draftAssets = /\/assets\/draft-harness(?:-low)?\.glb$/;
const assetTimeout = { timeout: 60_000 };

test.use({ viewport: { width: 864, height: 620 } });

function draftUrl(profile: 'cart-v1' | 'carriage-v1') {
  return `/?mode=command&arena=draft-transport&draft-profile=${profile}&draft-load=loaded&draft-layout=lane&renderer=webgl`;
}

function animalStatus(page: Page) {
  return page.getByRole('status', { name: 'Observed animal status' });
}

function harnessStatus(page: Page) {
  return page.getByRole('status', { name: 'Draft harness status' });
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

async function expectFittedDraftHorse(page: Page, detail: 'high' | 'low') {
  const status = animalStatus(page);
  await expect(status).toHaveAttribute('data-animal-draft-harness', detail, assetTimeout);
  await expect(status).toHaveAttribute('data-animal-horse-detail', detail, assetTimeout);
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'none');
  await expect(status).toHaveAttribute('data-animal-live-meshes', '2');
  await expect(status).toHaveAttribute('data-animal-shadow-casters', '2');
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');
}

for (const profile of ['cart-v1', 'carriage-v1'] as const) {
  test(`keeps the fitted draft harness through ${profile} hitching and release`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await openDrill(page, draftUrl(profile));
    await overlook(page).click();
    await expect(harnessStatus(page)).toHaveAttribute('data-harness-phase', 'separate');
    await expectFittedDraftHorse(page, 'low');
    const tick = await animalStatus(page).getAttribute('data-animal-observed-tick');
    expect(tick).not.toBeNull();

    await inspectHorse(page, 'draft-horse-1');
    await expectFittedDraftHorse(page, 'high');
    await expect(animalStatus(page)).toHaveAttribute('data-animal-observed-tick', tick!);

    await page.getByRole('button', { name: 'Harness horse', exact: true }).click();
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(harnessStatus(page)).toHaveAttribute('data-harness-phase', 'harnessed');
    await expectFittedDraftHorse(page, 'high');

    await page.getByRole('button', { name: 'Unharness', exact: true }).click();
    await expect(harnessStatus(page)).toHaveAttribute('data-harness-phase', 'separate');
    await expectFittedDraftHorse(page, 'high');
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await overlook(page).click();
    await expectFittedDraftHorse(page, 'low');
    expect(errors).toEqual([]);
  });
}

test('keeps the draft collar when both fitted harness assets fail', async ({ page }) => {
  test.setTimeout(120_000);
  const failed = new Set<string>();
  const status = animalStatus(page);
  await page.route(draftAssets, async (route) => {
    failed.add(new URL(route.request().url()).pathname);
    await route.fulfill({ status: 404 });
  });

  await openDrill(page, draftUrl('cart-v1'));
  await overlook(page).click();
  await expect.poll(() => failed.has('/assets/draft-harness-low.glb'), assetTimeout).toBe(true);
  await inspectHorse(page, 'draft-horse-1');
  await expect.poll(() => failed.has('/assets/draft-harness.glb'), assetTimeout).toBe(true);
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'high', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-draft-harness', 'stock');
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'none');
  await expect(status).toHaveAttribute('data-animal-live-meshes', '2');
  await expect(status).toHaveAttribute('data-animal-shadow-casters', '2');
});

test('keeps draft harness assets out of the free-animal and riding drills', async ({ page }) => {
  test.setTimeout(150_000);
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (draftAssets.test(path)) requests.push(path);
  });
  const status = animalStatus(page);

  await openDrill(page, '/?mode=command&arena=free-animals&renderer=webgl');
  await inspectHorse(page, 'yard-horse');
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'high', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-draft-harness', 'none');

  await openDrill(page, '/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl');
  await inspectHorse(page, 'reed-mount-1');
  await expect(status).toHaveAttribute('data-animal-horse-tack', 'high', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-draft-harness', 'none');
  expect(requests).toEqual([]);
});
