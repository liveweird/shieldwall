import { expect, test } from '@playwright/test';

const crossings = [
  { label: 'Prepare south line', group: 'reed-south-line', x: '4.5', z: '18' },
  { label: 'Prepare north line', group: 'reed-north-line', x: '-3.5', z: '-16' },
  { label: 'Prepare south followers', group: 'reed-south-followers', x: '7', z: '15' },
] as const;

test('prepares and exchanges three lines through the shifting traffic drill', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=shifting-crossing&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios' }).click();
  await page.getByRole('link', { name: 'Shifting Traffic', exact: true }).click();
  await expect(page.getByText('Shifting Traffic · Bending ford')).toBeVisible();

  const orders = page.getByRole('region', { name: 'Shifting Traffic orders' });
  const selected = page.getByLabel('Selected group');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  for (const { label, group, x, z } of crossings) {
    await orders.getByRole('button', { name: label }).click();
    await expect(selected).toHaveValue(group);
    await expect(page.getByLabel('Destination X')).toHaveValue(x);
    await expect(page.getByLabel('Destination Z')).toHaveValue(z);
    await page.getByRole('button', { name: 'Issue move' }).click();
  }
  await expect(
    page.getByRole('region', { name: 'Command lifecycle' }).getByText('accepted', { exact: true }),
  ).toHaveCount(3);
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();

  const status = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  for (const { group, x, z } of crossings) {
    await selected.selectOption(group);
    await expect(status).toHaveText('arrived', { timeout: 120_000 });
    await expect(position).toHaveText(`X ${Number(x).toFixed(2)}, Z ${Number(z).toFixed(2)} m`);
  }
  expect(errors).toEqual([]);
});
