import { expect, test, type Page } from '@playwright/test';

const timeout = { timeout: 60_000 };

function groundMarks(page: Page) {
  return page.evaluate(async () => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) return null;
    const { EngineStore, VertexBuffer } = (await import(
      source
    )) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    if (!scene) return null;
    const marks = scene.getMeshByName('wound-trail-marks');
    if (!marks?.isEnabled()) return [];
    const positions = marks.getVerticesData(VertexBuffer.PositionKind)!;
    const count = marks.subMeshes[0].indexCount / 24;
    return Array.from({ length: count }, (_, index) =>
      Array.from(positions.slice(index * 27, index * 27 + 3)),
    );
  });
}

test('lays spots along an observed battle path and preserves them through pause', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => performance.setResourceTimingBufferSize(1_500));
  await page.goto('/?mode=command&arena=ridge-fence&line=wounded&renderer=webgl');
  await expect(page.getByText(/Ridge and Fence · Wounded line/)).toBeVisible(timeout);
  await expect.poll(() => groundMarks(page), timeout).toEqual([]);
  await page.getByLabel('Destination X').fill('-4');
  await page.getByLabel('Destination Z').fill('11');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect.poll(async () => (await groundMarks(page))?.length ?? 0, timeout).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const battleTick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const tick = await battleTick.textContent();
  const spots = await groundMarks(page);
  expect(spots!.every(([, y]) => y >= 2.4)).toBe(true);
  expect(new Set(spots!.map(([, , z]) => z)).size).toBeGreaterThan(2);
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-2');
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
    path: testInfo.outputPath('paused-wound-trail.png'),
  });
  await expect(battleTick).toHaveText(tick!);
  expect(await groundMarks(page)).toEqual(spots);
  await page.getByLabel('Reed line').selectOption('intact');
  await expect(page.getByText(/Ridge and Fence · Intact line/)).toBeVisible(timeout);
  await expect.poll(() => groundMarks(page), timeout).toEqual([]);
  await expect(battleTick).toHaveText('0');
  expect(errors).toEqual([]);
});
