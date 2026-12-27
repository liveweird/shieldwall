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
  await expect(page.getByRole('button', { name: 'Harness horse' })).toBeEnabled({
    timeout: 45_000,
  });
  await expect(condition).toContainText('Cargo 120 kg');
  await page.getByRole('button', { name: 'Harness horse' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect.poll(() => harnessStatus.getAttribute('data-harness-phase')).toBe('harnessed');
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption('draft-horse-1');
  await page.waitForTimeout(500);
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('draft-cart-loaded.png') });

  const drive = page.getByRole('button', { name: 'Drive to marker' });
  await expect(drive).toBeEnabled();
  await drive.click();
  const animalStatus = page.getByRole('status', { name: 'Observed animal status' });
  await expect(animalStatus).toHaveAttribute('data-animal-activity', 'pulling');
  await page.getByRole('button', { name: 'Hold position', exact: true }).click();
  await expect(animalStatus).toHaveAttribute('data-animal-gait', 'stand');
  await expect(page.getByRole('button', { name: 'Unharness' })).toBeEnabled();
  await page.getByRole('button', { name: 'Unharness' }).click();
  await expect.poll(() => harnessStatus.getAttribute('data-harness-phase')).toBe('separate');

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
