import { expect, test, type Page } from '@playwright/test';
import { confirmGroundCharge } from './groundCharge.js';

const freeHorseUrl = '/?mode=command&arena=free-animals&renderer=webgl';
const mountedHorseUrl = '/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl';
const assetTimeout = { timeout: 45_000 };
const horseAssets = /\/assets\/bare-horse(?:-low)?\.glb$/;

function animalStatus(page: Page) {
  return page.getByRole('status', { name: 'Observed animal status' });
}

function overlook(page: Page) {
  return page.getByRole('button', { name: 'Overlook', exact: true });
}

async function openDrill(page: Page, url: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await expect(overlook(page)).toBeEnabled(assetTimeout);
}

async function inspectHorse(page: Page, id: string) {
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption(id, assetTimeout);
}

test('switches the free horse between fitted detail levels while paused', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const assets = new Map<string, number[]>();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (horseAssets.test(path)) assets.set(path, [...(assets.get(path) ?? []), response.status()]);
  });
  const status = animalStatus(page);

  await openDrill(page, freeHorseUrl);
  await overlook(page).click();
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'low', assetTimeout);
  const tick = await status.getAttribute('data-animal-observed-tick');
  expect(tick).not.toBeNull();
  await page.screenshot({ path: test.info().outputPath('fitted-overlook.png') });

  await inspectHorse(page, 'yard-horse');
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'high', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-observed-tick', tick!);
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');
  await page.screenshot({ path: test.info().outputPath('fitted-inspection.png') });

  await overlook(page).click();
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'low');
  expect(assets.get('/assets/bare-horse-low.glb')).toEqual([200]);
  expect(assets.get('/assets/bare-horse.glb')).toEqual([200]);
  expect(errors).toEqual([]);
});

test('keeps a visible, non-pickable procedural horse when both fitted assets fail', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const status = animalStatus(page);
  const failed = new Set<string>();
  await page.route(horseAssets, async (route) => {
    await route.fulfill({ status: 404 });
    failed.add(new URL(route.request().url()).pathname);
  });

  await openDrill(page, freeHorseUrl);
  await overlook(page).click();
  await expect.poll(() => failed.has('/assets/bare-horse-low.glb'), assetTimeout).toBe(true);
  await inspectHorse(page, 'yard-horse');
  await expect.poll(() => failed.has('/assets/bare-horse.glb'), assetTimeout).toBe(true);
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'stock');
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');
  await expect
    .poll(() =>
      status.evaluate((output) => {
        const live = Number(output.getAttribute('data-animal-live-meshes'));
        const casters = Number(output.getAttribute('data-animal-shadow-casters'));
        return live > 0 && live === casters;
      }),
    )
    .toBe(true);
  await page.screenshot({ path: test.info().outputPath('procedural-fallback.png') });
});

test('keeps the fitted horse through mounting and the charge gait', async ({ page }) => {
  test.setTimeout(150_000);
  const status = animalStatus(page);
  await openDrill(page, mountedHorseUrl);
  await inspectHorse(page, 'reed-mount-1');
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'high', assetTimeout);

  await page.getByRole('button', { name: 'Mount horse', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(page.locator('[data-mount-phase]')).toHaveAttribute('data-mount-phase', 'mounted');
  await expect(status).toHaveAttribute('data-animal-activity', 'ridden');
  await expect(status).toHaveAttribute('data-animal-horse-detail', 'high');
  await page.screenshot({ path: test.info().outputPath('fitted-mounted.png') });

  await confirmGroundCharge(page, { x: 0, z: -10 });
  await expect(status).toHaveAttribute('data-animal-gait', 'canter');
  await expect
    .poll(async () => Number(await status.getAttribute('data-animal-gait-phase')))
    .toBeGreaterThan(0);
});
