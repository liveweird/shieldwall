import { expect, test, type Locator, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function numericAttribute(locator: Locator, name: string): Promise<number> {
  return Number(await locator.getAttribute(name));
}

test('estimates selected sight without changing the observed contact frame', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 820, height: 780 });
  await page.goto('/?mode=command&arena=perception&renderer=webgl');

  await expect(page.getByText('Sight drill · Scout around cover')).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-archers', {
    timeout: 45_000,
  });
  await page.getByLabel('Inspect warrior').selectOption('reed-archer-1');

  await page.getByText('Perception', { exact: true }).click();
  const control = page.getByRole('combobox', { name: 'Estimated sight mode' });
  const status = page.locator('.shieldwall-battlefield__sight-status');
  const visibleEnemies = metric(page, 'Visible enemies');
  const rememberedEnemies = metric(page, 'Last-seen enemies');
  const battleTick = metric(page, 'Battle tick');
  await expect(control).toHaveValue('off');
  await expect(status).toHaveAttribute('data-sight-mode', 'off');
  await expect(status).toHaveAttribute('data-sight-meshes', '0');
  await expect(page.getByText('Based on known terrain and observed effects')).toBeVisible();
  await expect(visibleEnemies).toHaveText('0');
  await expect(rememberedEnemies).toHaveText('0');

  await control.selectOption('warrior');
  await expect(status).toHaveAttribute('data-sight-status', 'ready', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-sight-observers', '1');
  await expect(status).toHaveAttribute('data-sight-meshes', '1');
  await expect.poll(() => numericAttribute(status, 'data-sight-samples')).toBeGreaterThan(0);
  await expect(status).toContainText('Sampled tick 0 · 1 conscious observer');
  await expect(battleTick).toHaveText('0');
  await expect(visibleEnemies).toHaveText('0');
  await expect(rememberedEnemies).toHaveText('0');

  await control.selectOption('group');
  await expect(status).toHaveAttribute('data-sight-status', 'ready', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-sight-observers', '4');
  await expect(status).toHaveAttribute('data-sight-meshes', '1');
  await expect(status).toContainText('4 conscious observers');
  const pausedSampleTick = await numericAttribute(status, 'data-sight-sampled-tick');
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(battleTick).toHaveText('0');
  await expect(status).toHaveAttribute('data-sight-sampled-tick', String(pausedSampleTick));
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.screenshot({ path: test.info().outputPath('estimated-group-sight.png') });

  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect.poll(() => numericAttribute(status, 'data-sight-sampled-tick')).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(visibleEnemies).toHaveText('0');
  await expect(rememberedEnemies).toHaveText('0');

  await control.selectOption('off');
  await expect(status).toHaveAttribute('data-sight-mode', 'off');
  await expect(status).toHaveAttribute('data-sight-meshes', '0');
  await expect(status).toHaveAttribute('data-sight-samples', '0');
  await expect(status).toContainText('Overlay off.');

  await control.selectOption('group');
  await expect(status).toHaveAttribute('data-sight-status', 'ready', { timeout: 45_000 });
  await page.getByRole('link', { name: 'Restart sight drill' }).click();
  await page.getByText('Perception', { exact: true }).click();
  await expect(control).toHaveValue('off', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-sight-meshes', '0');
  await expect(battleTick).toHaveText('0');
  expect(errors).toEqual([]);
});
