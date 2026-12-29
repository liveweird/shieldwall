import { expect, test, type Locator, type Page } from '@playwright/test';

const RECIPIENT_GROUP_ID = 'reed-drill-line';
const COMMANDER_GROUP_ID = 'reed-command-post';

function delivery(
  page: Page,
  status: 'pending' | 'speaking' | 'delivered' | 'failed' | 'cancelled',
) {
  return page.locator(`[data-delivery-status="${status}"]`).last();
}

async function issueRecipientMove(page: Page) {
  await expect(page.getByLabel('Selected group')).toHaveValue(RECIPIENT_GROUP_ID);
  await expect(page.getByLabel('Destination X')).toHaveValue('4');
  await expect(page.getByLabel('Destination Z')).toHaveValue('-6');
  await page.getByRole('button', { name: 'Issue move' }).click();
}

async function waitForDelivery(page: Page, status: 'delivered' | 'failed' | 'cancelled') {
  const item = delivery(page, status);
  await expect(item).toBeVisible({ timeout: 60_000 });
  return item;
}

async function expectHeldRecipient(channel: Locator) {
  await expect(channel.getByText('Holding position', { exact: true })).toBeVisible();
}

test('delays a clear remote order and can cancel a pending call', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=voice-yard&renderer=webgl');
  await expect(page.getByText('Voice Yard · Clear call')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Voice conditions' })).toHaveValue('clear');
  const channel = page.getByRole('region', { name: 'Voice order channel' });
  const destination = page.locator('.shieldwall-battlefield__destination');
  const activeIntent = page.getByText('Active intent', { exact: true }).locator('..').locator('dd');
  await expect(channel).toBeVisible({ timeout: 45_000 });
  await expect(page.getByLabel('Selected group')).toHaveValue(RECIPIENT_GROUP_ID);

  await issueRecipientMove(page);
  const pending = delivery(page, 'pending');
  await expect(pending).toBeVisible();
  await expect(pending).toContainText('call starts at scheduled tick 1');
  await expectHeldRecipient(channel);
  await expect(destination).not.toHaveAttribute('data-x');

  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const play = buttons.find((button) => button.textContent?.trim() === '1×');
    const pause = buttons.find((button) => button.textContent?.trim() === 'Pause');
    if (!play || !pause) throw new Error('Expected the battle rate controls.');
    return new Promise<void>((resolve, reject) => {
      const observer = new MutationObserver(() => {
        if (!document.querySelector('[data-delivery-status="speaking"]')) return;
        observer.disconnect();
        window.clearTimeout(timeout);
        pause.click();
        resolve();
      });
      const timeout = window.setTimeout(() => {
        observer.disconnect();
        reject(new Error('The voice channel did not show a speaking frame.'));
      }, 15_000);
      observer.observe(document.body, { childList: true, subtree: true, attributes: true });
      play.click();
    });
  });
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(delivery(page, 'speaking')).toBeVisible();
  await expect(destination).not.toHaveAttribute('data-x');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const delivered = await waitForDelivery(page, 'delivered');
  await expect(delivered).toContainText('Delivered at tick 30');
  await expect(channel).toContainText('Move to X 4, Z -6');
  await expect(destination).toHaveAttribute('data-x', '4');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await page.getByLabel('Destination X').fill('-4');
  await page.getByLabel('Destination Z').fill('-6');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(delivery(page, 'pending')).toBeVisible();
  await expect(activeIntent).toHaveText('Move to X 4, Z -6');
  await expect(page.getByRole('button', { name: 'Cancel delivery' })).toBeEnabled();
  await page.getByRole('button', { name: 'Cancel delivery' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await waitForDelivery(page, 'cancelled');
  await expect(channel).toContainText('Move to X 4, Z -6');
  await expect(activeIntent).toHaveText('Move to X 4, Z -6');

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Hold position' }).click();
  await expect(delivery(page, 'pending')).toBeVisible();
  await expect(activeIntent).toHaveText('Move to X 4, Z -6');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await waitForDelivery(page, 'delivered');
  await expect(channel).toContainText('Holding position');
  await expect(activeIntent).toHaveText('Holding position');
  await expect(destination).not.toHaveAttribute('data-x');
  expect(errors).toEqual([]);
});

test('moves the commander closer after rain masks a call, then retries', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=voice-yard&voice-layout=rain&renderer=webgl');
  await expect(page.getByText('Voice Yard · Heavy rain')).toBeVisible();
  const channel = page.getByRole('region', { name: 'Voice order channel' });
  await issueRecipientMove(page);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await waitForDelivery(page, 'failed');
  await expectHeldRecipient(channel);

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Select commander' }).click();
  await expect(page.getByLabel('Selected group')).toHaveValue(COMMANDER_GROUP_ID);
  await expect(page.getByLabel('Destination X')).toHaveValue('0');
  await expect(page.getByLabel('Destination Z')).toHaveValue('0');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await expect(channel).toContainText('X 0.0, Z 0.0');

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Select recipient' }).click();
  await issueRecipientMove(page);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await waitForDelivery(page, 'delivered');
  await expect(channel).toContainText('Move to X 4, Z -6');
  expect(errors).toEqual([]);
});

test('the authored screen masks the receiver for the complete call', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=voice-yard&voice-layout=screen&renderer=webgl');
  await expect(page.getByText('Voice Yard · Screened receiver')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Voice conditions' })).toHaveValue('screen');
  await issueRecipientMove(page);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await waitForDelivery(page, 'failed');
  await expectHeldRecipient(page.getByRole('region', { name: 'Voice order channel' }));
  expect(errors).toEqual([]);
});

test('drafts a remote route with a battlefield click and delivers it only on issue', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=voice-yard&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const focus = page.getByRole('button', { name: 'Focus group' });
  const camera = page.locator('[data-camera-z]');
  const channel = page.getByRole('region', { name: 'Voice order channel' });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(focus).toBeEnabled({ timeout: 45_000 });
  await expect(page.getByLabel('Selected group')).toHaveValue(RECIPIENT_GROUP_ID);
  await expect(camera).toHaveAttribute('data-camera-z', /\d/);
  const overviewZ = await camera.getAttribute('data-camera-z');
  await focus.click();
  await expect(camera).not.toHaveAttribute('data-camera-z', overviewZ!);
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  await page.mouse.click(bounds.x + bounds.width / 2 - 60, bounds.y + bounds.height / 2 + 40);

  const draft = page.getByRole('list', { name: 'Planned waypoints' });
  await expect(draft.getByRole('listitem')).toHaveCount(1);
  await expect(lifecycle).toContainText('No commands submitted');
  await expectHeldRecipient(channel);

  const x = page.getByLabel('Destination X');
  const z = page.getByLabel('Destination Z');
  const first = `X ${await x.inputValue()}, Z ${await z.inputValue()}`;
  await x.fill('4');
  await z.fill('-6');
  await page.getByRole('button', { name: 'Add waypoint' }).click();
  await expect(draft.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Issue route' }).click();
  await expect(delivery(page, 'pending')).toBeVisible();
  await expectHeldRecipient(channel);

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await waitForDelivery(page, 'delivered');
  await expect(channel).toContainText(`Move to ${first} · 1 waypoint queued`);
});
