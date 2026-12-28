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
  await expect(page.getByRole('button', { name: 'Load cargo', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Load cargo', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(cargoStatus).toHaveAttribute('data-cargo-id', CARGO_ID);
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'aboard:reed-ferry');
  await expect(cargoStatus).toHaveAttribute('data-transfer-phase', 'idle');
  await expect(cargoStatus).toContainText('Aboard reed-ferry');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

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
  await page.getByLabel('Selected group').selectOption('reed-landing-guard');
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
