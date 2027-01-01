import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function countChangedBattlefieldPixels(
  page: Page,
  before: Buffer,
  after: Buffer,
): Promise<number> {
  return page.evaluate(
    async ({ first, second }) => {
      async function readPixels(encoded: string) {
        const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const image = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = image.getContext('2d');
        if (!context) throw new Error('Unable to decode battlefield screenshot.');
        context.drawImage(bitmap, 0, 0);
        bitmap.close();
        // The central region excludes force counters and the performance HUD.
        return context.getImageData(
          Math.floor(image.width * 0.2),
          Math.floor(image.height * 0.2),
          Math.floor(image.width * 0.6),
          Math.floor(image.height * 0.65),
        ).data;
      }
      const left = await readPixels(first);
      const right = await readPixels(second);
      if (left.length !== right.length) throw new Error('Battlefield screenshots differ in size.');
      let changed = 0;
      for (let index = 0; index < left.length; index += 4) {
        const difference =
          Math.abs(left[index]! - right[index]!) +
          Math.abs(left[index + 1]! - right[index + 1]!) +
          Math.abs(left[index + 2]! - right[index + 2]!);
        if (difference > 30) changed += 1;
      }
      return changed;
    },
    { first: before.toString('base64'), second: after.toString('base64') },
  );
}

