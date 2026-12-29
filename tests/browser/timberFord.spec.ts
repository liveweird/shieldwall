import { expect, test } from '@playwright/test';

test('resumes a pending east crossing after the Worker observes the barrier collapse', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=return-crossing&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('link', { name: 'Timber Ford', exact: true }).click();
  await expect(page.getByText('Timber Ford · Opening passage')).toBeVisible();

  const orders = page.getByRole('region', { name: 'Timber Ford orders' });
  await orders.getByRole('button', { name: 'Prepare east lead' }).click();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-east-lead');
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText('Unreachable in known terrain', { exact: true })).toBeVisible();
  await expect(orders.getByText('East ford blocked by timber')).toBeVisible();

  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toContainText('blocked');
  await expect(orders.getByText('East ford open', { exact: true })).toBeVisible({
    timeout: 45_000,
  });

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText(/Travel cost/)).toBeVisible();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(movement).toHaveText('arrived', { timeout: 75_000 });
  await expect(
    page.getByText('Group position', { exact: true }).locator('..').locator('dd'),
  ).toHaveText('X 16.00, Z 7.50 m');
  expect(errors).toEqual([]);
});
