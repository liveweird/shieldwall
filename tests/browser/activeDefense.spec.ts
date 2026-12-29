import { expect, test } from '@playwright/test';

test('shows resolved shield and weapon interception in matched lanes', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=active-defense&renderer=webgl');
  const lane = page.getByRole('combobox', { name: /^Attack lane/ });
  const log = page.getByRole('list', { name: 'Recent melee impacts' });
  await expect(lane).toHaveValue('shield');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(log.locator('[data-melee-result="shield-deflect"]').first()).toBeVisible({
    timeout: 45_000,
  });

  await lane.selectOption('weapon');
  await expect(lane).toHaveValue('weapon');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(log.locator('[data-melee-result="weapon-parry"]').first()).toBeVisible({
    timeout: 45_000,
  });
});
