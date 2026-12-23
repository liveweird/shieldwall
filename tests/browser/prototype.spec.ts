import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('renders the WebGL 2 feasibility scene and supports tactical inspection controls', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/?renderer=webgl');
  await expect(page.getByRole('heading', { name: 'Shieldwall' })).toBeVisible();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible();
  const performance = page.getByRole('complementary', { name: 'Rendering performance' });
  await expect(performance.getByText('WebGL 2', { exact: true })).toBeVisible();
  await expect(performance.getByRole('button', { name: 'Save measurement' })).toBeEnabled();

  await page.getByRole('button', { name: 'Close combat' }).click();
  await expect(page.getByRole('button', { name: 'Close combat' })).toHaveAttribute('aria-pressed', 'true');
  await expect(performance.getByText('9.5 m', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '2×' }).click();
  await expect(page.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Running', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '200', exact: true }).click();
  await expect(page.getByRole('button', { name: '200', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(performance.getByRole('button', { name: 'Save measurement' })).toBeEnabled();
  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect(performance.getByText('100.0 m', { exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await performance.getByRole('button', { name: 'Save measurement' }).click();
  const download = await downloadPromise;
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report).toMatchObject({
    activeFigures: 200, population: 200, backend: 'WebGL 2',
    quality: 'procedural-baseline', view: 'overview', speed: 2, paused: false,
  });
  expect(report.sampleCount).toBeGreaterThan(1);
  expect(report.cpuFrameTimeMs).toBeGreaterThanOrEqual(0);
  expect(report.cameraGroundClearance).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Reset demonstration' }).click();
  expect(pageErrors).toEqual([]);
});
