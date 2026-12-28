import { expect, test, type Page } from '@playwright/test';
import { completeFerryTransfer } from './ferryActions.js';

const WRECK_ID = 'reed-ferry';

async function moveSelectedGroup(page: Page, x: string, z: string): Promise<void> {
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const intent = page.getByText('Active intent', { exact: true }).locator('..').locator('dd');
  await expect(intent).toHaveText(`Move to X ${x}, Z ${z}`);
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 25_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

test('rescues a whole stranded group and leaves its cargo on the disabled hull', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry-rescue&renderer=webgl');
  await expect(page.getByText('Midchannel Rescue · Disabled shuttle')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Rescue trial' })).toHaveValue('disabled');
  const rescueStatus = page.getByRole('status', { name: 'Ferry rescue status' });
  const ferryStatus = page.getByRole('status', { name: 'Ferry transfer status' });
  const cargoStatus = page.getByRole('status', { name: 'Ferry cargo status' });
  await expect(rescueStatus).toHaveAttribute('data-wreck-status', 'intact', { timeout: 45_000 });

  await page.getByLabel('Selected group').selectOption('reed-relief-operator');
  await moveSelectedGroup(page, '4.5', '8');
  await page.getByRole('button', { name: 'Board relief ferry', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(rescueStatus).toHaveAttribute('data-relief-operator-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await moveSelectedGroup(page, '0', '8');
  await completeFerryTransfer(page, 'Board ferry', WRECK_ID);
  await completeFerryTransfer(page, 'Load cargo', WRECK_ID);
  await page.getByRole('button', { name: 'Cross to other landing' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(rescueStatus).toHaveAttribute('data-wreck-status', 'disabled', {
    timeout: 60_000,
  });
  await expect(ferryStatus).toHaveAttribute('data-ferry-phase', 'disabled');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${WRECK_ID}`);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Issue move' })).toBeDisabled();

  await page.getByLabel('Selected group').selectOption('reed-relief-operator');
  await expect(page.getByRole('button', { name: 'Approach disabled ferry' })).toBeEnabled();
  await page.getByRole('button', { name: 'Approach disabled ferry' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(rescueStatus).toHaveAttribute('data-relief-phase', 'alongside', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await page.getByRole('button', { name: 'Transfer stranded group' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(rescueStatus).toHaveAttribute('data-rescued-phase', 'aboard', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Issue move' })).toBeDisabled();

  await page.getByLabel('Selected group').selectOption('reed-relief-operator');
  await page.getByRole('button', { name: 'Return to relief landing' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(rescueStatus).toHaveAttribute('data-relief-phase', 'docked', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await page.getByRole('button', { name: 'Disembark rescued group' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(rescueStatus).toHaveAttribute('data-rescued-phase', 'empty', {
    timeout: 60_000,
  });
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${WRECK_ID}`);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Issue move' })).toBeEnabled();
  await moveSelectedGroup(page, '4.5', '12');
  await expect(rescueStatus).toHaveAttribute('data-relief-operator-phase', 'aboard');
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('midchannel-rescue.png') });
  expect(errors).toEqual([]);
});
