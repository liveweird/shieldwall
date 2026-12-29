import { expect, test } from '@playwright/test';

test('recalls a runner from the gate and dispatches a fresh assignment after return', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=messenger-lifecycle&renderer=webgl');
  await expect(page.getByText('Messenger Return · Recall and reassignment')).toBeVisible();
  const channel = page.getByRole('region', { name: 'Messenger order channel' });
  const runner = channel.locator('[data-runner-z]');
  const courier = channel.locator('[data-delivery-kind="courier"]');
  const recipientOrder = channel.getByText('Recipient order').locator('..').locator('dd');
  const returned = channel.locator('[data-courier-return-status="returned"]');
  const recall = channel.getByRole('button', { name: 'Recall runner' });
  const reassign = channel.getByRole('button', { name: 'Prepare reassignment by courier' });
  const issueMove = page.getByRole('button', { name: 'Issue move' });

  await channel.getByRole('button', { name: 'Prepare assignment by courier' }).click();
  await issueMove.click();
  await expect(courier).toHaveAttribute('data-delivery-status', 'pending');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(courier).toHaveAttribute('data-delivery-status', 'outbound');
  await expect
    .poll(async () => Number(await runner.getAttribute('data-runner-z')), { timeout: 40_000 })
    .toBeLessThan(4);
  await recall.click();
  await expect(courier).toHaveAttribute('data-delivery-status', 'cancelled');
  await expect(recipientOrder).toHaveText('Holding position');
  await expect(reassign).toBeDisabled();
  await channel.getByRole('button', { name: 'Select runner' }).click();
  const route = page.locator('[data-route-preview-scene]');
  await expect(route).toHaveAttribute('data-endpoint-x', /.+/);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(returned).toBeVisible({ timeout: 45_000 });
  await expect(route).not.toHaveAttribute('data-endpoint-x', /.+/);

  await reassign.click();
  await issueMove.click();
  await expect(courier.filter({ hasText: 'Courier delivered' })).toBeVisible({ timeout: 45_000 });
  await expect(recipientOrder).toHaveText('Move to X -4, Z -10');
  await expect(courier.filter({ hasText: 'Courier cancelled' })).toHaveCount(1);
  expect(errors).toEqual([]);
});
