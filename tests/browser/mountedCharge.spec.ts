import { expect, test } from '@playwright/test';

test('plays the mounted charge through to a measured body contact', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(
    '/?mode=command&arena=mounted-charge&charge-layout=open&charge-load=ballast&renderer=webgl',
  );

  const calibration = page.getByRole('region', { name: 'Mounted charge calibration' });
  await expect(calibration.getByRole('combobox', { name: 'Approach' })).toHaveValue('open');
  await expect(calibration.getByRole('combobox', { name: 'Rider load and condition' })).toHaveValue(
    'ballast',
  );
  const mount = page.getByRole('button', { name: 'Mount horse' });
  await expect(mount).toBeEnabled({ timeout: 45_000 });
  await mount.click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const charge = page.getByRole('button', { name: 'Charge target' });
  await expect(charge).toBeEnabled();
  await charge.click();

  const result = calibration.locator('[data-mounted-charge-result="hit"]');
  await expect(result).toContainText(/m\/s.*kg.*Control.*Bonus \+/, { timeout: 20_000 });
  await page.screenshot({ path: test.info().outputPath('mounted-charge-ballast.png') });

  await calibration.getByRole('combobox', { name: 'Approach' }).selectOption('shield');
  await expect(page).toHaveURL(/charge-layout=shield.*charge-load=ballast/);
  await expect(calibration.getByRole('combobox', { name: 'Approach' })).toHaveValue('shield');
  expect(errors).toEqual([]);
});
