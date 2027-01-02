import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test } from './battlefieldTest.js';

test('loads the matched wide archer deployment and fires through the ordinary command rail', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const ready = { timeout: 60_000 };
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installBattleClockCheckpoint(page);
  await page.goto('/?mode=command&arena=combined-skirmish&size=80&seed=13120&renderer=webgl');
  const settings = page.getByRole('region', { name: 'Combined skirmish controls' });
  const deployment = settings.getByRole('combobox', { name: 'Reed archer deployment' });
  const doctrine = settings.getByRole('combobox', { name: 'CPU archer orders' });
  const selectedGroup = page.getByLabel('Selected group');
  const groupPosition = page
    .getByText('Group position', { exact: true })
    .locator('..')
    .locator('dd');
  await expect(deployment).toHaveValue('standard', ready);
  await selectedGroup.selectOption('reed-bow-1', ready);
  await expect(groupPosition).toHaveText('X 8.00, Z 26.00 m');

  await deployment.selectOption('wide');
  await expect(page).toHaveURL(/size=80.*seed=13120.*bow-position=wide/u);
  await expect(doctrine).toHaveValue('standard');
  await expect(deployment).toHaveValue('wide');
  await expect(page.getByRole('link', { name: 'Restart combined skirmish' })).toHaveAttribute(
    'href',
    /size=80.*seed=13120.*bow-position=wide/u,
  );
  await selectedGroup.selectOption('reed-bow-1', ready);
  await expect(groupPosition).toHaveText('X 18.00, Z 26.00 m');
  await page.getByLabel('Inspect warrior').selectOption('reed-bow-1', ready);
  const arrows = page.getByText('Arrows remaining', { exact: true }).locator('..').locator('dd');
  await expect(arrows).toHaveText('18');
  await page.getByRole('button', { name: 'Shoot visible targets', exact: true }).click();
  await advanceBattleToTick(page, 150, '4×');
  await expect(arrows).toHaveText('17');
  await expect(groupPosition).toHaveText('X 18.00, Z 26.00 m');
  await expect(
    page.getByRole('region', { name: 'Command lifecycle' }).getByText('executed', { exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
