import { expect, test } from '@playwright/test';

test('recovers the exact visible weapon through the shared rail and updates the inspected warrior', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=weapon-pickup&renderer=webgl');
  await expect(page.getByText('Weapon Recovery · Shared equipment')).toBeVisible();
  const inspect = page.getByLabel('Inspect warrior');
  const group = page.getByLabel('Selected group');
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const drop = commands.getByRole('button', { name: 'Drop weapon', exact: true });
  const pickup = commands.getByRole('button', { name: 'Pick up weapon', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const rate = page.getByRole('button', { name: '1×', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const items = page.getByRole('list', { name: 'Visible weapons on the ground' });

  await group.selectOption('reed-stance-reserve');
  await inspect.selectOption('reed-stance-reserve-1');
  await expect(pickup).toBeDisabled();
  await expect(pickup).toHaveAccessibleDescription('No visible weapon to pick up.');
  await group.selectOption('reed-stance-defender');
  await inspect.selectOption('reed-stance-defender-1');
  await expect(drop.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Drop weapon', exact: true })).toHaveCount(1);
  await drop.click();
  await expect(drop).toBeDisabled();
  await expect(drop).toHaveAccessibleDescription('A weapon order is pending.');
  await drop.press('Enter');
  await drop.press('Space');
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);
  await expect(tick).toHaveText('0');
  await rate.click();
  await expect(items.getByRole('listitem')).toContainText('Norse spear');
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(drop).toHaveCount(0);
  await expect(pickup.locator('svg[aria-hidden="true"]')).toBeVisible();

  await group.selectOption('reed-stance-reserve');
  await inspect.selectOption('reed-stance-reserve-1');
  const groundWeaponId = await items.getByRole('listitem').getAttribute('data-ground-weapon-id');
  if (!groundWeaponId) throw new Error('The observed ground weapon has no identifier.');
  await expect(page.getByLabel('Weapon to pick up')).toHaveValue(groundWeaponId);
  await expect(pickup).toBeEnabled();
  await pickup.click();
  await expect(pickup).toBeDisabled();
  await expect(pickup).toHaveAccessibleDescription('A weapon order is pending.');
  await pickup.press('Enter');
  await expect(lifecycle.getByRole('listitem')).toHaveCount(2);
  await expect(lifecycle.getByRole('listitem').first()).toContainText(groundWeaponId);
  await expect(items.getByRole('listitem')).toHaveCount(1);

  await group.selectOption('reed-stance-defender');
  await inspect.selectOption('reed-stance-defender-1');
  await expect(pickup).toBeEnabled();
  await pickup.click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await group.selectOption('reed-stance-reserve');
  await inspect.selectOption('reed-stance-reserve-1');

  await rate.click();
  await expect(items).toHaveCount(0);
  const readiness = page.getByRole('region', { name: 'Group and warrior details' });
  await expect(readiness.getByText('Norse spear', { exact: true })).toBeVisible();
  await expect(pickup).toHaveCount(0);
  await expect(drop).toBeEnabled();
  await page.getByRole('button', { name: 'Focus group', exact: true }).click();
  await expect(
    page.locator('[data-entity-id="reed-stance-reserve-1"][data-weapon-kind]'),
  ).toHaveAttribute('data-weapon-kind', 'spear');
});
