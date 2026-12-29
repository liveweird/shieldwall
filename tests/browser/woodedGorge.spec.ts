import { expect, test, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

test('moves the outnumbered wall through Wooded Gorge from the scenario library', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=ridge-fence&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('link', { name: 'Wooded Gorge', exact: true }).click();
  await expect(page).toHaveURL(/arena=wooded-gorge.*renderer=webgl/);
  await expect(page.getByText('Wooded Gorge · 8 versus 16')).toBeVisible();

  const groups = page.getByLabel('Selected group');
  await expect(groups.locator('option[value="reed-wall"]')).toHaveText('reed-wall · 6 members');
  await expect(groups.locator('option[value="reed-bow"]')).toHaveText('reed-bow · 2 members');
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');

  const terrain = page.locator('[data-terrain-ground-vertices]');
  await expect(terrain).toBeVisible({ timeout: 45_000 });
  await expect
    .poll(async () => Number(await terrain.getAttribute('data-terrain-ground-vertices')))
    .toBeGreaterThan(2_900);
  await expect
    .poll(async () => Number(await terrain.getAttribute('data-terrain-vegetation-meshes')))
    .toBeGreaterThan(0);
  await expect(terrain).toHaveAttribute('data-terrain-water-triangles', '0');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const inspected = page.locator('output[data-entity-id="reed-wall-1"][data-camera-y]');
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(inspected).toHaveAttribute('data-warrior-detail', 'low');
  const overviewY = Number(await inspected.getAttribute('data-camera-y'));
  await canvas.screenshot({ path: test.info().outputPath('gorge-overlook.png') });
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(inspected).toHaveAttribute('data-warrior-detail', 'high');
  await expect
    .poll(async () => Number(await inspected.getAttribute('data-camera-y')))
    .toBeLessThan(overviewY);
  await canvas.screenshot({ path: test.info().outputPath('gorge-close.png') });
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  expect(Number(await metric(page, 'Visible enemies').textContent())).toBeLessThan(16);

  await page.getByRole('button', { name: 'Prepare ridge defense' }).click();
  await expect(page.getByLabel('Destination X')).toHaveValue('11');
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText('Formation-width route', { exact: true })).toBeVisible();
  await expect(page.getByText(/Travel cost [\d.]+ dry-ground equivalent metres/)).toBeVisible();

  await page.getByRole('button', { name: 'Prepare floor defense' }).click();
  await expect(page.getByLabel('Destination X')).toHaveValue('-6');
  await expect(page.getByLabel('Destination Z')).toHaveValue('8');
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText('Single-file corridor', { exact: true })).toBeVisible();
  await expect(page.getByText(/Travel cost [\d.]+ dry-ground equivalent metres/)).toBeVisible();

  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const start = await position.textContent();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(position).not.toHaveText(start!);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect(errors).toEqual([]);
});
