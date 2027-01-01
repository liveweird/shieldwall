import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const metric = (page: Page, name: string) =>
  page.getByText(name, { exact: true }).locator('..').locator('strong');
const fullFieldSetup = fileURLToPath(
  new URL('../../docs/development/benchmarks/m4-full-field-setup.json', import.meta.url),
);

type ShadowDiagnostics = {
  reset?: () => void;
  snapshot?: () => {
    shadowMapRenders: number;
    timings: { render: { count: number } };
    sceneCounts: { shadowCasters: number };
  };
};

async function shadowDiagnostics(page: Page) {
  return page.evaluate(() => {
    const diagnostics = (window as Window & { __shieldwallRenderQualification?: ShadowDiagnostics })
      .__shieldwallRenderQualification;
    return diagnostics?.snapshot?.();
  });
}

async function resetShadowDiagnostics(page: Page) {
  await page.evaluate(() => {
    (
      window as Window & { __shieldwallRenderQualification?: ShadowDiagnostics }
    ).__shieldwallRenderQualification?.reset?.();
  });
}

async function expectStableShadowMap(page: Page) {
  await resetShadowDiagnostics(page);
  await expect
    .poll(async () => (await shadowDiagnostics(page))?.timings.render.count ?? 0)
    .toBeGreaterThanOrEqual(3);
  expect((await shadowDiagnostics(page))?.shadowMapRenders).toBe(0);
}

