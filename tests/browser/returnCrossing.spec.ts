import { expect, test } from '@playwright/test';

test('previews and executes both same-bank return routes through the Worker', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=shifting-crossing&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('link', { name: 'Return Crossing', exact: true }).click();
  await expect(page.getByText('Return Crossing · Two fords')).toBeVisible();

  const orders = page.getByRole('region', { name: 'Return Crossing orders' });
  const scene = page.locator('[data-route-preview-scene]');
  const group = page.getByLabel('Selected group');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const lanes = [
    { name: 'East', groupId: 'reed-east-return', x: '-15', z: '-12' },
    { name: 'West', groupId: 'reed-west-return', x: '15', z: '-10' },
  ] as const;

  for (const [index, { name, groupId, x, z }] of lanes.entries()) {
    await orders.getByRole('button', { name: `Prepare ${name.toLowerCase()} line` }).click();
    await expect(group).toHaveValue(groupId);
    await page.getByRole('button', { name: 'Preview route' }).click();
    await expect(scene).toHaveAttribute('data-waypoint-count', /^(?:[6-9]|[1-9]\d+)$/);
    await expect(scene).toHaveAttribute('data-endpoint-x', x);
    await expect(scene).toHaveAttribute('data-endpoint-z', z);
    if (index === 0)
      await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
        path: test.info().outputPath('return-crossing-route.png'),
      });
    await page.getByRole('button', { name: 'Issue move' }).click();
    await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
    if (index === 0) {
      await page.getByRole('button', { name: '1×', exact: true }).click();
      await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThan(5);
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
    }
  }

  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  for (const { groupId, x, z } of lanes) {
    await group.selectOption(groupId);
    await expect(movement).toHaveText('arrived', { timeout: 125_000 });
    await expect(position).toHaveText(`X ${Number(x).toFixed(2)}, Z ${Number(z).toFixed(2)} m`);
  }
  expect(errors).toEqual([]);
});
