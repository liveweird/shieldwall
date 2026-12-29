import { expect, test } from '@playwright/test';

test('inspects actual facing and brace during a local rear warning', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=guard-trial&guard-layout=rear-warning&renderer=webgl');
  await expect(page.getByText('Guard Trial · Rear, ally warning')).toBeVisible();
  const panel = page.getByRole('region', { name: 'Guard inspection' });
  const defender = panel.locator('[data-guard-warrior="reed-guard-defender"]');
  const left = panel.locator('[data-guard-warrior="reed-guard-left"]');
  await expect(defender).toHaveAttribute('data-shield-braced', 'true');
  await expect(defender).toContainText('Facing 0°');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(defender).toContainText('Facing 180°', { timeout: 45_000 });
  await expect(defender).toHaveAttribute('data-shield-braced', 'false');
  await expect(left).toHaveAttribute('data-shield-braced', 'true');
  await expect(left).toContainText('Facing 0°');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
});
