import { expect, test, type Page } from '@playwright/test';

const FERRY_ID = 'reed-ferry';
const CARGO_ID = 'reed-supply-crate';

async function moveSelectedGroup(
  page: Page,
  x: string,
  z: string,
  beforePause?: () => Promise<void>,
) {
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await beforePause?.();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

async function completeTransfer(page: Page, buttonName: 'Board ferry' | 'Load cargo') {
  await expect(page.getByRole('button', { name: buttonName, exact: true })).toBeEnabled();
  await page.getByRole('button', { name: buttonName, exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const status =
    buttonName === 'Board ferry'
      ? page.getByRole('status', { name: 'Ferry transfer status' })
      : page.getByRole('status', { name: 'Ferry cargo status' });
  await expect(status).toHaveAttribute(
    'data-transfer-phase',
    buttonName === 'Board ferry' ? 'aboard' : 'idle',
  );
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

test('evacuates the crew from a blocked quay-fire wreck while cargo remains aboard', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry-fire&ferry-layout=occupied&renderer=webgl');
  await expect(page.getByText('Quay Fire · Occupied evacuation landing')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Evacuation landing' })).toHaveValue('occupied');
  const ferryStatus = page.getByRole('status', { name: 'Ferry transfer status' });
  const conditionStatus = page.getByRole('status', { name: 'Ferry condition status' });
  const cargoStatus = page.getByRole('status', { name: 'Ferry cargo status' });
  await expect(conditionStatus).toHaveAttribute('data-ferry-status', 'intact', {
    timeout: 45_000,
  });
  await expect(conditionStatus).toHaveAttribute('data-ferry-moored', 'true');
  await expect(conditionStatus).toContainText('Moored for evacuation');
  await expect(page.getByRole('button', { name: 'Cross to other landing' })).toBeDisabled();

  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await moveSelectedGroup(page, '0', '8');
  await completeTransfer(page, 'Board ferry');
  await completeTransfer(page, 'Load cargo');
  await expect(cargoStatus).toHaveAttribute('data-cargo-id', CARGO_ID);
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${FERRY_ID}`);

  await page.getByLabel('Selected group').selectOption('reed-landing-guard');
  await moveSelectedGroup(page, '-1.5', '8');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(conditionStatus).toHaveAttribute('data-ferry-status', 'destroyed', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(conditionStatus).toHaveAttribute('data-ferry-integrity', '0');
  await expect(conditionStatus).toContainText('Hull destroyed');
  await expect(ferryStatus).toHaveAttribute('data-transfer-phase', 'awaiting-landing');
  await expect(ferryStatus).toContainText('Evacuation is blocked');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${FERRY_ID}`);
  for (const action of [
    'Board ferry',
    'Cross to other landing',
    'Disembark',
    'Cancel transfer',
    'Load cargo',
    'Unload cargo',
  ]) {
    await expect(page.getByRole('button', { name: action, exact: true })).toBeDisabled();
  }
  await moveSelectedGroup(page, '-6', '11', () =>
    expect(ferryStatus).toHaveAttribute('data-transfer-phase', 'empty', { timeout: 60_000 }),
  );
  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await moveSelectedGroup(page, '0', '12');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${FERRY_ID}`);
  await expect(conditionStatus).toHaveAttribute('data-ferry-status', 'destroyed');
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('quay-fire-evacuation.png') });
  expect(errors).toEqual([]);
});