test('renders the WebGL 2 feasibility scene and supports tactical inspection controls', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/?renderer=webgl&quality=procedural');
  await expect(page.getByRole('heading', { name: 'Shieldwall' })).toBeVisible();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible();
  const performance = page.getByRole('complementary', { name: 'Rendering performance' });
  await expect(performance.getByText('WebGL 2', { exact: true })).toBeVisible();
  await expect(performance.getByRole('button', { name: 'Save measurement' })).toBeEnabled();

  await page.getByRole('button', { name: 'Close combat' }).click();
  await expect(page.getByRole('button', { name: 'Close combat' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(performance.getByText('9.5 m', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '2×' }).click();
  await expect(page.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Running', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '200', exact: true }).click();
  await expect(page.getByRole('button', { name: '200', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(performance.getByRole('button', { name: 'Save measurement' })).toBeEnabled();
  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect(performance.getByText('100.0 m', { exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await performance.getByRole('button', { name: 'Save measurement' }).click();
  const download = await downloadPromise;
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report).toMatchObject({
    activeFigures: 200,
    population: 200,
    backend: 'WebGL 2',
    quality: 'procedural-baseline',
    view: 'overview',
    speed: 2,
    paused: false,
  });
  expect(report.sampleCount).toBeGreaterThan(1);
  expect(report.cpuFrameTimeMs).toBeGreaterThanOrEqual(0);
  expect(report.cameraGroundClearance).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Reset demonstration' }).click();
  expect(pageErrors).toEqual([]);
});

test('imports skinned figures, switches LOD at close range and retains all 200 agents', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1000, height: 640 });
  const errors: string[] = [];
  const geometryWarnings: string[] = [];
  const fittedRequests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (/\/assets\/(green|red)-(pike|axe|bow|sword)(-low)?\.glb$/.test(path))
      fittedRequests.push(path);
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.text().includes('Instances should only be created for meshes with geometry.'))
      geometryWarnings.push(message.text());
  });
  await page.goto('/?renderer=webgl&quality=skinned');
  await expect(page.getByText('Running', { exact: true })).toBeVisible({ timeout: 45_000 });
  const panel = page.getByRole('complementary', { name: 'Rendering performance' });
  const warriorDetail = panel
    .getByText('High / low detail', { exact: true })
    .locator('..')
    .locator('dd');
  await expect(warriorDetail).toHaveText('0 / 24');
  expect(fittedRequests).toHaveLength(8);
  expect(fittedRequests.every((path) => path.endsWith('-low.glb'))).toBe(true);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Reset demonstration' }).click();
  await expect(panel.getByText('0 / 24', { exact: true })).toBeVisible();
  const smallOverview = await page.locator('canvas').screenshot();
  await page.getByRole('button', { name: 'Close combat' }).click();
  await expect(panel.getByText('9.5 m', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(warriorDetail).toHaveText(/^[1-9]\d* \/ \d+$/, { timeout: 60_000 });
  expect(fittedRequests.some((path) => !path.endsWith('-low.glb'))).toBe(true);
  const closeDownload = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Save measurement' }).click();
  const closeReport = JSON.parse(await readFile(await (await closeDownload).path(), 'utf8'));
  expect(closeReport).toMatchObject({
    quality: 'skinned-lod',
    population: 24,
    activeFigures: 24,
    view: 'close',
  });
  expect(closeReport.highDetailFigures).toBeGreaterThan(0);
  expect(closeReport.highDetailFigures + closeReport.lowDetailFigures).toBe(24);

  const firstPose = await page.locator('canvas').screenshot();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(panel.getByRole('button', { name: 'Save measurement' })).toBeEnabled();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  const secondPose = await page.locator('canvas').screenshot();

  await page.getByRole('button', { name: 'Overlook' }).click();
  await page.getByRole('button', { name: '200', exact: true }).click();
  await page.getByRole('button', { name: 'Reset demonstration' }).click();
  await expect(panel.getByText('0 / 200', { exact: true })).toBeVisible({ timeout: 30_000 });
  const denseOverview = await page.locator('canvas').screenshot();
  await page.getByRole('button', { name: 'Close combat' }).click();
  await expect(panel.getByText('9.5 m', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(warriorDetail).toHaveText(/^[1-9]\d* \/ \d+$/, { timeout: 60_000 });
  const crowdDownload = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Save measurement' }).click();
  const crowdReport = JSON.parse(await readFile(await (await crowdDownload).path(), 'utf8'));
  expect(crowdReport).toMatchObject({
    quality: 'skinned-lod',
    population: 200,
    activeFigures: 200,
  });
  expect(crowdReport.highDetailFigures).toBeGreaterThan(0);
  expect(crowdReport.highDetailFigures + crowdReport.lowDetailFigures).toBe(200);
  expect(geometryWarnings).toEqual([]);
  expect(errors).toEqual([]);

  // Decode the snapshots without waiting for the WebGL page to navigate away.
  const decoder = await page.context().newPage();
  const [poseChange, populationChange] = await Promise.all([
    countChangedBattlefieldPixels(decoder, firstPose, secondPose),
    countChangedBattlefieldPixels(decoder, smallOverview, denseOverview),
  ]);
  await decoder.close();
  expect(poseChange).toBeGreaterThan(100);
  expect(populationChange).toBeGreaterThan(100);
});

test('completes a six-phase rendering benchmark and exports its actual sweep data', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?renderer=webgl&quality=procedural');
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  const panel = page.getByRole('complementary', { name: 'Rendering performance' });
  await panel.getByRole('button', { name: 'Run benchmark' }).click();
  await expect(panel.getByText('Phase 1 of 6', { exact: false })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Save benchmark report' })).toBeVisible({
    timeout: 100_000,
  });
  const downloadPromise = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Save benchmark report' }).click();
  const report = JSON.parse(await readFile(await (await downloadPromise).path(), 'utf8'));
  expect(report.quality).toBe('procedural-baseline');
  expect(report.samples).toHaveLength(6);
  expect(
    report.samples.map((sample: { population: number; view: string }) => [
      sample.population,
      sample.view,
    ]),
  ).toEqual([
    [24, 'overview'],
    [24, 'close'],
    [24, 'sweep'],
    [200, 'overview'],
    [200, 'close'],
    [200, 'sweep'],
  ]);
  for (const sample of report.samples.filter((entry: { view: string }) => entry.view === 'sweep')) {
    expect(sample.sampleDurationMs).toBeGreaterThanOrEqual(8000);
    expect(sample.minCameraDistance).toBeLessThan(12);
    expect(sample.maxCameraDistance).toBeGreaterThan(95);
    expect(sample.minCameraGroundClearance).toBeGreaterThan(0);
  }
  await expect(page.getByRole('button', { name: '24', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