test('keeps the selected warrior in high detail during dense close inspection', async ({
  page,
}) => {
  // Full shadows can make the 200-warrior camera cycle slow in software WebGL.
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    (
      window as Window & { __shieldwallRenderQualification?: ShadowDiagnostics }
    ).__shieldwallRenderQualification = {};
  });
  await page.goto('/?mode=setup&renderer=webgl');
  await page.getByLabel('Import setup JSON').setInputFiles(fullFieldSetup);
  await expect(page.getByText('Loaded Meadow at full strength.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Play battle' }).click();
  await expect(page).toHaveURL(/mode=command&arena=custom&renderer=webgl/);
  await expect(page.getByText('Visible warriors: 200', { exact: true })).toBeVisible({
    timeout: 45_000,
  });

  await page.getByText('Display & sound', { exact: true }).click();
  const visual = page.locator('[data-high-detail-warriors]');
  const simplerShadows = page.getByRole('button', { name: 'Simpler distant shadows' });
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  const casterCount = async () => (await shadowDiagnostics(page))?.sceneCounts.shadowCasters ?? 0;
  const pausedTick = (await metric(page, 'Battle tick').textContent())!;
  await overlook.click();
  await expect(visual).toHaveAttribute('data-low-detail-warriors', '200');
  await expect(simplerShadows).toHaveAttribute('aria-pressed', 'false');
  // The 150 fitted spear and axe infantry register four meshes each.
  // The 50 fitted archers have a body, quiver, sword, shield, stowed bow and glTF root.
  // Also count two terrain casters and the Reed leader clasp.
  const fullShadowCasters = 150 * 4 + 50 * 6 + 2 + 1;
  // The detail loader replaces the initial fitted fallbacks in frame-sized batches.
  await expect.poll(casterCount, { timeout: 90_000 }).toBe(fullShadowCasters);
  const enemyMeshes = (await visual.getAttribute('data-enemy-meshes'))!;
  const fogEndMeters = (await visual.getAttribute('data-fog-end-meters'))!;
  await expectStableShadowMap(page);
  await resetShadowDiagnostics(page);
  await simplerShadows.click();
  await expect(simplerShadows).toHaveAttribute('aria-pressed', 'true');
  // Two terrain casters and one body for each warrior in the overview fixture.
  await expect.poll(casterCount).toBe(202);
  await expect(visual).toHaveAttribute('data-enemy-shadow-casters', '100');
  await expect(visual).toHaveAttribute('data-enemy-meshes', enemyMeshes);
  await expect(visual).toHaveAttribute('data-pickable-contacts', '0');
  await expect(visual).toHaveAttribute('data-fog-end-meters', fogEndMeters);
  await expect.poll(async () => (await shadowDiagnostics(page))?.shadowMapRenders ?? 0).toBe(1);
  await expectStableShadowMap(page);

  await page.getByLabel('Selected group').selectOption('reed-spearmen');
  await page.getByLabel('Inspect warrior').selectOption('reed-spearmen-45');
  await close.click();

  const projection = page.locator('[data-warrior-detail]');
  await expect(projection).toHaveAttribute('data-entity-id', 'reed-spearmen-45');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', { timeout: 60_000 });
  await expect
    .poll(async () => Number(await visual.getAttribute('data-high-detail-warriors')))
    .toBe(24);

  const settledCamera = {
    x: (await projection.getAttribute('data-camera-x'))!,
    y: (await projection.getAttribute('data-camera-y'))!,
    z: (await projection.getAttribute('data-camera-z'))!,
  };
  await expect(metric(page, 'Requested rate')).toHaveText('0×');
  await expect.poll(casterCount).toBeGreaterThan(202);
  await expectStableShadowMap(page);

  // This rear-file warrior is inside the close-detail radius but outside the camera-nearest 24.
  await page.getByLabel('Inspect warrior').selectOption('reed-spearmen-50');
  await expect(projection).toHaveAttribute('data-entity-id', 'reed-spearmen-50');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high');
  await expect(projection).toHaveAttribute('data-camera-x', settledCamera.x);
  await expect(projection).toHaveAttribute('data-camera-y', settledCamera.y);
  await expect(projection).toHaveAttribute('data-camera-z', settledCamera.z);
  await expect
    .poll(async () => Number(await visual.getAttribute('data-high-detail-warriors')))
    .toBe(24);
  await expect
    .poll(async () => (await shadowDiagnostics(page))?.shadowMapRenders ?? 0)
    .toBeGreaterThan(0);
  await expect(metric(page, 'Battle tick')).toHaveText(pausedTick);
  await expectStableShadowMap(page);
  await expect(metric(page, 'Battle tick')).toHaveText(pausedTick);

  await overlook.click();
  // The return to Overlook restores the formation meshes in batches on software WebGL.
  await expect(visual).toHaveAttribute('data-low-detail-warriors', '200', { timeout: 60_000 });
  await expect.poll(casterCount).toBe(202);
  await simplerShadows.click();
  await expect(simplerShadows).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(casterCount).toBe(fullShadowCasters);
  await expect(visual).toHaveAttribute('data-enemy-meshes', enemyMeshes);
  await expect(metric(page, 'Battle tick')).toHaveText(pausedTick);
  await close.click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });

  await resetShadowDiagnostics(page);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect
    .poll(async () => Number(await metric(page, 'Battle tick').textContent()))
    .toBeGreaterThan(Number(pausedTick));
  await expect
    .poll(async () => (await shadowDiagnostics(page))?.shadowMapRenders ?? 0)
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('preserves the observed combat pose through pause and tactical detail changes', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=duel&renderer=webgl');
  await expect(page.getByText('Visible warriors: 2', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await page.getByLabel('Inspect warrior').selectOption('reed-duelist-1');
  const projection = page.locator('[data-warrior-detail]');
  const canvas = page.locator('canvas');
  const overlook = page.getByRole('button', { name: 'Overlook' });
  const close = page.getByRole('button', { name: 'Close inspection' });
  await overlook.click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
  await close.click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high');
  await expect(projection).toHaveAttribute('data-pose-tick', '0');
  await expect(projection).toHaveAttribute('data-pose-clip', 'Idle');

  await page.getByRole('button', { name: 'Engage nearby' }).click();
  await page.getByRole('button', { name: '2×', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Recent melee impacts' })).toBeVisible();
  await expect(page.locator('[data-fallen-warriors]')).toHaveAttribute(
    'data-fallen-warriors',
    /^[1-2]$/,
    { timeout: 35_000 },
  );
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(metric(page, 'Requested rate')).toHaveText('0×');
  const pausedTick = (await metric(page, 'Battle tick').textContent())!;
  await expect(projection).toHaveAttribute('data-pose-tick', pausedTick);
  const pausedPose = (await projection.getAttribute('data-pose-progress'))!;
  await canvas.screenshot({ path: test.info().outputPath('duel-paused-close.png') });
  await overlook.click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
  await expect(projection).toHaveAttribute('data-pose-progress', pausedPose);
  await close.click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high');
  await expect(projection).toHaveAttribute('data-pose-progress', pausedPose);
  await expect(metric(page, 'Battle tick')).toHaveText(pausedTick);
  await canvas.screenshot({ path: test.info().outputPath('duel-inspection-after-lod.png') });
  await page.getByRole('link', { name: 'Restart duel' }).click();
  await expect(projection).toHaveAttribute('data-pose-tick', '0');
  await expect(projection).toHaveAttribute('data-pose-clip', 'Idle');
  await expect(page.locator('[data-fallen-warriors]')).toHaveAttribute('data-fallen-warriors', '0');
  expect(errors).toEqual([]);
});

test('reduces cosmetic rain and fire motion without changing observed conditions', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?mode=command&arena=fire&fire=wet&renderer=webgl');
  const visual = page.locator('[data-fire-effects]');
  const display = page.getByText('Display & sound', { exact: true });
  await display.click();
  const effects = page.getByRole('button', { name: 'Reduced effects' });
  await expect(effects).toHaveAttribute('aria-pressed', 'true');
  await expect(visual).toHaveAttribute('data-rain-streaks', '0', { timeout: 45_000 });
  const fog = (await visual.getAttribute('data-fog-end-meters'))!;
  await effects.click();
  await expect(effects).toHaveAttribute('aria-pressed', 'false');
  await expect(visual).toHaveAttribute('data-rain-streaks', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-fire-effects', '0');
  await expect(visual).toHaveAttribute('data-fog-end-meters', fog);
  await expect(metric(page, 'Battle tick')).toHaveText('0');

  await page.goto('/?mode=command&arena=fire&fire=night&renderer=webgl');
  await display.click();
  await expect(effects).toHaveAttribute('aria-pressed', 'true');
  await expect(visual).toHaveAttribute('data-fire-flames', /^[1-9]\d*$/, { timeout: 45_000 });
  await expect(visual).toHaveAttribute('data-fire-warm-lights', '0');
  await expect(visual).toHaveAttribute('data-fire-phase', '0');
  const reducedMeshes = Number(await visual.getAttribute('data-fire-meshes'));
  const flameCount = (await visual.getAttribute('data-fire-flames'))!;
  const visibleEnemies = (await metric(page, 'Visible enemies').textContent())!;
  await effects.click();
  await expect(visual).toHaveAttribute('data-fire-warm-lights', /^[1-9]\d*$/);
  await expect
    .poll(async () => Number(await visual.getAttribute('data-fire-meshes')))
    .toBeGreaterThan(reducedMeshes);
  await expect(visual).toHaveAttribute('data-fire-flames', flameCount);
  await expect(metric(page, 'Visible enemies')).toHaveText(visibleEnemies);
  await expect(metric(page, 'Battle tick')).toHaveText('0');
});
