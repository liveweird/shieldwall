import { expect, test } from '@playwright/test';

test('recovers a released weapon in the Worker and updates the receiving warrior', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=weapon-pickup&renderer=webgl');
  await expect(page.getByText('Weapon Recovery · Shared equipment')).toBeVisible();
  const inspect = page.getByLabel('Inspect warrior');
  await inspect.selectOption('reed-stance-defender-1');
  await page.getByRole('button', { name: 'Drop weapon' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const items = page.getByRole('list', { name: 'Visible weapons on the ground' });
  await expect(items.getByRole('listitem')).toContainText('Norse spear');
  await page.getByLabel('Selected group').selectOption('reed-stance-reserve');
  await inspect.selectOption('reed-stance-reserve-1');
  const recovery = items.getByRole('button', { name: 'Pick up' });
  await expect(recovery).toBeEnabled();
  await recovery.click();
  await expect(items).toHaveCount(0);
  const readiness = page.getByRole('region', { name: 'Group and warrior details' });
  await expect(readiness.getByText('Norse spear', { exact: true })).toBeVisible();
});
