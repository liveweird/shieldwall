import { expect, test } from '@playwright/test';

test('merges both groups only after the courier reaches the second receiver', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=messenger-regroup&renderer=webgl');
  await expect(page.getByText('Messenger Regroup · Two-stop orders')).toBeVisible();
  const channel = page.getByRole('region', { name: 'Messenger order channel' });
  const group = page.getByLabel('Selected group');
  const line = group.locator('option[value="reed-gate-line"]');
  const source = group.locator('option[value="reed-gate-merge-source"]');
  const courier = channel.locator('[data-delivery-kind="courier"]');

  await channel.getByRole('button', { name: 'Select recipient' }).click();
  await expect(group).toHaveValue('reed-gate-line');
  await expect(channel.getByLabel('Delivery method')).toHaveValue('courier');
  await page.getByText('Manage groups', { exact: true }).click();
  await page.getByLabel('Source group').selectOption('reed-gate-merge-source');
  await page.getByRole('button', { name: 'Merge into selected group' }).click();
  await expect(courier).toHaveAttribute('data-delivery-status', 'pending');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(courier).toHaveAttribute('data-target-acknowledged-tick', /\d+/, {
    timeout: 45_000,
  });
  await expect(courier).toHaveAttribute('data-delivery-status', 'outbound');
  await expect(page.getByText('Group change awaiting delivery.', { exact: false })).toBeVisible();
  await expect(line).toContainText('3 members');
  await expect(source).toHaveCount(1);

  await expect(courier).toHaveAttribute('data-delivery-status', 'delivered', { timeout: 45_000 });
  await expect(source).toHaveCount(0);
  await expect(line).toContainText('4 members');
  await expect(channel.getByText('Holding position', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
