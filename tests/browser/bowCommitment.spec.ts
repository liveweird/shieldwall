import { expect, test } from '@playwright/test';

test.describe.configure({ timeout: 240_000 });

test('switches CPU archer orders while retaining the same Combined Skirmish seed', async ({
  page,
}) => {
  const timeout = { timeout: 60_000 };
  await page.goto(
    '/?mode=command&arena=combined-skirmish&size=24&spectate=1&seed=13116&renderer=webgl',
  );
  const settings = page.getByRole('region', { name: 'Combined skirmish controls' });
  const doctrine = settings.getByRole('combobox', { name: 'CPU archer orders' });
  await expect(doctrine).toHaveValue('standard', timeout);
  await expect(
    page.getByText('M5 combined skirmish · 24 actors · CPU vs CPU · Seed 13116'),
  ).toBeVisible(timeout);
  await expect(page.locator('[data-arena-art]')).toBeVisible(timeout);

  await doctrine.selectOption('finish');
  await expect(page).toHaveURL(/arena=combined-skirmish.*seed=13116.*bow-commitment=1/);
  await expect(doctrine).toHaveValue('finish', timeout);
  await expect(
    page.getByText('M5 combined skirmish · 24 actors · CPU vs CPU · Seed 13116'),
  ).toBeVisible(timeout);
  await expect(page.locator('[data-arena-art]')).toBeVisible(timeout);
  await expect(page.getByRole('link', { name: 'Restart combined skirmish' })).toHaveAttribute(
    'href',
    /size=24.*spectate=1.*seed=13116.*bow-commitment=1/,
  );
});
