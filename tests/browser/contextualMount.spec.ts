import { expect, test, type Page } from './battlefieldTest.js';

const ready = { timeout: 45_000 };

async function hoverHorse(
  page: Page,
  horseId: string,
  view: 'Close inspection' | 'Overlook' = 'Overlook',
) {
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption(horseId);
  await page.getByRole('button', { name: view, exact: true }).click();
  await expect(page.getByRole('status', { name: 'Observed animal status' })).toHaveAttribute(
    'data-animal-horse-detail',
    view === 'Overlook' ? 'low' : 'high',
    ready,
  );
  const projection = page.locator('[data-mount-entity-id]');
  await expect(projection).toHaveAttribute('data-mount-entity-id', horseId, ready);
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  const point = {
    x: bounds.x + bounds.width * Number(await projection.getAttribute('data-mount-x-ratio')),
    y: bounds.y + bounds.height * Number(await projection.getAttribute('data-mount-y-ratio')),
  };
  await page.mouse.move(point.x, point.y);
  await expect(canvas).toHaveAttribute('data-mount-target-id', horseId);
  return { canvas, point };
}

for (const [view, detail] of [
  ['Close inspection', 'high'],
  ['Overlook', 'low'],
] as const) {
  test(`clicks the visible ${detail}-detail horse to mount exactly once while paused`, async ({
    page,
  }) => {
    await page.goto('/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl');
    const railMount = page.getByRole('button', { name: 'Mount horse', exact: true });
    await expect(railMount).toBeEnabled(ready);
    const { canvas, point } = await hoverHorse(page, 'reed-mount-1', view);
    await expect(canvas).toHaveAttribute('data-pointer-action', 'mount');
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    const orders = lifecycle.getByRole('listitem');
    await page.mouse.click(point.x, point.y);
    await expect(orders).toHaveCount(1);
    await expect(orders.first()).toContainText('Mount reed-rider-1 on reed-mount-1');
    await expect(orders.first().getByText('accepted', { exact: true })).toBeVisible();
    await expect(railMount).toBeDisabled();
    await expect(canvas).toHaveAttribute('data-pointer-action', 'mount-unavailable');

    await page.mouse.click(point.x, point.y);
    await expect(page.locator('.command-preview__field-hints')).toHaveText(
      'A mount or dismount order is pending.',
    );
    await expect(orders).toHaveCount(1);
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    await expect(tick).toHaveText('0');
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(page.locator('[data-mount-phase]')).toHaveAttribute(
      'data-mount-phase',
      'mounted',
      ready,
    );
  });
}

test('a distant horse click never mounts the ready horse next to the rider', async ({ page }) => {
  await page.goto('/?mode=command&arena=mounted-passage&renderer=webgl');
  const group = page.getByLabel('Selected group');
  await expect(group).toHaveValue('reed-south-rider', ready);
  const railMount = page.getByRole('button', { name: 'Mount horse', exact: true });
  await expect(railMount).toBeEnabled(ready);
  const far = await hoverHorse(page, 'reed-north-horse');
  await expect(far.canvas).toHaveAttribute('data-pointer-action', 'mount-unavailable');
  await page.mouse.click(far.point.x, far.point.y);
  await expect(page.locator('.command-preview__field-hints')).toHaveText(
    'Move the rider within 2.4 m of the horse.',
  );
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByRole('listitem')).toHaveCount(0);
  await expect(railMount).toBeEnabled();

  const near = await hoverHorse(page, 'reed-south-horse');
  await expect(near.canvas).toHaveAttribute('data-pointer-action', 'mount');
  await page.mouse.click(near.point.x, near.point.y);
  const orders = lifecycle.getByRole('listitem');
  await expect(orders).toHaveCount(1);
  await expect(orders.first()).toContainText('Mount reed-south-rider-1 on reed-south-horse');
  await expect(orders.first().getByText('accepted', { exact: true })).toBeVisible();
});

test('keeps a paused waypoint draft until the player cancels it before mounting', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl');
  const mount = page.getByRole('button', { name: 'Mount horse', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  await expect(mount).toBeEnabled(ready);
  await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
  for (const [x, z] of [
    [2, 8],
    [3, 7],
  ]) {
    await page.getByLabel('Destination X').fill(String(x));
    await page.getByLabel('Destination Z').fill(String(z));
    await page.getByRole('button', { name: 'Add waypoint', exact: true }).click();
  }
  const waypoints = page.getByRole('list', { name: 'Planned waypoints' });
  await expect(waypoints.getByRole('listitem')).toHaveText(['X 2, Z 8', 'X 3, Z 7']);
  await expect(mount).toBeDisabled();
  await expect(mount).toHaveAccessibleDescription('Finish or cancel the waypoint plan.');
  await mount.press('Enter');
  await mount.press('Space');
  await expect(waypoints.getByRole('listitem')).toHaveText(['X 2, Z 8', 'X 3, Z 7']);
  await expect(orders).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel plan', exact: true }).click();
  await expect(waypoints).toHaveCount(0);
  await expect(mount).toBeEnabled();
  await mount.press('Enter');
  await expect(orders).toHaveCount(1);
  await expect(orders.first()).toContainText('Mount reed-rider-1 on reed-mount-1');
  await expect(orders.first().getByText('accepted', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Battle tick', { exact: true }).locator('..').locator('strong'),
  ).toHaveText('0');
});
