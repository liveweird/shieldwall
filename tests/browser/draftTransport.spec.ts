import { expect, test } from '@playwright/test';

test('harnesses and drives the loaded draft cart', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(
    '/?mode=command&arena=draft-transport&draft-profile=cart-v1&draft-load=loaded&draft-layout=lane&renderer=webgl',
  );
  await expect(page.getByText('Draft transport · Cart · Loaded · Level lane')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Vehicle' })).toHaveValue('cart-v1');
  await expect(page.getByRole('combobox', { name: 'Load' })).toHaveValue('loaded');
  await expect(page.getByRole('combobox', { name: 'Route' })).toHaveValue('lane');

  const harnessStatus = page.getByRole('status', { name: 'Draft harness status' });
  const condition = page.getByRole('status', { name: 'Vehicle condition' });
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  const hitch = rail.getByRole('button', { name: 'Harness horse', exact: true });
  const release = rail.getByRole('button', { name: 'Unharness', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(hitch).toBeEnabled({ timeout: 45_000 });
  await expect(hitch.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Harness horse', exact: true })).toHaveCount(1);
  await expect(release).toHaveCount(0);
  await expect(condition).toContainText('Cargo 120 kg');
  await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
  await page.getByLabel('Destination X').fill('3');
  await page.getByLabel('Destination Z').fill('7');
  await page.getByRole('button', { name: 'Add waypoint', exact: true }).click();
  const waypoints = page.getByRole('list', { name: 'Planned waypoints' });
  await expect(hitch).toBeDisabled();
  await expect(hitch).toHaveAccessibleDescription('Finish or cancel the waypoint plan.');
  await hitch.press('Enter');
  await hitch.press('Space');
  await expect(waypoints.getByRole('listitem')).toHaveText('X 3, Z 7');
  await expect(lifecycle.getByRole('listitem')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel plan', exact: true }).click();
  await expect(hitch).toBeEnabled();
  await hitch.click();
  await expect(harnessStatus).toContainText('Harness order queued. Choose 1× to start.');
  await expect(hitch).toBeDisabled();
  await expect(hitch).toHaveAccessibleDescription('A harness or unharness order is pending.');
  await hitch.press('Enter');
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect.poll(() => harnessStatus.getAttribute('data-harness-phase')).toBe('harnessed');
  await expect(hitch).toHaveCount(0);
  await expect(release).toBeEnabled();
  await expect(release.locator('svg[aria-hidden="true"]')).toBeVisible();
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption('draft-horse-1');
  await page.waitForTimeout(500);
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('draft-cart-loaded.png') });

  await expect(page.getByText('Enter X 0.00, Z -10.00 m, then choose Issue move.')).toBeVisible();
  await expect(page.getByLabel('Arrival heading (degrees)', { exact: true })).toHaveCount(0);
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('-10');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  const animalStatus = page.getByRole('status', { name: 'Observed animal status' });
  await expect(animalStatus).toHaveAttribute('data-animal-activity', 'pulling');
  await page.getByRole('button', { name: 'Hold position', exact: true }).click();
  await expect(animalStatus).toHaveAttribute('data-animal-gait', 'stand');
  await expect(release).toBeEnabled();
  await release.click();
  await expect.poll(() => harnessStatus.getAttribute('data-harness-phase')).toBe('separate');
  await expect(release).toHaveCount(0);
  await expect(hitch).toBeVisible();

  await page.getByRole('combobox', { name: 'Vehicle' }).selectOption('carriage-v1');
  await expect(page).toHaveURL(/draft-profile=carriage-v1/);
  await expect(page.getByText('Draft transport · Carriage · Loaded · Level lane')).toBeVisible();
  await expect(page.getByText('Cargo 180 kg', { exact: false })).toBeVisible();
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption('draft-horse-1');
  await page.waitForTimeout(500);
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('draft-carriage-loaded.png') });
  expect(errors).toEqual([]);
});

test('fire destroys the observed draft vehicle', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(
    '/?mode=command&arena=draft-transport&draft-profile=cart-v1&draft-load=loaded&draft-layout=fire&renderer=webgl',
  );
  const condition = page.getByRole('status', { name: 'Vehicle condition' });
  await expect(condition).toHaveAttribute('data-vehicle-status', 'intact', { timeout: 45_000 });
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(condition).toHaveAttribute('data-vehicle-status', 'destroyed', {
    timeout: 60_000,
  });
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption('draft-horse-1');
  await page.waitForTimeout(500);
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('draft-cart-destroyed.png') });
  expect(errors).toEqual([]);
});

test('requires a single driver with a clear path to the hitch', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?mode=command&arena=combined-skirmish&size=24&renderer=webgl');
  const groups = page.getByLabel('Selected group');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const projection = page.locator('[data-camera-z]');
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  const harness = rail.getByRole('button', { name: 'Harness horse', exact: true });
  const status = page.getByRole('status', { name: 'Draft harness status' });
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  async function project(groupId: string, warriorId: string) {
    await groups.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', warriorId);
    await canvas.scrollIntoViewIfNeeded();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('The tactical battlefield has no bounds.');
    return {
      x: bounds.x + bounds.width * Number(await projection.getAttribute('data-x-ratio')),
      y: bounds.y + bounds.height * Number(await projection.getAttribute('data-y-ratio')),
    };
  }
  const rider = await project('reed-rider', 'reed-rider-1');
  const driver = await project('reed-cart-team', 'reed-cart-driver');
  await expect(harness).toBeEnabled();
  await canvas.press('Escape');
  await page.mouse.move(Math.min(rider.x, driver.x) - 12, Math.min(rider.y, driver.y) - 12);
  await page.mouse.down();
  await page.mouse.move(Math.max(rider.x, driver.x) + 12, Math.max(rider.y, driver.y) + 12, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  await expect(harness).toHaveCount(0);
  await expect(status).toHaveText('Select the driver group alone to harness.');

  await groups.selectOption('reed-rider');
  await page.getByLabel('Destination X').fill('-11.99');
  await page.getByLabel('Destination Z').fill('27.69');
  await rail.getByRole('button', { name: 'Issue move', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(page.getByText('Movement', { exact: true }).locator('..').locator('dd')).toHaveText(
    'arrived',
    { timeout: 45_000 },
  );
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await groups.selectOption('reed-cart-team');
  await expect(harness).toBeDisabled();
  await expect(harness).toHaveAccessibleDescription(
    'The path from the driver to the vehicle is blocked.',
  );
  await harness.press('Enter');
  await expect(page.getByRole('region', { name: 'Command lifecycle' })).not.toContainText(
    'Harness reed-cart-horse',
  );
});
