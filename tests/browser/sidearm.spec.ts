import { expect, test } from '@playwright/test';

test('draws the belt knife after the last arrow and renders the real mesh at both detail levels', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const workers: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('worker', (worker) => workers.push(worker.url()));

  await page.goto('/?mode=command&arena=last-arrow&renderer=webgl');
  await expect(page.getByText('Last Arrow · Belt knife', { exact: true })).toBeVisible();
  const group = page.getByLabel('Selected group');
  const archer = 'reed-stance-defender-1';
  await expect(group.locator('option[value="reed-stance-defender"]')).toHaveCount(1, {
    timeout: 45_000,
  });
  await group.selectOption('reed-stance-defender');
  await page.getByLabel('Inspect warrior').selectOption(archer);

  const detail = (label: string) =>
    page.getByText(label, { exact: true }).locator('..').locator('dd');
  const battlefield = page.getByRole('region', { name: 'Battlefield view' });
  const projection = battlefield.locator(`[data-entity-id="${archer}"][data-weapon-kind]`);
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const play = page.getByRole('button', { name: '1×', exact: true });
  const shoot = page.getByRole('button', { name: 'Shoot visible targets', exact: true });

  await expect(detail('Arrows remaining')).toHaveText('1');
  await expect(projection).toHaveAttribute('data-dagger-mesh-visible', 'true');
  await expect(projection).toHaveAttribute('data-warrior-art', 'green-bow');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
  await shoot.click();
  await play.click();
  await expect(detail('Weapon mode')).toHaveText('Switching to bow');
  await expect(projection).toHaveAttribute('data-dagger-mesh-visible', 'false');
  await expect(projection).toHaveAttribute('data-weapon-kind', 'bow');
  await expect(detail('Arrows remaining')).toHaveText('0');
  await expect(detail('Ranged phase')).toHaveText('recovery');
  await expect(detail('Weapon mode')).toHaveText('Switching to melee');
  await expect(projection).toHaveAttribute('data-dagger-mesh-visible', 'false');
  await expect(detail('Weapon mode')).toHaveText('melee');
  await pause.click();

  await expect(projection).toHaveAttribute('data-weapon-kind', 'dagger');
  await expect(projection).toHaveAttribute('data-dagger-mesh-visible', 'true');
  await page.getByRole('button', { name: 'Focus group' }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
  await battlefield.screenshot({ path: testInfo.outputPath('knife-tactical.png') });

  await page.getByRole('button', { name: 'Close inspection' }).click();
  await page.getByLabel('Warrior angle').selectOption('spear');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high');
  await expect(projection).toHaveAttribute('data-dagger-mesh-visible', 'true');
  await expect(projection).toHaveAttribute('data-warrior-art', 'green-bow');
  await battlefield.screenshot({ path: testInfo.outputPath('knife-close.png') });
  expect(workers.some((url) => url.includes('simulation.worker'))).toBe(true);
  expect(errors).toEqual([]);

  await page.getByLabel('Bowman sidearm').selectOption('sword');
  await expect(page.getByText('Last Arrow · Sword control', { exact: true })).toBeVisible();
  await group.selectOption('reed-stance-defender');
  await page.getByLabel('Inspect warrior').selectOption(archer);
  await expect(projection).toHaveAttribute('data-weapon-kind', 'sword');
  await expect(projection).not.toHaveAttribute('data-dagger-mesh-visible');
});
