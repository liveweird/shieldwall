import { expect, test } from '@playwright/test';

test('mounts both riders and completes the opposing ford moves through the Worker', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=mounted-ford&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('link', { name: 'Mounted Passage', exact: true }).click();
  await expect(page.getByText('Mounted Passage · Two riders')).toBeVisible();

  const orders = page.getByRole('region', { name: 'Mounted Passage orders' });
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const mount = commands.getByRole('button', { name: 'Mount horse', exact: true });
  const selected = page.getByLabel('Selected group');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  for (const bank of ['south', 'north']) {
    await orders.getByRole('button', { name: `Prepare ${bank} rider` }).click();
    await expect(selected).toHaveValue(`reed-${bank}-rider`);
    const railHeight = await commands.evaluate((element) => element.getBoundingClientRect().height);
    await mount.click();
    await expect(mount).toBeDisabled();
    await expect(commands.locator('p')).toContainText('order is pending');
    expect(await commands.evaluate((element) => element.getBoundingClientRect().height)).toBe(
      railHeight,
    );
  }
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(orders.getByText('2 riders mounted', { exact: true })).toBeVisible();
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();

  await orders.getByRole('button', { name: 'Prepare south rider' }).click();
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText(/Travel cost/)).toBeVisible();
  await page.getByRole('button', { name: 'Issue move' }).click();
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const issuedTick = Number(await tick.textContent());
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThan(issuedTick + 5);
  await pause.click();

  await orders.getByRole('button', { name: 'Prepare north rider' }).click();
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toContainText('blocked');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(movement).toHaveText('arrived', { timeout: 100_000 });
  await selected.selectOption('reed-south-rider');
  await expect(movement).toHaveText('arrived');

  await pause.click();
  await page.getByText('Manage groups', { exact: true }).click();
  await page.getByLabel('Source group').selectOption('reed-north-rider');
  await page.getByRole('button', { name: 'Merge into selected group', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(selected.locator('option[value="reed-north-rider"]')).toHaveCount(0);
  const dismount = commands.getByRole('button', { name: 'Dismount', exact: true });
  await expect(dismount).toBeDisabled();
  await expect(dismount).toHaveAccessibleDescription(/split grouped riders/i);
  await expect(orders.getByText('2 riders mounted', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
