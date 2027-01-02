import { expect, test } from '@playwright/test';
import { confirmGroundCharge } from './groundCharge.js';

test('mounts, charges, and exposes the matched barricade trial', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl');
  await expect(page.getByText('Mounted approach · Open lane')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Approach layout' })).toHaveValue('open');

  const mountStatus = page.locator('[data-mount-phase]');
  await expect(page.getByRole('button', { name: 'Mount horse' })).toBeEnabled({
    timeout: 45_000,
  });
  await page.getByRole('button', { name: 'Mount horse' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect.poll(() => mountStatus.getAttribute('data-mount-phase')).toBe('mounted');

  const charge = page.getByRole('button', { name: 'Charge', exact: true });
  await expect(charge).toBeEnabled();
  expect(
    await charge.evaluate((button) => {
      const workspace = button.closest('.command-preview__workspace')!;
      return (
        button.getBoundingClientRect().right - workspace.getBoundingClientRect().left <=
        workspace.clientWidth + 1
      );
    }),
  ).toBe(true);
  await confirmGroundCharge(page, { x: 0, z: -10 });
  const animalStatus = page.getByRole('status', { name: 'Observed animal status' });
  await expect(animalStatus).toHaveAttribute('data-animal-activity', 'ridden');
  await expect.poll(() => animalStatus.getAttribute('data-animal-gait')).toBe('canter');
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await page.screenshot({ path: test.info().outputPath('mounted-open-charge.png') });

  await page.getByRole('combobox', { name: 'Approach layout' }).selectOption('barricaded');
  await expect(page).toHaveURL(/arena=mounted-horses.*mounted-layout=barricaded/);
  await expect(page.getByText('Mounted approach · Solid barricade')).toBeVisible();
  await expect(page.getByText('same rider, horse and target', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});
