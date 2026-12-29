import { expect, test } from '@playwright/test';

test('redirects a marching line after the courier catches its moving recipient', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios' }).click();
  await page.getByRole('link', { name: 'Messenger Pursuit', exact: true }).click();
  await expect(page.getByText('Messenger Pursuit · Marching recipient')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Restart Messenger Pursuit' })).toBeVisible();

  const channel = page.getByRole('region', { name: 'Messenger order channel' });
  const recipientOrder = channel.getByText('Recipient order').locator('..').locator('dd');
  const method = channel.getByRole('combobox', { name: 'Delivery method' });
  const play = page.getByRole('button', { name: '1×', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const issueMove = page.getByRole('button', { name: 'Issue move' });
  const marchOrder = 'Move to X 12, Z 9.5';
  const redirectOrder = 'Move to X 4, Z 3.5';

  await channel.getByRole('button', { name: 'Prepare march by voice' }).click();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-gate-line');
  await expect(method).toHaveValue('voice');
  await issueMove.click();
  await expect(recipientOrder).toHaveText('Holding position');
  await play.click();
  await expect(channel.locator('[data-delivery-kind="voice"]')).toHaveAttribute(
    'data-delivery-status',
    'delivered',
    { timeout: 45_000 },
  );
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(recipientOrder).toHaveText(marchOrder);

  await channel.getByRole('button', { name: 'Prepare redirect by courier' }).click();
  await expect(method).toHaveValue('courier');
  await issueMove.click();
  const courier = channel.locator('[data-delivery-kind="courier"]');
  await expect(courier).toHaveAttribute('data-delivery-status', 'pending');
  await expect(recipientOrder).toHaveText(marchOrder);

  await play.click();
  await expect(courier).toHaveAttribute('data-delivery-status', 'outbound');
  await expect(recipientOrder).toHaveText(marchOrder);
  const rendezvous = courier.locator('[data-rendezvous-x]');
  const firstRendezvous = await rendezvous.evaluate((node: HTMLElement) => ({
    x: Number(node.dataset.rendezvousX),
    z: Number(node.dataset.rendezvousZ),
  }));
  await expect(courier).toHaveAttribute('data-delivery-status', 'delivered', { timeout: 60_000 });
  await expect(recipientOrder).toHaveText(redirectOrder);

  const finalRendezvous = await rendezvous.evaluate((node: HTMLElement) => ({
    x: Number(node.dataset.rendezvousX),
    z: Number(node.dataset.rendezvousZ),
  }));
  expect(
    Math.hypot(finalRendezvous.x - firstRendezvous.x, finalRendezvous.z - firstRendezvous.z),
  ).toBeGreaterThan(1);
  const runner = await channel.locator('[data-runner-x]').evaluate((node: HTMLElement) => ({
    x: Number(node.dataset.runnerX),
    z: Number(node.dataset.runnerZ),
  }));
  expect(Math.hypot(runner.x - finalRendezvous.x, runner.z - finalRendezvous.z)).toBeLessThan(2.2);
  expect(errors).toEqual([]);
});
