import { expect, test } from '@playwright/test';

test('changes combat formation without replacing an Engage order', async ({ page }) => {
  await page.goto('/?mode=command&arena=frankish-archers&renderer=webgl');

  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const policy = page.getByRole('group', { name: 'Combat formation during Engage nearby' });
  const preserve = policy.getByRole('button', { name: 'Preserve formation', exact: true });
  const atWill = policy.getByRole('button', { name: 'Engage at will', exact: true });
  const engage = page.getByRole('button', { name: 'Engage nearby', exact: true });
  const active = page.getByText('Active intent', { exact: true }).locator('..').locator('dd');
  await expect(engage).toBeEnabled({ timeout: 45_000 });
  await expect(preserve).toHaveAttribute('aria-pressed', 'true');

  await engage.click();
  await atWill.click();
  await expect(atWill).toHaveAttribute('aria-pressed', 'true');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(2);
  await expect(active).toHaveText('Engaging nearby');

  await preserve.click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(3);
  await expect(preserve).toHaveAttribute('aria-pressed', 'true');
  await expect(active).toHaveText('Engaging nearby');
});
