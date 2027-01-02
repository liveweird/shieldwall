import { expect, test } from '@playwright/test';
import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { detail } from './bridgeMap.js';
import { confirmGroundCharge } from './groundCharge.js';

test('plays the mounted charge through to a measured body contact', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installBattleClockCheckpoint(page);
  await page.goto(
    '/?mode=command&arena=mounted-charge&charge-layout=open&charge-load=ballast&renderer=webgl',
  );

  const calibration = page.getByRole('region', { name: 'Mounted charge calibration' });
  await expect(calibration.getByRole('combobox', { name: 'Approach' })).toHaveValue('open');
  await expect(calibration.getByRole('combobox', { name: 'Rider load and condition' })).toHaveValue(
    'ballast',
  );
  const mount = page.getByRole('button', { name: 'Mount horse' });
  await expect(mount).toBeEnabled({ timeout: 45_000 });
  await mount.click();
  await advanceBattleToTick(page, 30, '4×');
  await expect(page.locator('[data-mount-phase]')).toHaveAttribute('data-mount-phase', 'mounted');
  await confirmGroundCharge(page, { x: 0, z: -13 });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('Charge to X 0, Z -13 · reed-rider r1')).toBeVisible();
  await advanceBattleToTick(page, 175, '4×');

  const result = calibration.locator('[data-mounted-charge-result="hit"]');
  await expect(result).toHaveText(
    'hit · Tick 175 · 4.46 m/s · 476.4 kg · Control 0.93 · Bonus +0.162',
  );
  await page.screenshot({ path: test.info().outputPath('mounted-charge-ballast.png') });

  await calibration.getByRole('combobox', { name: 'Approach' }).selectOption('shield');
  await expect(page).toHaveURL(/charge-layout=shield.*charge-load=ballast/);
  await expect(calibration.getByRole('combobox', { name: 'Approach' })).toHaveValue('shield');
  expect(errors).toEqual([]);
});

test('confirms a legal ground charge beyond the wall without an enemy contact', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await installBattleClockCheckpoint(page);
  await page.goto('/?mode=command&arena=mounted-charge&charge-layout=blocked&renderer=webgl');
  const actions = page.getByRole('group', { name: 'Battlefield commands' });
  const charge = actions.getByRole('button', { name: 'Charge', exact: true });
  const confirm = page.getByRole('button', { name: 'Confirm charge destination' });
  await expect(charge).toBeDisabled({ timeout: 45_000 });
  await expect(charge).toHaveAccessibleDescription(
    'The selected riders must be mounted to charge.',
  );
  await expect(confirm).toHaveCount(0);
  await actions.getByRole('button', { name: 'Mount horse' }).click();
  await advanceBattleToTick(page, 30, '4×');
  await expect(page.getByText('Visible warriors: 1', { exact: true })).toHaveAttribute(
    'data-pickable-contacts',
    '0',
  );
  await expect(charge).toBeEnabled();
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 9.00 m');

  const x = page.getByLabel('Destination X');
  await x.fill('19');
  await charge.click();
  await expect(confirm).toBeDisabled();
  await expect(confirm).toHaveAccessibleDescription(
    'A selected group’s destination is outside the arena.',
  );
  await x.fill('0');
  await expect(confirm).toHaveCount(0);
  await expect(charge).toHaveAttribute('aria-pressed', 'false');

  await page.getByLabel('Destination Z').fill('-13');
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText('Unreachable in known terrain', { exact: true })).toBeVisible();
  await charge.focus();
  await page.keyboard.press('Enter');
  await expect(confirm).toHaveAccessibleDescription('X 0.00, Z -13.00 m');
  for (
    let tab = 0;
    tab < 8 && !(await confirm.evaluate((button) => button.matches(':focus')));
    tab++
  )
    await page.keyboard.press('Tab');
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(charge).toHaveAttribute('aria-pressed', 'false');
  await expect(charge).toBeFocused();
  const command = page
    .getByRole('region', { name: 'Command lifecycle' })
    .getByRole('listitem')
    .filter({ hasText: 'Charge to X 0, Z -13 · reed-rider r1' });
  await expect(command.getByText('accepted', { exact: true })).toBeVisible();
  await advanceBattleToTick(page, 240, '4×');
  await expect(command.getByText('executed', { exact: true })).toBeVisible();
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 9.00 m');
  await expect(page.getByRole('status', { name: 'Observed animal status' })).toHaveAttribute(
    'data-animal-gait',
    'stand',
  );
  await expect(page.locator('[data-mounted-charge-result]')).toHaveCount(0);

  await actions.getByRole('button', { name: 'Dismount', exact: true }).click();
  await expect(charge).toBeDisabled();
  await expect(charge).toHaveAccessibleDescription(
    'Wait for mounting, dismounting, or harnessing to finish.',
  );
  await charge.press('Enter');
  await expect(confirm).toHaveCount(0);
  await expect(command).toHaveCount(1);
});
