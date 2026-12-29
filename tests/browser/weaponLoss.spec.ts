import { expect, test } from '@playwright/test';

test('drops the spear in the real Worker and shows the carried sword', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=weapon-loss&renderer=webgl');
  await expect(page.getByText('Weapon Loss · Release with a spare')).toBeVisible();
  await page.getByLabel('Inspect warrior').selectOption('reed-stance-defender-1');
  const readiness = page.getByRole('region', { name: 'Group and warrior details' });
  await expect(readiness.getByText('Norse spear', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Drop weapon' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const items = page.getByRole('list', { name: 'Visible weapons on the ground' });
  await expect(items.getByRole('listitem')).toContainText('Norse spear');
  await expect(readiness.getByText('Norse sword', { exact: true })).toBeVisible();
});
