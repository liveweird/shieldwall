import { expect, test, type Locator, type Page } from '@playwright/test';

const RECIPIENT_GROUP_ID = 'reed-gate-line';

function delivery(
  page: Page,
  kind: 'voice' | 'courier',
  status: 'pending' | 'speaking' | 'outbound' | 'delivered' | 'failed' | 'cancelled',
) {
  return page.locator(`[data-delivery-kind="${kind}"][data-delivery-status="${status}"]`).last();
}

async function issueRecipientMove(page: Page) {
  await expect(page.getByLabel('Selected group')).toHaveValue(RECIPIENT_GROUP_ID);
  await expect(page.getByLabel('Destination X')).toHaveValue('4');
  await expect(page.getByLabel('Destination Z')).toHaveValue('-10');
  await page.getByRole('button', { name: 'Issue move' }).click();
}

async function expectRecipientHolding(channel: Locator) {
  await expect(channel.getByText('Holding position', { exact: true })).toBeVisible();
}

test('compares a failed voice call with a paused physical courier delivery', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=messenger-gate&renderer=webgl');
  await expect(page.getByText('Messenger Gate · Clear passage')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Gate conditions' })).toHaveValue('clear');
  const channel = page.getByRole('region', { name: 'Messenger order channel' });
  const destination = page.locator('.shieldwall-battlefield__destination');
  const runner = channel.locator('[data-runner-x]');
  await expect(channel).toBeVisible({ timeout: 45_000 });
  await expect(page.getByLabel('Selected group')).toHaveValue(RECIPIENT_GROUP_ID);
  await expect(page.getByRole('combobox', { name: 'Delivery method' })).toHaveValue('voice');

  await issueRecipientMove(page);
  await expect(delivery(page, 'voice', 'pending')).toBeVisible();
  await expectRecipientHolding(channel);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(delivery(page, 'voice', 'failed')).toBeVisible({ timeout: 60_000 });
  await expectRecipientHolding(channel);

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('combobox', { name: 'Delivery method' }).selectOption('courier');
  await issueRecipientMove(page);
  await expect(delivery(page, 'courier', 'pending')).toBeVisible();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(delivery(page, 'courier', 'outbound')).toBeVisible({ timeout: 30_000 });
  await expectRecipientHolding(channel);
  await expect(destination).not.toHaveAttribute('data-x');

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const pausedX = await runner.getAttribute('data-runner-x');
  const pausedZ = await runner.getAttribute('data-runner-z');
  await page.waitForTimeout(500);
  await expect(runner).toHaveAttribute('data-runner-x', pausedX ?? '');
  await expect(runner).toHaveAttribute('data-runner-z', pausedZ ?? '');
  await expect(delivery(page, 'courier', 'outbound')).toBeVisible();
  await expectRecipientHolding(channel);

  await page.getByRole('button', { name: '4×', exact: true }).click();
  const delivered = delivery(page, 'courier', 'delivered');
  await expect(delivered).toBeVisible({ timeout: 90_000 });
  await expect(delivered).toContainText('Delivered at tick');
  await expect(channel).toContainText('Move to X 4, Z -10');
  await expect(channel).toContainText('Idle away from muster');

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Select runner' }).click();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-gate-runner');
  await expect(page.getByLabel('Destination X')).toHaveValue('0');
  await expect(page.getByLabel('Destination Z')).toHaveValue('7.5');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(delivery(page, 'courier', 'pending')).toHaveCount(0);
  await expect(destination).toHaveAttribute('data-x', '0');
  expect(errors).toEqual([]);
});

test('shows physical interception as a failed guarded delivery', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=messenger-gate&courier-layout=guarded&renderer=webgl');
  await expect(page.getByText('Messenger Gate · Guarded passage')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Gate conditions' })).toHaveValue('guarded');
  const channel = page.getByRole('region', { name: 'Messenger order channel' });
  await page.getByRole('combobox', { name: 'Delivery method' }).selectOption('courier');
  await issueRecipientMove(page);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(delivery(page, 'courier', 'outbound')).toBeVisible({ timeout: 30_000 });
  const failed = delivery(page, 'courier', 'failed');
  await expect(failed).toBeVisible({ timeout: 90_000 });
  await expect(failed).toContainText('Failed at tick');
  await expect(channel).toContainText('Runner unavailable');
  await expect(page.getByRole('button', { name: 'Select runner' })).toBeDisabled();
  await expectRecipientHolding(channel);
  expect(errors).toEqual([]);
});
