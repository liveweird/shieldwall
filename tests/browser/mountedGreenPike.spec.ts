import { expect, test, type Page } from './battlefieldTest.js';

const mountedPikeAssets = /^\/assets\/mounted-green-pike(?:-low)?\.glb$/;
const assetTimeout = { timeout: 45_000 };

function pause(page: Page) {
  return page.getByRole('button', { name: 'Pause', exact: true });
}

function overlook(page: Page) {
  return page.getByRole('button', { name: 'Overlook', exact: true });
}

function closeInspection(page: Page) {
  return page.getByRole('button', { name: 'Close inspection', exact: true });
}

function rider(page: Page) {
  return page.locator('output[data-entity-id="reed-rider-1"]');
}

function mountPhase(page: Page) {
  return page.locator('[data-mount-phase]');
}

async function expectAlignedRein(
  page: Page,
  riderDetail: 'high' | 'low',
  tackDetail = riderDetail,
) {
  await expect
    .poll(
      () =>
        page.evaluate(
          async ({ riderDetail, tackDetail }) => {
            const moduleUrl = performance
              .getEntriesByType('resource')
              .map(({ name }) => name)
              .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
            if (!moduleUrl) return Infinity;
            const { EngineStore, Vector3 } = (await import(
              moduleUrl
            )) as typeof import('@babylonjs/core');
            const scene = EngineStore.LastCreatedScene;
            const hand = scene?.getTransformNodeByName(`own-reed-rider-1-${riderDetail}-Hand.L`);
            const rein = scene?.getTransformNodeByName(
              `horse-reed-mount-1-${tackDetail}-tack-Rein`,
            );
            if (!hand || !rein) return Infinity;
            return Vector3.Distance(
              hand.computeWorldMatrix(true).getTranslation(),
              rein.computeWorldMatrix(true).getTranslation(),
            );
          },
          { riderDetail, tackDetail },
        ),
      assetTimeout,
    )
    .toBeLessThan(0.005);
}

async function openDrill(page: Page, fallbackArt: 'green-pike' | 'green-sword' = 'green-pike') {
  await page.goto('/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl');
  await overlook(page).click(assetTimeout);
  await expect(mountPhase(page)).toHaveAttribute('data-mount-phase', 'separate');
  await expect(rider(page)).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(rider(page)).toHaveAttribute('data-warrior-art', fallbackArt, assetTimeout);
}

async function mount(page: Page) {
  await page.getByRole('button', { name: 'Mount horse', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(mountPhase(page)).toHaveAttribute('data-mount-phase', 'mounted', assetTimeout);
  await pause(page).click();
  await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
}

test('loads the mounted Green Pike at both distances and restores the infantry model on dismount', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const loaded = new Set<string>();
  const errors: string[] = [];
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (mountedPikeAssets.test(path) && response.ok()) loaded.add(path);
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await openDrill(page);
  expect(loaded.size).toBe(0);
  await mount(page);
  const visual = rider(page);
  const horse = page.getByRole('status', { name: 'Observed animal status' });
  await expect(visual).toHaveAttribute('data-warrior-art', 'mounted-green-pike', assetTimeout);
  await expect(visual).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(horse).toHaveAttribute('data-animal-activity', 'ridden');
  await expect(horse).toHaveAttribute('data-animal-horse-detail', 'low', assetTimeout);
  await expect(horse).toHaveAttribute('data-animal-horse-tack', 'low', assetTimeout);
  await expectAlignedRein(page, 'low');
  const clock = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const tick = (await clock.textContent())!;
  await expect(visual).toHaveAttribute('data-pose-tick', tick, assetTimeout);

  await closeInspection(page).click();
  await expect(visual).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
  await expect(visual).toHaveAttribute('data-warrior-art', 'mounted-green-pike');
  await expect(horse).toHaveAttribute('data-animal-horse-detail', 'high', assetTimeout);
  await expect(horse).toHaveAttribute('data-animal-horse-tack', 'high', assetTimeout);
  await expectAlignedRein(page, 'high');
  await expect(visual).toHaveAttribute('data-pose-tick', tick);
  expect(loaded).toEqual(
    new Set(['/assets/mounted-green-pike-low.glb', '/assets/mounted-green-pike.glb']),
  );

  await overlook(page).click();
  await expect(visual).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(visual).toHaveAttribute('data-warrior-art', 'mounted-green-pike');
  await expect(visual).toHaveAttribute('data-pose-tick', tick);
  await page.getByRole('button', { name: 'Dismount', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(mountPhase(page)).toHaveAttribute('data-mount-phase', 'separate', assetTimeout);
  await expect(visual).toHaveAttribute('data-warrior-art', 'green-pike', assetTimeout);
  expect(errors).toEqual([]);
});

test('keeps the existing Green Pike and riding tack if both mounted rider assets fail', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const failed = new Set<string>();
  await page.route(
    (url) => mountedPikeAssets.test(url.pathname),
    async (route) => {
      failed.add(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 404 });
    },
  );

  await openDrill(page);
  await mount(page);
  await expect
    .poll(() => failed.has('/assets/mounted-green-pike-low.glb'), assetTimeout)
    .toBe(true);
  await expect(rider(page)).toHaveAttribute('data-warrior-art', 'green-pike');
  await expectAlignedRein(page, 'low');

  await closeInspection(page).click();
  await expect.poll(() => failed.has('/assets/mounted-green-pike.glb'), assetTimeout).toBe(true);
  await expect(rider(page)).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
  await expect(rider(page)).toHaveAttribute('data-warrior-art', 'green-pike');
  await expect(mountPhase(page)).toHaveAttribute('data-mount-phase', 'mounted');
  await expect(page.getByRole('status', { name: 'Observed animal status' })).toHaveAttribute(
    'data-animal-horse-tack',
    'high',
    assetTimeout,
  );
  await expectAlignedRein(page, 'high');
});

test('gathers the reins when a substitute body carries the mounted spear kit', async ({ page }) => {
  test.setTimeout(150_000);
  await page.route(
    (url) => /^\/assets\/(?:mounted-)?green-pike(?:-low)?\.glb$/.test(url.pathname),
    (route) => route.fulfill({ status: 404 }),
  );
  await openDrill(page, 'green-sword');
  await mount(page);
  await expectAlignedRein(page, 'low');

  await closeInspection(page).click();
  const horse = page.getByRole('status', { name: 'Observed animal status' });
  await expect(horse).toHaveAttribute('data-animal-horse-tack', 'high', assetTimeout);
  await expect(rider(page)).toHaveAttribute('data-warrior-art', 'green-sword');
  await expect(rider(page)).toHaveAttribute('data-warrior-detail', 'low');
  await expectAlignedRein(page, 'low', 'high');
});
