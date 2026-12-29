import { expect, test } from '@playwright/test';

test('identifies the first blocked waypoint in the estate route', async ({ page }) => {
  await page.goto('/?mode=command&arena=frankish-archers&renderer=webgl');
  await page.getByLabel('Selected group').selectOption('reed-wall');
  await page.getByRole('button', { name: 'Plan waypoints' }).click();
  for (const [x, z] of [
    [-6, 15],
    [-6, 11],
    [-1, 3],
  ]) {
    await page.getByLabel('Destination X').fill(String(x));
    await page.getByLabel('Destination Z').fill(String(z));
    await page.getByRole('button', { name: 'Add waypoint' }).click();
  }
  const draft = page.getByRole('list', { name: 'Planned waypoints' });
  await expect(draft.getByRole('listitem').nth(2)).toContainText('Unreachable in known terrain');
  await page.getByRole('button', { name: 'Issue route' }).click();
  await expect(
    page.getByText('No route to waypoint 3 at X -1.00, Z 3.00 m in known terrain.', {
      exact: true,
    }),
  ).toBeVisible();
});

test('plans two waypoints while paused and follows them with one command', async ({ page }) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&renderer=webgl');

  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const draft = page.getByRole('list', { name: 'Planned waypoints' });
  const destination = page.locator('.shieldwall-battlefield__destination');
  const renderedRoute = page.locator('.shieldwall-battlefield__route-preview');
  const x = page.getByLabel('Destination X');
  const z = page.getByLabel('Destination Z');
  const focus = page.getByRole('button', { name: 'Focus group' });

  await expect(focus).toBeEnabled({ timeout: 45_000 });
  await focus.click();
  await page.getByRole('button', { name: 'Plan waypoints' }).click();
  await x.fill('-7');
  await z.fill('10');
  await page.getByRole('button', { name: 'Add waypoint' }).click();
  await expect(page.getByRole('button', { name: 'Issue route' })).toBeDisabled();
  await expect(draft.getByRole('listitem')).toHaveText(['X -7, Z 10']);

  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The battlefield canvas has no bounds.');
  await page.mouse.click(bounds.x + bounds.width / 2 + 45, bounds.y + bounds.height / 2 + 25, {
    button: 'right',
  });
  await expect(draft.getByRole('listitem')).toHaveCount(2);
  const clickedX = await x.inputValue();
  const clickedZ = await z.inputValue();
  await expect(draft.getByRole('listitem').last()).toHaveText(`X ${clickedX}, Z ${clickedZ}`);
  await expect(renderedRoute).toHaveAttribute('data-endpoint-z', clickedZ);
  await expect(tick).toHaveText('0');
  await expect(lifecycle).toContainText('No commands submitted');

  await x.fill('-4');
  await z.fill('16');
  await page.getByRole('button', { name: 'Add waypoint' }).click();
  await expect(draft.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: 'Undo waypoint' }).click();
  await expect(draft.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Issue route' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(draft).toHaveCount(0);
  await expect(destination).toHaveAttribute('data-z', '10');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  await expect(destination).toHaveAttribute('data-x', clickedX);
  await expect(destination).toHaveAttribute('data-z', clickedZ);
  await expect(renderedRoute).not.toHaveAttribute('data-kind');
  await expect(destination).not.toHaveAttribute('data-x');
  expect(errors).toEqual([]);
});

test('keeps an invalid draft editable and clears a route replaced by Hold', async ({ page }) => {
  await page.goto('/?mode=command&renderer=webgl');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const draft = page.getByRole('list', { name: 'Planned waypoints' });
  const route = page.locator('.shieldwall-battlefield__route-preview');
  const destination = page.locator('.shieldwall-battlefield__destination');
  const x = page.getByLabel('Destination X');
  const z = page.getByLabel('Destination Z');
  const add = page.getByRole('button', { name: 'Add waypoint' });
  const issue = page.getByRole('button', { name: 'Issue route' });
  const normalRate = page.getByRole('button', { name: '1×', exact: true });

  await page.getByRole('button', { name: 'Plan waypoints' }).click();
  await x.fill('-7');
  await z.fill('16');
  await add.click();
  await x.fill('99');
  await add.click();
  await issue.click();
  await expect(lifecycle.getByText('rejected', { exact: true })).toHaveCount(1);
  await expect(draft.getByRole('listitem')).toHaveText([
    'X -7, Z 16',
    'X 99, Z 16 · Unreachable in known terrain',
  ]);

  await page.getByRole('button', { name: 'Undo waypoint' }).click();
  await x.fill('-12');
  await add.click();
  await issue.click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await normalRate.click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  await expect(route).toHaveAttribute('data-endpoint-x', '-12');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Hold position', exact: true }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await normalRate.click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(2);
  await expect(route).not.toHaveAttribute('data-kind');
  await expect(destination).not.toHaveAttribute('data-x');
});
