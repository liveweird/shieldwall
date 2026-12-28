import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('recovers the prototype after WebGL context loss without reusing GPU queries', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const invalidQueryWarnings: string[] = [];
  page.on('console', (message) => {
    if (/getQueryParameter.*object does not belong to this context/i.test(message.text())) {
      invalidQueryWarnings.push(message.text());
    }
  });
  await page.goto('/?renderer=webgl&quality=procedural');
  const performance = page.getByRole('complementary', { name: 'Rendering performance' });
  const save = performance.getByRole('button', { name: 'Save measurement' });
  await expect(save).toBeEnabled({ timeout: 20_000 });

  const recovered = await page.locator('canvas').evaluate(async (canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('webgl2');
    const extension = context?.getExtension('WEBGL_lose_context');
    if (!context || !extension) throw new Error('WebGL context loss is unavailable.');

    const lost = new Promise<void>((resolve) => {
      canvas.addEventListener('webglcontextlost', () => resolve(), { once: true });
    });
    extension.loseContext();
    await lost;
    // Let the browser finish the loss event before requesting restoration.
    await new Promise((resolve) => setTimeout(resolve, 750));
    const restored = new Promise<void>((resolve) => {
      canvas.addEventListener('webglcontextrestored', () => resolve(), { once: true });
    });
    extension.restoreContext();
    await restored;
    return !context.isContextLost();
  });
  expect(recovered).toBe(true);

  await page.getByRole('button', { name: 'Close combat' }).click();
  await expect(performance.getByText('9.5 m', { exact: true })).toBeVisible({ timeout: 20_000 });
  const download = page.waitForEvent('download');
  await save.click();
  const report = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(report).toMatchObject({
    backend: 'WebGL 2',
    activeFigures: 24,
    view: 'close',
    gpuFrameTimeMs: null,
  });
  expect(report.sampleCount).toBeGreaterThan(1);
  expect(invalidQueryWarnings).toEqual([]);
});
