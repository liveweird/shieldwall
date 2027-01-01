import { expect, test } from '@playwright/test';

test('observes individual routing, leadership and gradual rally through the real worker', async ({
  page,
}) => {
  // Software rendering can delay the inspection captures and the restart.
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=morale&renderer=webgl');
  await expect(page.getByText('Morale drill · 12 versus 12', { exact: true })).toBeVisible();
  await expect(page.getByText('Visible warriors: 24', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  const detail = (name: string) =>
    page.getByText(name, { exact: true }).locator('..').locator('dd');
  const group = page.getByLabel('Selected group');
  const inspect = page.getByLabel('Inspect warrior');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(group).toHaveValue('reed-wall');
  await expect(detail('Ordered members')).toHaveText('7 / 8');
  await expect(detail('Group leader')).toContainText('Retinue leader · reed-wall-5');
  await page.getByRole('button', { name: 'Focus group' }).click();
  await inspect.selectOption('reed-wall-5');
  await expect(detail('Leadership')).toHaveText('Retinue leader · 80.0%');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('morale-leader.png') });
  await inspect.selectOption('reed-wall-3');
  await expect(detail('Morale status')).toHaveText('routing');
  await expect(detail('Morale')).toHaveText('18.0%');
  const initialPosition = await detail('Selected warrior').textContent();
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('6.5');
  await page.getByRole('button', { name: 'Withdraw facing held' }).click();
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail('Selected warrior')).not.toHaveText(initialPosition!);
  await expect
    .poll(
      async () => {
        const text = await detail('Group position').textContent();
        const coordinate = /Z (-?\d+(?:\.\d+)?)/.exec(text ?? '');
        return coordinate ? Number(coordinate[1]) : -1;
      },
      { timeout: 45_000 },
    )
    .toBeGreaterThan(5.5);
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedTick = await tick.textContent();
  const pausedMorale = await detail('Morale').textContent();
  await page.waitForTimeout(300);
  await expect(tick).toHaveText(pausedTick!);
  await expect(detail('Morale')).toHaveText(pausedMorale!);
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('morale-router.png') });
  await page.getByRole('button', { name: 'Rally group' }).click();
  await expect(tick).toHaveText(pausedTick!);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail('Active intent')).toHaveText('Rallying');
  await expect(detail('Morale status')).toHaveText('steady', { timeout: 70_000 });
  await expect(detail('Ordered members')).toHaveText('8 / 8', { timeout: 30_000 });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Restart morale drill' }).click();
  await expect(tick).toHaveText('0');
  await expect(detail('Ordered members')).toHaveText('7 / 8');
  expect(errors).toEqual([]);
});
