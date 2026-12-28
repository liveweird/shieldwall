import { expect, test } from '@playwright/test';

async function stageAtSourceLanding(page: import('@playwright/test').Page) {
  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('8');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

test('boards, crosses and disembarks the whole infantry group', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry&renderer=webgl');
  await expect(page.getByText('Ferry drill · Clear landings')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Receiving landing' })).toHaveValue('clear');
  await expect
    .poll(async () =>
      Number(
        await page
          .locator('[data-terrain-water-triangles]')
          .getAttribute('data-terrain-water-triangles'),
      ),
    )
    .toBeGreaterThan(0);

  const status = page.getByRole('status', { name: 'Ferry transfer status' });
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 45_000 });
  await stageAtSourceLanding(page);

  await expect(page.getByRole('button', { name: 'Board ferry' })).toBeEnabled();
  await page.getByRole('button', { name: 'Board ferry' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await page.getByRole('button', { name: 'Cross to other landing' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-ferry-phase', 'crossing');
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await page.getByRole('button', { name: 'Disembark' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'empty');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('-11');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await page.locator('canvas').screenshot({ path: test.info().outputPath('ferry-round-trip.png') });
  await page.getByRole('link', { name: 'Restart ferry drill' }).click();
  await expect(page.getByText('Ferry drill · Clear landings')).toBeVisible();
  await expect(status).toHaveAttribute('data-transfer-phase', 'empty', { timeout: 45_000 });
  expect(errors).toEqual([]);
});

test('keeps passengers aboard until an occupied landing clears', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry&ferry-layout=occupied&renderer=webgl');
  await expect(page.getByText('Ferry drill · Occupied receiving landing')).toBeVisible();
  const status = page.getByRole('status', { name: 'Ferry transfer status' });
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 45_000 });
  await stageAtSourceLanding(page);
  await page.getByRole('button', { name: 'Board ferry' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Cross to other landing' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-ferry-phase', 'crossing');
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Disembark' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'awaiting-landing');
  await expect(status).toContainText('Passengers remain aboard');
  await expect(page.getByRole('button', { name: 'Cancel transfer' })).toBeEnabled();

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Selected group').selectOption('reed-landing-guard');
  await page.getByLabel('Destination X').fill('6');
  await page.getByLabel('Destination Z').fill('-11');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'empty', { timeout: 60_000 });
  expect(errors).toEqual([]);
});
