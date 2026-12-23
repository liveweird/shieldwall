import { expect, test } from '@playwright/test';

test('renders, replaces and clears the selected group move destination', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&renderer=webgl');

  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const selectedGroup = page.getByLabel('Selected group');
  const destination = page.locator('.shieldwall-battlefield__destination');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');

  await expect(canvas).toBeVisible();
  await expect(page.getByRole('button', { name: 'Overlook' })).toBeEnabled({ timeout: 45_000 });
  await expect(selectedGroup).toHaveValue('reed-line');
  await expect(destination).not.toHaveAttribute('data-x');

  await page.getByLabel('Destination X').fill('-6');
  await page.getByLabel('Destination Z').fill('8');
  const overviewWithoutMarker = await canvas.screenshot();
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(destination).toHaveAttribute('data-x', '-6');
  await expect(destination).toHaveAttribute('data-z', '8');
  const overviewWithMarker = await canvas.screenshot();
  expect(overviewWithMarker.equals(overviewWithoutMarker)).toBe(false);

  await page.getByLabel('Destination X').fill('-5.5');
  await page.getByLabel('Destination Z').fill('8.5');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(destination).toHaveAttribute('data-x', '-5.5');
  await expect(destination).toHaveAttribute('data-z', '8.5');

  await selectedGroup.selectOption('reed-reserve');
  await expect(destination).not.toHaveAttribute('data-x');
  await selectedGroup.selectOption('reed-line');
  await expect(destination).toHaveAttribute('data-x', '-5.5');

  await page.getByRole('button', { name: 'Close inspection' }).click();
  const closeWithMarker = await canvas.screenshot();
  await page.getByRole('button', { name: 'Hold position' }).click();
  await expect(destination).not.toHaveAttribute('data-x');
  const closeWithoutMarker = await canvas.screenshot();
  expect(closeWithoutMarker.equals(closeWithMarker)).toBe(false);

  await page.getByLabel('Destination X').fill('-7');
  await page.getByLabel('Destination Z').fill('10');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(destination).toHaveAttribute('data-x', '-7');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await expect(destination).not.toHaveAttribute('data-x');
  expect(errors).toEqual([]);
});
