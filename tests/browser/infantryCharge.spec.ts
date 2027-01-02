import { expect, test } from '@playwright/test';
import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { detail } from './bridgeMap.js';
import { confirmGroundCharge } from './groundCharge.js';

test('charges through the actual Worker and reports a body hit and recovery', async ({ page }) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=clearance-trial&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('link', { name: 'Charge Trial', exact: true }).click();
  await expect(page).toHaveURL(/arena=infantry-charge.*renderer=webgl/);
  await expect(page.getByText('Charge Trial · Rested charge', { exact: true })).toBeVisible();

  const group = page.getByLabel('Selected group');
  await expect(group).toHaveValue('reed-charge-line', { timeout: 45_000 });
  const trial = page.getByRole('region', { name: 'Charge Trial controls' });
  const phase = trial.locator('[data-charge-phase]');
  await expect(phase).toHaveText('Ready');
  await phase.evaluate((output) => {
    const phases = [output.getAttribute('data-charge-phase')];
    const record = () => output.setAttribute('data-observed-phases', phases.join(' '));
    record();
    new MutationObserver(() => {
      phases.push(output.getAttribute('data-charge-phase'));
      record();
    }).observe(output, { attributeFilter: ['data-charge-phase'] });
  });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
  const charge = page
    .getByRole('group', { name: 'Battlefield commands' })
    .getByRole('button', { name: 'Charge', exact: true });
  await expect(charge).toBeDisabled();
  await expect(charge).toHaveAccessibleDescription(/finish or cancel the waypoint plan/i);
  await page.getByRole('button', { name: 'Cancel plan', exact: true }).click();
  await confirmGroundCharge(page, { x: 0, z: -0.75 });
  await expect(lifecycle.getByText('Charge to X 0, Z -0.75 · reed-charge-line r1')).toBeVisible();
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(trial.getByText('Body hit at 3.09 m/s')).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(phase).toHaveAttribute(
    'data-observed-phases',
    /^ready approach recovery(?: ready)?$/,
  );

  await trial.getByRole('combobox', { name: 'Approach' }).selectOption('fatigued');
  await expect(page).toHaveURL(
    /arena=infantry-charge.*charge-layout=fatigued.*renderer=webgl|arena=infantry-charge.*renderer=webgl.*charge-layout=fatigued/,
  );
  await expect(page.getByText('Charge Trial · Fatigued charge', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');
  expect(errors).toEqual([]);
});

test('uses ordinary Move for the walk-in comparison', async ({ page }) => {
  test.setTimeout(100_000);
  await installBattleClockCheckpoint(page);
  await page.goto('/?mode=command&arena=infantry-charge&charge-layout=walk-in&renderer=webgl');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-charge-line', {
    timeout: 45_000,
  });
  const trial = page.getByRole('region', { name: 'Charge Trial controls' });
  await expect(trial.getByText('Enter X 0.00, Z -0.75 m and choose Issue move.')).toBeVisible();
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('-0.75');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await advanceBattleToTick(page, 180, '4×');
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z -0.75 m');
  await expect(detail(page, 'Movement')).toHaveText('arrived');
  await expect(trial.locator('[data-charge-phase]')).toHaveAttribute('data-charge-phase', 'ready');
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
});

test('keeps the fixed charge line through the visible but obstructing screen', async ({ page }) => {
  test.setTimeout(100_000);
  await installBattleClockCheckpoint(page);
  await page.goto('/?mode=command&arena=infantry-charge&charge-layout=screen&renderer=webgl');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-charge-line', {
    timeout: 45_000,
  });
  await expect(page.getByText('Visible warriors: 2', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Destination Z')).toHaveValue('-0.75');
  await confirmGroundCharge(page, { x: 0, z: -0.75 });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('Charge to X 0, Z -0.75 · reed-charge-line r1')).toBeVisible();
  await advanceBattleToTick(page, 100, '4×');
  const obstruction = page
    .locator('[data-melee-result="obstructed"]')
    .filter({ hasText: 'reed-charge-warrior → hill-charge-warrior' });
  await expect(obstruction.first()).toBeVisible();
  await expect(page.getByText(/Body hit at/)).toHaveCount(0);
});
