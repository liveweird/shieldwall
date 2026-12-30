import { expect, test } from '@playwright/test';

test('uses Red Sword for Hill sword and shield infantry at both camera distances', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const assetTimeout = { timeout: 60_000 };
  const assetResponses = new Map<string, number>();
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path === '/assets/red-sword.glb' || path === '/assets/red-sword-low.glb')
      assetResponses.set(path, response.status());
  });

  const swordsman = page.locator('output[data-entity-id="hill-reserve-1"]');
  const faction = page.getByLabel('View faction');
  const group = page.getByLabel('Selected group');
  const inspect = page.getByLabel('Inspect warrior');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  const angle = page.getByLabel('Warrior angle');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const capture = async (label: string, view?: string) => {
    if (view) await angle.selectOption(view);
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => ready())));
    const clip = await canvas.boundingBox();
    if (!clip) throw new Error('Missing tactical canvas');
    await page.screenshot({ clip, path: test.info().outputPath(`red-sword-${label}.png`) });
  };

  await page.goto('/?mode=command&arena=skirmish&spectate=1&renderer=webgl');
  await expect(faction).toHaveValue('reed', assetTimeout);
  await overlook.click();
  // The initial Reed observation includes the two opposing sword and shield infantry.
  await expect.poll(() => assetResponses.get('/assets/red-sword-low.glb'), assetTimeout).toBe(200);
  await faction.selectOption('hill', assetTimeout);
  await group.selectOption('hill-reserve', assetTimeout);
  await inspect.selectOption('hill-reserve-1', assetTimeout);
  await overlook.click();
  await expect(swordsman).toHaveAttribute('data-weapon-kind', 'sword', assetTimeout);
  await expect(swordsman).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(swordsman).toHaveAttribute('data-warrior-art', 'red-sword', assetTimeout);
  await capture('formation');

  await close.click();
  await expect(swordsman).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
  await expect(swordsman).toHaveAttribute('data-warrior-art', 'red-sword', assetTimeout);
  expect(assetResponses.get('/assets/red-sword.glb')).toBe(200);
  await capture('three-quarter', 'three-quarter');
  await capture('front', 'front');
  await capture('back', 'back');
  await capture('face', 'face');
  await capture('shield', 'shield');

  await overlook.click();
  await expect(swordsman).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(swordsman).toHaveAttribute('data-warrior-art', 'red-sword');
});
