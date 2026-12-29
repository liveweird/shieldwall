import { expect, test } from '@playwright/test';

const crossings = [
  { bank: 'north', x: '-3.5', z: '-7.5' },
  { bank: 'south', x: '4.5', z: '7.5' },
] as const;

test('previews the bending ford and exchanges both lines through the battle Worker', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=shallow-crossing&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios' }).click();
  await page.getByRole('link', { name: 'Shifting Crossing', exact: true }).click();
  await expect(page.getByText('Shifting Crossing · Bending ford')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Restart Shifting Crossing' })).toBeVisible();

  const selected = page.getByLabel('Selected group');
  const orders = page.getByRole('region', { name: 'Shifting Crossing orders' });
  const scenePreview = page.locator('[data-route-preview-scene]');
  const destination = page.locator('.shieldwall-battlefield__destination');
  for (const { bank, x, z } of crossings) {
    await orders.getByRole('button', { name: `Prepare ${bank} line` }).click();
    await expect(selected).toHaveValue(`reed-${bank}-line`);
    await expect(page.getByLabel('Destination X')).toHaveValue(x);
    await expect(page.getByLabel('Destination Z')).toHaveValue(z);
    await page.getByRole('button', { name: 'Preview route' }).click();
    await expect(page.getByText(/Travel cost/)).toBeVisible();
    await expect(scenePreview).toHaveAttribute('data-kind', /^(formation|single-file)$/);
    await expect(scenePreview).toHaveAttribute('data-waypoint-count', /^(?:[3-9]|[1-9]\d+)$/);
    await expect(scenePreview).toHaveAttribute('data-endpoint-x', x);
    await expect(scenePreview).toHaveAttribute('data-endpoint-z', z);

    await page.getByRole('button', { name: 'Issue move' }).click();
    await expect(destination).toHaveAttribute('data-x', x);
    await expect(destination).toHaveAttribute('data-z', z);
  }
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(
    page.getByText('Battle tick', { exact: true }).locator('..').locator('strong'),
  ).toHaveText('0');

  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  for (const { bank, x, z } of crossings) {
    await selected.selectOption(`reed-${bank}-line`);
    await expect(movement).toHaveText('arrived', { timeout: 120_000 });
    await expect(position).toHaveText(`X ${Number(x).toFixed(2)}, Z ${Number(z).toFixed(2)} m`);
    await expect(page.getByLabel('Files per rank')).toHaveValue('2');
  }
  expect(errors).toEqual([]);
});
