import { expect, test } from '@playwright/test';

test('changes autonomous defense while the line holds its place', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=engagement-stance&renderer=webgl');
  await expect(page.getByText('Engagement Stances · Frontal attack')).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-stance-defender');
  const stance = page.getByRole('combobox', { name: /^Engagement stance/ });
  await expect(stance).toHaveValue('attack-when-engaged');
  await stance.selectOption('remain-passive');
  await page.getByRole('button', { name: 'Hold position' }).click();
  const commands = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(commands.getByText('accepted', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const log = page.getByRole('list', { name: 'Recent melee impacts' });
  await expect(log.getByText('shield block', { exact: true }).first()).toBeVisible({
    timeout: 45_000,
  });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(log.getByText(/reed-stance-defender-1 →/)).toHaveCount(0);
  await expect(stance).toHaveValue('remain-passive');

  await stance.selectOption('attack-on-sight');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(log.getByText(/reed-stance-defender-1 →/).first()).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(stance).toHaveValue('attack-on-sight');
  const details = page.getByRole('region', { name: 'Group and warrior details' });
  await expect(details.getByText('X 0.00, Z 0.00 m', { exact: true })).toBeVisible();
});
