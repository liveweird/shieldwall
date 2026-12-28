import { expect, test } from '@playwright/test';

test('moves a broad line through the chokepoint with the real simulation worker', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios' }).click();
  const chokepointLink = page.getByRole('link', { name: 'Chokepoint training' });
  await expect(chokepointLink).toHaveAttribute(
    'href',
    '/?mode=command&arena=chokepoint&renderer=webgl',
  );
  await chokepointLink.click();

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const fastForward = page.getByRole('button', { name: '4×', exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const formationPhase = page
    .getByText('Formation phase', { exact: true })
    .locator('..')
    .locator('dd');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });

  await expect(page.getByText('Chokepoint training arena', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Scenarios' }).click();
  await expect(page.getByRole('link', { name: 'Tactical sandbox' })).toHaveAttribute(
    'href',
    '/?mode=command&renderer=webgl',
  );
  await page.keyboard.press('Escape');
  await page.getByText('Field briefing', { exact: true }).click();
  await expect(page.getByText(/1\.9 m gate centered at X -7/)).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-line', { timeout: 45_000 });
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(tick).toHaveText('0');
  await expect(position).toHaveText('X -7.00, Z 8.00 m');

  await page.getByLabel('Destination X').fill('-7');
  await page.getByLabel('Destination Z').fill('-6');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');
  await expect(position).toHaveText('X -7.00, Z 8.00 m');

  await fastForward.click();
  await expect(fastForward).toHaveAttribute('aria-pressed', 'true');
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible();
  await expect(movement).toHaveText('moving');
  await expect(formationPhase).toHaveText(/compressing|traversing/, { timeout: 30_000 });
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThan(30);
  await expect(position).not.toHaveText('X -7.00, Z 8.00 m');

  await expect(movement).toHaveText('arrived', { timeout: 120_000 });
  await expect(position).toHaveText('X -7.00, Z -6.00 m');
  expect(errors).toEqual([]);
});
