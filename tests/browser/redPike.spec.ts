import { expect, test } from '@playwright/test';

test('uses Red Pike for Hill spearmen at both camera distances', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const assetTimeout = { timeout: 60_000 };
  const assetResponses = new Map<string, number>();
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/assets/red-pike')) assetResponses.set(path, response.status());
  });
  const projection = (id: string) => page.locator(`output[data-entity-id="${id}"]`);
  const faction = page.getByLabel('View faction');
  const group = page.getByLabel('Selected group');
  const inspect = page.getByLabel('Inspect warrior');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const capture = async (view: string) => {
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => ready())));
    const clip = await canvas.boundingBox();
    if (!clip) throw new Error('Missing tactical canvas');
    await page.screenshot({ clip, path: test.info().outputPath(`red-pike-${view}.png`) });
  };

  await page.goto('/?mode=command&arena=skirmish&spectate=1&renderer=webgl');
  await expect(faction).toHaveValue('reed', assetTimeout);
  await overlook.click();
  // The starting Reed view also requests the observed Hill line's formation asset.
  await expect.poll(() => assetResponses.get('/assets/red-pike-low.glb'), assetTimeout).toBe(200);
  await inspect.selectOption('reed-wall-1');
  await expect(projection('reed-wall-1')).toHaveAttribute(
    'data-warrior-art',
    'green-pike',
    assetTimeout,
  );

  await faction.selectOption('hill');
  await group.selectOption('hill-wall');
  await inspect.selectOption('hill-wall-1');
  await overlook.click();
  const spearman = projection('hill-wall-1');
  await expect(spearman).toHaveAttribute('data-weapon-kind', 'spear', assetTimeout);
  await expect(spearman).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(spearman).toHaveAttribute('data-warrior-art', 'red-pike', assetTimeout);
  await capture('formation');

  await close.click();
  await expect(spearman).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
  await expect(spearman).toHaveAttribute('data-warrior-art', 'red-pike');
  expect(assetResponses.get('/assets/red-pike.glb')).toBe(200);
  await page.getByLabel('Warrior angle').selectOption('three-quarter');
  await capture('three-quarter');

  // Inspect the other end of the line so a neighbour's shield does not hide the grip.
  await inspect.selectOption('hill-wall-8');
  await close.click();
  const end = projection('hill-wall-8');
  await expect(end).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
  await expect(end).toHaveAttribute('data-warrior-art', 'red-pike');
  for (const angle of ['front', 'face']) {
    await page.getByLabel('Warrior angle').selectOption(angle);
    await capture(angle);
  }

  await overlook.click();
  await expect(end).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(end).toHaveAttribute('data-warrior-art', 'red-pike');
  await group.selectOption('hill-reserve');
  await inspect.selectOption('hill-reserve-2');
  await expect(projection('hill-reserve-2')).toHaveAttribute('data-weapon-kind', 'axe');
  await expect(projection('hill-reserve-2')).toHaveAttribute(
    'data-warrior-art',
    'red-axe',
    assetTimeout,
  );
});
