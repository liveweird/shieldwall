import { expect, test } from '@playwright/test';

test('forms and withdraws a shieldwall through the observed worker and battlefield', async ({
  page,
}) => {
  // Software rendering can delay click stability and both battlefield captures.
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=shieldwall&renderer=webgl');
  await expect(page.getByText('Shieldwall drill · 12 versus 12', { exact: true })).toBeVisible();
  await expect(page.getByText('Visible warriors: 24', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  const group = page.getByLabel('Selected group');
  const braced = page.getByText(/^Braced shields \(selected group\):/);
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const preferred = page
    .getByText('Preferred formation', { exact: true })
    .locator('..')
    .locator('dd');
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const intent = page.getByText('Active intent', { exact: true }).locator('..').locator('dd');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(group).toHaveValue('reed-wall');
  await expect(braced).toHaveText('Braced shields (selected group): 8 / 8');
  await page.getByRole('button', { name: 'Focus group' }).click();
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
  await expect(
    page.getByText('Shield stance', { exact: true }).locator('..').locator('dd'),
  ).toHaveText('Braced');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('shieldwall-ready.png') });
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('3.5');
  await page.getByRole('button', { name: 'Withdraw facing held' }).click();
  await expect(tick).toHaveText('0');
  await group.selectOption('reed-reserve');
  await expect(braced).toHaveText('Braced shields (selected group): 0 / 4');
  await page.getByText('Formation', { exact: true }).click();
  await page.getByRole('button', { name: 'Shieldwall', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Shieldwall', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Form formation' }).click();
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(preferred).toContainText('Shieldwall · 4 files');
  await expect(braced).toHaveText('Braced shields (selected group): 4 / 4');
  await group.selectOption('reed-wall');
  await expect(intent).toHaveText('Withdraw to X 0, Z 3.5');
  await expect(movement).toHaveText('arrived', { timeout: 30_000 });
  await expect(preferred).toContainText('Shieldwall · 8 files · facing 180°');
  await expect(braced).toHaveText('Braced shields (selected group): 8 / 8');
  await expect(page.getByRole('list', { name: 'Recent melee impacts' })).toBeVisible();
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedTick = await tick.textContent();
  await page.waitForTimeout(300);
  await expect(tick).toHaveText(pausedTick!);
  await page.getByRole('button', { name: 'Focus group' }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('shieldwall-withdrawn.png') });
  await page.getByRole('link', { name: 'Restart shieldwall drill' }).click();
  await expect(tick).toHaveText('0');
  expect(errors).toEqual([]);
});
