import { expect, test, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function previewCost(page: Page) {
  await page.getByRole('button', { name: 'Preview route' }).click();
  const cost = page.getByText(/Travel cost [\d.]+ dry-ground equivalent metres/);
  await expect(cost).toBeVisible();
  return Number((await cost.textContent())?.match(/[\d.]+/u)?.[0]);
}

test('switches the matched barricade layout and moves through the real Worker', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=barricade-trial&layout=open&renderer=webgl');
  await expect(page.getByText('Barricade Trial · Open ground')).toBeVisible();
  const layout = page.getByRole('combobox', { name: 'Approach layout' });
  const groups = page.getByLabel('Selected group');
  await expect(groups).toHaveValue('reed-wall', { timeout: 45_000 });
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const start = await position.textContent();
  const x = await page.getByLabel('Destination X').inputValue();
  const z = await page.getByLabel('Destination Z').inputValue();
  const open = await previewCost(page);

  await layout.selectOption('barricaded');
  await expect(page).toHaveURL(/arena=barricade-trial.*layout=barricaded.*renderer=webgl/);
  await expect(page.getByText('Barricade Trial · Timber barricade')).toBeVisible();
  await expect(groups).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(position).toHaveText(start!);
  await expect(page.getByLabel('Destination X')).toHaveValue(x);
  await expect(page.getByLabel('Destination Z')).toHaveValue(z);
  expect(await previewCost(page)).toBeGreaterThan(open);

  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
  const projection = page.locator('output[data-entity-id="reed-wall-1"]');
  const tick = metric(page, 'Battle tick');
  const visibleEnemies = metric(page, 'Visible enemies');
  const contacts = await visibleEnemies.textContent();

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
  await canvas.screenshot({ path: test.info().outputPath('barricade-overlook.png') });
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high');
  await expect(visibleEnemies).toHaveText(contacts!);
  await expect(tick).toHaveText('0');
  await canvas.screenshot({ path: test.info().outputPath('barricade-close.png') });

  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect(errors).toEqual([]);
});
