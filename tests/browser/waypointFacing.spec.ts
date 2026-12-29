import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ deviceScaleFactor: 2 });

async function screenPoint(canvas: Locator, offsetX: number, offsetY: number) {
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The battlefield canvas has no bounds.');
  return { x: bounds.x + bounds.width / 2 + offsetX, y: bounds.y + bounds.height / 2 + offsetY };
}

async function focusReserve(page: Page) {
  await page.goto('/?mode=command&renderer=webgl');
  const focus = page.getByRole('button', { name: 'Focus group' });
  await expect(focus).toBeEnabled({ timeout: 45_000 });
  await page.getByLabel('Selected group').selectOption('reed-reserve');
  await focus.click();
  return page.getByLabel('Tactical battlefield', { exact: true });
}

async function dragFacing(page: Page, canvas: Locator, anchor: { x: number; y: number }) {
  await page.keyboard.down('Control');
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(anchor.x + 55, anchor.y - 20, { steps: 6 });
  await expect(canvas).toHaveAttribute('data-facing-gesture', '');
  await page.mouse.up({ button: 'right' });
  await page.keyboard.up('Control');
  await expect(canvas).not.toHaveAttribute('data-facing-gesture');
}

async function shiftClick(page: Page, point: { x: number; y: number }) {
  await page.keyboard.down('Shift');
  await page.mouse.click(point.x, point.y);
  await page.keyboard.up('Shift');
}

test('Shift-left-click starts movement during play without opening the planner', async ({
  page,
}) => {
  const canvas = await focusReserve(page);
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const initialPosition = await position.textContent();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const stop = await screenPoint(canvas, -60, 45);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await shiftClick(page, stop);
  await expect(lifecycle).toContainText('Queue waypoint');
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  await expect(position).not.toHaveText(initialPosition!);
  await expect(page.getByRole('button', { name: 'Issue route' })).toHaveCount(0);
});

test('queues two clicks while paused and travels in order after resuming', async ({ page }) => {
  const canvas = await focusReserve(page);
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const initialPosition = await position.textContent();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  await shiftClick(page, await screenPoint(canvas, -65, 50));
  const firstX = await page.getByLabel('Destination X').inputValue();
  const firstZ = await page.getByLabel('Destination Z').inputValue();
  await shiftClick(page, await screenPoint(canvas, 48, 39));
  const x = Number(await page.getByLabel('Destination X').inputValue());
  const z = Number(await page.getByLabel('Destination Z').inputValue());
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(route).toHaveAttribute('data-endpoint-x', String(x));
  await expect(route).toHaveAttribute('data-endpoint-z', String(z));
  await expect(page.getByText('Route queued. Resume to move.')).toBeVisible();
  await expect(tick).toHaveText('0');
  await expect(position).toHaveText(initialPosition!);

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(2);
  await expect(
    page.getByText('Active intent', { exact: true }).locator('..').locator('dd'),
  ).toHaveText(`Move to X ${firstX}, Z ${firstZ} · 1 waypoint queued`);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(page.getByText('Movement', { exact: true }).locator('..').locator('dd')).toHaveText(
    'arrived',
  );
  await expect(position).toHaveText(`X ${x.toFixed(2)}, Z ${z.toFixed(2)} m`);
});

test('Shift-left-click adds a draft stop when the explicit planner is open', async ({ page }) => {
  test.setTimeout(90_000);
  const canvas = await focusReserve(page);
  const draft = page.getByRole('list', { name: 'Planned waypoints' });
  const route = page.locator('[data-route-preview-scene]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await page.getByRole('button', { name: 'Plan waypoints' }).click();
  await shiftClick(page, await screenPoint(canvas, -20, 15));
  await expect(draft.getByRole('listitem')).toHaveCount(1);

  const second = await screenPoint(canvas, 33, 18);
  await dragFacing(page, canvas, second);
  await expect(draft.getByRole('listitem')).toHaveCount(2);
  await expect(draft.getByRole('listitem').last()).toContainText(/Face [\d.]+°/);
  await expect(route).toHaveAttribute('data-facing-arrow-count', '1');
  await expect(lifecycle).toContainText('No commands submitted');

  const heading = (await draft.getByRole('listitem').last().textContent())?.match(
    /Face ([\d.]+)°/,
  )?.[1];
  if (!heading) throw new Error('The second waypoint has no facing.');
  await page.getByRole('button', { name: 'Issue route' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Movement', { exact: true }).locator('..').locator('dd')).toHaveText(
    'arrived',
  );
  await expect(page.getByLabel('Facing (degrees)')).toHaveValue(heading);
});

test('Control-right-drag anchors a single move and aims the arrival without panning', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const canvas = await focusReserve(page);
  const destination = page.locator('.shieldwall-battlefield__destination');
  const route = page.locator('[data-route-preview-scene]');
  const camera = page.locator('[data-camera-y]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });

  await page.getByRole('button', { name: 'Plan waypoints' }).click();
  const point = await screenPoint(canvas, 26, 19);
  await page.keyboard.down('Shift');
  await page.mouse.click(point.x, point.y, { button: 'right' });
  await page.keyboard.up('Shift');
  await expect(
    page.getByRole('list', { name: 'Planned waypoints' }).getByRole('listitem'),
  ).toHaveCount(1);
  const x = await page.getByLabel('Destination X').inputValue();
  const z = await page.getByLabel('Destination Z').inputValue();
  await page.getByRole('button', { name: 'Cancel plan' }).click();

  await expect(camera).toHaveAttribute('data-camera-x', /[\d.]+/);
  const cameraX = (await camera.getAttribute('data-camera-x'))!;
  await dragFacing(page, canvas, await screenPoint(canvas, 26, 19));
  await expect(camera).toHaveAttribute('data-camera-x', cameraX);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle).toContainText(/face [\d.]+° on arrival/);
  await expect(destination).toHaveAttribute('data-x', x);
  await expect(destination).toHaveAttribute('data-z', z);
  await expect(route).toHaveAttribute('data-facing-arrow-count', '1');
});
