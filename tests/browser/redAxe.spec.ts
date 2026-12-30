import { expect, test } from '@playwright/test';

test('uses Red Axe for Hill axemen at both camera distances', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const assetTimeout = { timeout: 60_000 };
  const assetResponses = new Map<string, number>();
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path === '/assets/red-axe.glb' || path === '/assets/red-axe-low.glb')
      assetResponses.set(path, response.status());
  });
  const faction = page.getByLabel('View faction');
  const group = page.getByLabel('Selected group');
  const inspect = page.getByLabel('Inspect warrior');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  const angle = page.getByLabel('Warrior angle');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const capture = async (view: string) => {
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => ready())));
    const clip = await canvas.boundingBox();
    if (!clip) throw new Error('Missing tactical canvas');
    await page.screenshot({ clip, path: test.info().outputPath(`red-axe-${view}.png`) });
  };
  const axeman = page.locator('output[data-entity-id="hill-reserve-2"]');

  await page.goto('/?mode=command&arena=skirmish&spectate=1&renderer=webgl');
  await expect(faction).toHaveValue('reed', assetTimeout);
  await overlook.click();
  // Reed can see the opposing axemen, so the first formation request precedes the switch to Hill.
  await expect.poll(() => assetResponses.get('/assets/red-axe-low.glb'), assetTimeout).toBe(200);
  await faction.selectOption('hill');
  await group.selectOption('hill-reserve');
  await inspect.selectOption('hill-reserve-2');
  await overlook.click();
  await expect(axeman).toHaveAttribute('data-weapon-kind', 'axe', assetTimeout);
  await expect(axeman).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(axeman).toHaveAttribute('data-warrior-art', 'red-axe', assetTimeout);
  await capture('formation');

  await close.click();
  await expect(axeman).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
  await expect(axeman).toHaveAttribute('data-warrior-art', 'red-axe');
  expect(assetResponses.get('/assets/red-axe.glb')).toBe(200);
  for (const view of ['three-quarter', 'front', 'face']) {
    await angle.selectOption(view);
    await capture(view);
  }

  // The outermost axeman has a clear silhouette on his weapon side.
  await inspect.selectOption('hill-reserve-4');
  await close.click();
  const end = page.locator('output[data-entity-id="hill-reserve-4"]');
  await expect(end).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
  await expect(end).toHaveAttribute('data-warrior-art', 'red-axe', assetTimeout);
  await angle.selectOption('three-quarter');
  await capture('grip');
  await angle.selectOption('spear');
  await capture('side');
  await overlook.click();
  await expect(end).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(end).toHaveAttribute('data-warrior-art', 'red-axe');
});
