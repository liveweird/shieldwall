import { expect, test } from '@playwright/test';

test('plays a paused, observable melee duel through incapacitation and restart', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=duel&renderer=webgl');
  await expect(page.getByText('Melee duel · 1 versus 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Visible warriors: 2', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await page.getByLabel('Inspect warrior').selectOption('reed-duelist-1');
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await expect(page.getByText('Norse spear', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Engage nearby' }).click();
  await expect(page.getByText('No observed impacts yet.')).toBeVisible();
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const log = page.getByRole('list', { name: 'Recent melee impacts' });
  await expect(log).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: test.info().outputPath('melee-active.png') });
  await expect
    .poll(
      async () => {
        const reed = await page.getByText(/Reed incapacitated: [01]/).textContent();
        const hill = await page.getByText(/Hill incapacitated \(observed\): [01]/).textContent();
        return [reed, hill].some((text) => text?.endsWith('1'));
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedTick = await tick.textContent();
  const impacts = await log.textContent();
  await page.waitForTimeout(300);
  await expect(tick).toHaveText(pausedTick!);
  await expect(log).toHaveText(impacts!);
  await page.screenshot({ path: test.info().outputPath('melee-duel.png'), fullPage: true });
  await page.getByRole('link', { name: 'Restart duel' }).click();
  await expect(tick).toHaveText('0');
  await expect(page.getByText('No observed impacts yet.')).toBeVisible();
  expect(errors).toEqual([]);
});
