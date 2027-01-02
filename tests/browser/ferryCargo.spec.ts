import { expect, test, type Page } from '@playwright/test';

const CARGO_ID = 'reed-supply-crate';

async function moveSelectedGroup(page: Page, x: string, z: string) {
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

async function stageAndBoardCrew(page: Page) {
  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await moveSelectedGroup(page, '0', '8');
  await page.getByRole('button', { name: 'Board ferry' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Ferry transfer status' })).toHaveAttribute(
    'data-transfer-phase',
    'aboard',
  );
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

async function loadAndCross(page: Page) {
  const ferryStatus = page.getByRole('status', { name: 'Ferry transfer status' });
  const cargoStatus = page.getByRole('status', { name: 'Ferry cargo status' });
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  const load = rail.getByRole('button', { name: 'Load cargo', exact: true });
  const unload = rail.getByRole('button', { name: 'Unload cargo', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  const loadOrder = orders.filter({ hasText: 'Load cargo on reed-ferry (reed-supply-crate)' });
  await expect(load).toBeEnabled();
  await expect(load.locator('svg')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load cargo', exact: true })).toHaveCount(1);
  await load.press('Enter');
  await expect(load).toHaveAccessibleDescription('A ferry order is pending.');
  await expect(loadOrder.getByText('accepted', { exact: true })).toBeVisible();
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'idle');
  await load.press('Space');
  await expect(loadOrder).toHaveCount(1);
  for (const name of ['Cross to other landing', 'Disembark']) {
    const action = page.getByRole('button', { name, exact: true });
    await expect(action).toBeDisabled();
    await expect(action).toHaveAccessibleDescription('A ferry order is pending.');
    await action.press('Enter');
  }
  await expect(lifecycle.getByText(/Cross on reed-ferry|Disembark from reed-ferry/)).toHaveCount(0);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(cargoStatus).toHaveAttribute('data-cargo-id', CARGO_ID);
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'aboard:reed-ferry');
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'idle');
  await expect(cargoStatus).toContainText('Aboard reed-ferry');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(load).toHaveCount(0);
  await expect(unload.locator('svg')).toBeVisible();

  await page.getByRole('button', { name: 'Cross to other landing' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(ferryStatus).toHaveAttribute('data-ferry-phase', 'crossing');
  await expect(ferryStatus).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'aboard:reed-ferry');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

async function disembarkCrew(page: Page) {
  await page.getByRole('button', { name: 'Disembark' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Ferry transfer status' })).toHaveAttribute(
    'data-transfer-phase',
    'empty',
  );
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

test('loads, shuttles and unloads the observed supply crate', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry-cargo&renderer=webgl');
  await expect(page.getByText('Ferry cargo · Clear cargo slot')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Receiving cargo slot' })).toHaveValue('clear');
  const cargoStatus = page.getByRole('status', { name: 'Ferry cargo status' });
  await expect(cargoStatus).toHaveAttribute('data-cargo-id', CARGO_ID, { timeout: 45_000 });
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'shore:south-landing');
  await expect(cargoStatus).toContainText('Staged at south-landing');
  await expect(page.getByText('Cargo 96 kg · Load with crate 96/320 kg')).toBeVisible();

  await stageAndBoardCrew(page);
  await expect(page.getByText('Cargo 96 kg · Load with crate 253/320 kg')).toBeVisible();
  await loadAndCross(page);

  await expect(page.getByRole('button', { name: 'Disembark' })).toBeEnabled();
  await disembarkCrew(page);
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'aboard:reed-ferry');
  await expect(page.getByRole('button', { name: 'Board ferry' })).toBeEnabled();
  await page.getByRole('button', { name: 'Board ferry' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Ferry transfer status' })).toHaveAttribute(
    'data-transfer-phase',
    'aboard',
  );
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'aboard:reed-ferry');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Unload cargo', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Unload cargo', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'shore:north-landing');
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'idle');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await disembarkCrew(page);
  await page.locator('canvas').screenshot({ path: test.info().outputPath('cargo-shuttle.png') });
  expect(errors).toEqual([]);
});

test('reserves cargo aboard until the occupied shore slot clears', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry-cargo&ferry-layout=occupied&renderer=webgl');
  await expect(page.getByText('Ferry cargo · Occupied cargo slot')).toBeVisible();
  const cargoStatus = page.getByRole('status', { name: 'Ferry cargo status' });
  await expect(cargoStatus).toHaveAttribute('data-cargo-id', CARGO_ID, { timeout: 45_000 });
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  const groups = page.getByLabel('Selected group');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const projection = page.locator('[data-camera-z]');
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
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
  const guard = await project('reed-landing-guard', 'reed-cargo-guard-1');
  const crew = await project('reed-ferry-crew', 'reed-passenger-1');
  await canvas.press('Escape');
  await expect(groups).toHaveValue('');
  await page.mouse.move(Math.min(guard.x, crew.x) - 12, Math.min(guard.y, crew.y) - 12);
  await page.mouse.down();
  await page.mouse.move(Math.max(guard.x, crew.x) + 12, Math.max(guard.y, crew.y) + 12, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  await expect(rail.getByRole('button', { name: 'Load cargo', exact: true })).toHaveCount(0);
  await expect(rail.getByRole('button', { name: 'Unload cargo', exact: true })).toHaveCount(0);
  await stageAndBoardCrew(page);
  await loadAndCross(page);

  await page.getByRole('button', { name: 'Unload cargo', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'awaiting-shore');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'aboard:reed-ferry');
  await expect(cargoStatus).toContainText('Cargo remains aboard');
  await expect(page.getByText(/Reserved by reed-ferry-crew r\d+ · Blocked/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel transfer' })).toBeEnabled();

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const unload = rail.getByRole('button', { name: 'Unload cargo', exact: true });
  await expect(unload).toHaveAccessibleDescription('A cargo transfer is in progress.');
  const cancel = page.getByRole('button', { name: 'Cancel transfer', exact: true });
  const cancelOrders = page
    .getByRole('region', { name: 'Command lifecycle' })
    .getByRole('listitem')
    .filter({ hasText: 'Cancel transfer on reed-ferry' });
  await cancel.click();
  await expect(cancel).toBeDisabled();
  await expect(cancel).toHaveAccessibleDescription('A cancel order is pending.');
  await expect(cancelOrders.getByText('accepted', { exact: true })).toBeVisible();
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'awaiting-shore');
  await cancel.press('Enter');
  await expect(cancelOrders).toHaveCount(1);
  await expect(cancelOrders.getByText('accepted', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'idle');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'aboard:reed-ferry');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await groups.selectOption('reed-landing-guard');
  await expect(unload).toHaveAccessibleDescription('Select the crew aboard the ferry.');
  const unloadOrders = page
    .getByRole('region', { name: 'Command lifecycle' })
    .getByRole('listitem')
    .filter({ hasText: 'Unload cargo from reed-ferry (reed-supply-crate)' });
  await unload.press('Enter');
  await expect(unloadOrders).toHaveCount(1);
  await groups.selectOption('reed-ferry-crew');
  await unload.click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'awaiting-shore');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await groups.selectOption('reed-landing-guard');
  await moveSelectedGroup(page, '6', '-11');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'shore:north-landing', {
    timeout: 60_000,
  });
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'idle');
  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await disembarkCrew(page);
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('cargo-occupied-clear.png') });
  expect(errors).toEqual([]);
});
