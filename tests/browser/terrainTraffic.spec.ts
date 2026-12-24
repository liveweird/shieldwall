import { expect, test } from '@playwright/test';

const moves = [
  { id: 'reed-0-line', x: '6', z: '-15' },
  { id: 'reed-1-line', x: '-6', z: '15' },
  { id: 'reed-2-line', x: '-5', z: '-19' },
  { id: 'reed-3-line', x: '5', z: '19' },
];

test('serializes four friendly moves through both stone gates via the real worker', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=terrain-traffic&renderer=webgl');
  await expect(page.getByText('Stone Gates · Coordinated passage drill')).toBeVisible();
  const selected = page.getByLabel('Selected group');
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  for (const { id, x, z } of moves) {
    await selected.selectOption(id);
    await page.getByLabel('Destination X').fill(x);
    await page.getByLabel('Destination Z').fill(z);
    if (id === moves[0].id) {
      await page.getByRole('button', { name: 'Preview route' }).click();
      await expect(page.getByText('Travel cost', { exact: false })).toBeVisible();
    }
    await page.getByRole('button', { name: 'Issue move' }).click();
  }
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(4);
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(4);
  await expect(movement).toContainText('blocked');
  await expect(position).toHaveText('X 2.00, Z -15.00 m');
  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect(movement).toHaveText('arrived', { timeout: 125_000 });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedTick = await tick.textContent();
  for (const { id, x, z } of moves) {
    await selected.selectOption(id);
    await expect(movement).toHaveText('arrived');
    await expect(position).toHaveText(`X ${x}.00, Z ${z}.00 m`);
  }
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await expect(tick).toHaveText(pausedTick!);
  expect(errors).toEqual([]);
});
