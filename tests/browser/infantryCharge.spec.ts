import { expect, test } from '@playwright/test';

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
  await trial.getByRole('button', { name: 'Charge lane' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(trial.getByText(/Body hit at [23]\.[\d]+ m\/s/)).toBeVisible();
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
