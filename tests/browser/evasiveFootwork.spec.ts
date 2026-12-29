import { expect, test } from '@playwright/test';

test('inspects an evasion miss and a loaded hit after moving on sloping mud', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=evasion-trial&renderer=webgl');
  const panel = page.getByRole('region', { name: 'Evasion inspection' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-evasion-x]')).toHaveAttribute('data-evasion-x', '0');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(panel.locator('[data-evasion-result]')).toHaveAttribute(
    'data-evasion-result',
    'miss',
    { timeout: 45_000 },
  );
  await expect(panel.locator('[data-evasion-x]')).toContainText('X -0.58 m');
  await page.goto(
    '/?mode=command&arena=evasion-trial&evasion-ground=poor&evasion-load=loaded&renderer=webgl',
  );
  await expect(panel.getByLabel('Footing')).toHaveValue('poor');
  await expect(panel.getByLabel('Load and condition')).toHaveValue('loaded');
  await expect(panel.locator('[data-evasion-x]')).toHaveAttribute('data-evasion-x', '0');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(panel.locator('[data-evasion-result]')).toHaveAttribute(
    'data-evasion-result',
    'hit',
    { timeout: 45_000 },
  );
  await expect(panel.locator('[data-evasion-x]')).toContainText('X -0.23 m');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
});
