import { expect, test } from '@playwright/test';

test('exchanges two friendly formations through a gate with the real worker', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios' }).click();
  await page.getByRole('link', { name: 'Traffic training' }).click();
  await expect(page.getByText('Traffic training arena', { exact: true })).toBeVisible();

  const group = page.getByLabel('Selected group');
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const issue = page.getByRole('button', { name: 'Issue move' });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(group).toHaveValue('reed-line');
  await expect(position).toHaveText('X -7.00, Z 8.00 m');
  await page.getByLabel('Destination X').fill('-7');
  await page.getByLabel('Destination Z').fill('-9');
  await issue.click();
  await group.selectOption('reed-reserve');
  await expect(position).toHaveText('X -7.00, Z -9.00 m');
  await page.getByLabel('Destination Z').fill('8');
  await issue.click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(tick).toHaveText('0');

  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(2);
  await expect(movement).toHaveText('arrived', { timeout: 90_000 });
  await expect(position).toHaveText('X -7.00, Z 8.00 m');
  await group.selectOption('reed-line');
  await expect(movement).toHaveText('arrived', { timeout: 90_000 });
  await expect(position).toHaveText('X -7.00, Z -9.00 m');
  expect(errors).toEqual([]);
});
