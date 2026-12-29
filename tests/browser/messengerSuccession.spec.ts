import { expect, test } from '@playwright/test';

test('keeps the first packet in motion and hands the next packet to the successor', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=messenger-succession&renderer=webgl');
  await expect(page.getByText('Messenger Succession · Field command')).toBeVisible();
  const channel = page.getByRole('region', { name: 'Messenger order channel' });
  const issueMove = page.getByRole('button', { name: 'Issue move' });
  const commander = channel.locator('[data-commander-id]');
  const oldPacket = channel.locator('[data-courier-commander-id="reed-gate-commander"]');
  const newPacket = channel.locator('[data-courier-commander-id="reed-gate-successor-1"]');
  const succession = channel.locator('[data-commander-succession="assigned"]');

  await expect(commander).toHaveAttribute('data-commander-id', 'reed-gate-commander');
  await channel.getByRole('button', { name: 'Prepare assignment by courier' }).click();
  await issueMove.click();
  await channel.getByRole('button', { name: 'Prepare commander approach' }).click();
  await issueMove.click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(oldPacket).toHaveAttribute('data-delivery-status', 'outbound');

  await expect(succession).toBeVisible({ timeout: 60_000 });
  await expect(commander).toHaveAttribute('data-commander-id', 'reed-gate-successor-1');
  await expect(oldPacket).toHaveAttribute('data-delivery-status', 'delivered', { timeout: 45_000 });
  const successionTick = Number(await succession.getAttribute('data-commander-succession-tick'));
  const receiptTick = Number(await oldPacket.getAttribute('data-delivery-finished-tick'));
  expect(successionTick).toBeGreaterThan(0);
  expect(receiptTick).toBeGreaterThan(successionTick);

  await expect(channel.locator('[data-courier-return-status="returned"]')).toBeVisible({
    timeout: 45_000,
  });
  await expect(channel.locator('[data-courier-return-status="returned"]')).toHaveAttribute(
    'data-courier-return-commander-id',
    'reed-gate-successor-1',
  );
  await channel.getByRole('button', { name: 'Prepare reassignment by courier' }).click();
  await issueMove.click();
  await expect(newPacket).toHaveAttribute('data-delivery-status', 'delivered', { timeout: 45_000 });
  await expect(oldPacket).toHaveAttribute('data-delivery-status', 'delivered');
  expect(errors).toEqual([]);
});
