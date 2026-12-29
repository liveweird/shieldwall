import { expect, test, type Locator, type Page } from '@playwright/test';

const previewAsset = '/assets/warrior-norse-spearman-preview.glb';

test('shows one Norse spearman preview in the Shieldwall Drill', async ({ page }) => {
  test.setTimeout(150_000);
  const previewResponses: number[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === previewAsset) previewResponses.push(response.status());
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/?mode=command&arena=shieldwall&warriorArt=spearman&renderer=webgl');
  await expect(
    page.getByText('Norse spearman preview · drag to orbit · scroll to zoom'),
  ).toBeVisible();
  await expect(page.getByLabel('Inspect warrior')).toHaveValue('reed-wall-1', { timeout: 45_000 });

  const projection = page.locator('output[data-entity-id="reed-wall-1"]');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });
  await expect(projection).toHaveAttribute('data-warrior-art', 'spearman-preview');
  await expect.poll(() => previewResponses).toEqual([200]);
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.screenshot({ path: test.info().outputPath('spearman-close.png') });

  await page.getByLabel('Inspect warrior').selectOption('reed-wall-2');
  const other = page.locator('output[data-entity-id="reed-wall-2"]');
  await expect(other).toHaveAttribute('data-warrior-detail', 'high');
  await expect(other).toHaveAttribute('data-warrior-art', 'stock');
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
  await page.getByRole('button', { name: 'Focus group' }).click();
  await canvas.screenshot({ path: test.info().outputPath('spearman-formation.png') });

  await expect(page.getByRole('link', { name: 'Restart shieldwall drill' })).toHaveAttribute(
    'href',
    /arena=shieldwall.*warriorArt=spearman/,
  );
});

test('the standard Shieldwall Drill does not request the preview asset', async ({ page }) => {
  const warriorAssets: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/assets/warrior-')) warriorAssets.push(request.url());
  });
  await page.goto('/?mode=command&arena=shieldwall&renderer=webgl');
  await expect(page.getByLabel('Inspect warrior')).toBeVisible({ timeout: 45_000 });
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
  await page.getByRole('button', { name: 'Close inspection' }).click();
  const projection = page.locator('output[data-entity-id="reed-wall-1"]');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });
  await expect(projection).toHaveAttribute('data-warrior-art', 'stock');
  expect(warriorAssets.some((url) => new URL(url).pathname === previewAsset)).toBe(false);
});

async function openSkirmishPreview(page: Page) {
  const previewResponses: number[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === previewAsset) previewResponses.push(response.status());
  });

  await page.setViewportSize({ width: 1640, height: 1080 });
  await page.goto('/?mode=command&arena=skirmish&warriorArt=spearman&renderer=webgl');
  await expect(
    page.getByText('Norse spearman preview · drag to orbit · scroll to zoom'),
  ).toBeVisible();
  await expect(page.getByLabel('Inspect warrior')).toHaveValue('reed-wall-1', { timeout: 45_000 });

  const projection = page.locator('output[data-entity-id="reed-wall-1"]');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });
  await expect(projection).toHaveAttribute('data-warrior-art', 'spearman-preview');
  await expect.poll(() => previewResponses).toEqual([200]);
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  return { projection, canvas };
}

async function captureSkirmishAngles(
  page: Page,
  projection: Locator,
  canvas: Locator,
  angles: readonly string[],
) {
  const anglePicker = page.getByLabel('Warrior angle');
  for (const angle of angles) {
    await anglePicker.selectOption(angle);
    await expect(projection).toHaveAttribute('data-warrior-art', 'spearman-preview');
    await canvas.screenshot({ path: test.info().outputPath(`skirmish-${angle}.png`) });
  }
}

test('shows the Norse spearman and its close angles in the 12v12 skirmish', async ({ page }) => {
  test.setTimeout(150_000);
  const { projection, canvas } = await openSkirmishPreview(page);
  await canvas.screenshot({ path: test.info().outputPath('skirmish-close.png') });
  await captureSkirmishAngles(page, projection, canvas, ['face', 'grip', 'front']);
});

test('shows the Norse spearman equipment and rear angles in the 12v12 skirmish', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const { projection, canvas } = await openSkirmishPreview(page);
  await captureSkirmishAngles(page, projection, canvas, ['spear', 'shield', 'back']);
});

test('keeps the Norse spearman preview through a march in the 12v12 skirmish', async ({ page }) => {
  test.setTimeout(150_000);
  const { projection, canvas } = await openSkirmishPreview(page);
  await page.getByRole('button', { name: 'Focus group' }).click();
  await canvas.screenshot({ path: test.info().outputPath('skirmish-formation.png') });

  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('10');
  await page.getByRole('button', { name: 'Withdraw facing held' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(projection).toHaveAttribute('data-pose-clip', 'GuardMarch', { timeout: 30000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await expect(projection).toHaveAttribute('data-warrior-art', 'spearman-preview');
  await canvas.screenshot({ path: test.info().outputPath('skirmish-march.png') });
  await expect(page.getByRole('link', { name: 'Restart 12v12' })).toHaveAttribute(
    'href',
    /arena=skirmish.*warriorArt=spearman/,
  );
});
