import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test } from './battlefieldTest.js';

test('shows the real arrow-wound response during a normal combined skirmish', async ({ page }) => {
  const ready = { timeout: 45_000 };
  test.setTimeout(150_000);
  await installBattleClockCheckpoint(page);
  await page.goto('/?mode=command&arena=combined-skirmish&size=24&seed=150524&renderer=webgl');
  const settings = page.getByRole('region', { name: 'Combined skirmish controls' });
  const rules = settings.getByRole('combobox', { name: 'Wound effects' });
  await expect(rules).toHaveValue('standard');
  await rules.selectOption('response');
  await expect(page).toHaveURL(/size=24.*seed=150524.*wound-effects=response/u);
  await expect(rules).toHaveValue('response');
  await expect(page.getByRole('link', { name: 'Restart combined skirmish' })).toHaveAttribute(
    'href',
    /size=24.*seed=150524.*wound-effects=response/u,
  );
  const group = page.getByLabel('Selected group');
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  await group.selectOption('reed-rider', ready);
  await rail.getByRole('button', { name: 'Mount horse', exact: true }).click();
  await group.selectOption('reed-line-1');
  await page.getByLabel('Destination X').fill('5');
  await page.getByLabel('Destination Z').fill('-6');
  await rail.getByRole('button', { name: 'Issue move', exact: true }).click();
  await group.selectOption('reed-bow-1');
  await rail.getByRole('button', { name: 'Shoot visible targets', exact: true }).click();
  await group.selectOption('reed-line-1');
  await page.getByLabel('Inspect warrior').selectOption('reed-line-3', ready);

  const readiness = page.getByRole('region', { name: 'Warrior readiness' });
  const detail = (label: string) =>
    readiness.getByText(label, { exact: true }).locator('..').locator('dd');
  const delay = detail('Extra preparation for a new attack');
  await expect(delay).toHaveText('None');
  await advanceBattleToTick(page, 210, '4×');
  await expect(delay).toHaveText('+3 ticks');
  await expect(detail('Preparation penalty expires')).toHaveText('Tick 236');
  await expect(detail('Wounds')).toContainText('Puncture', { ignoreCase: true });
  await expect(
    page.getByText('Reed fatalities 0 · incapacitated 0', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(delay).toHaveText('+3 ticks');
  await readiness.screenshot({ path: test.info().outputPath('combined-wound-readiness.png') });
  await advanceBattleToTick(page, 236, '4×');
  await expect(delay).toHaveText('None');
  await expect(detail('Wounds')).toContainText('Puncture', { ignoreCase: true });
});
